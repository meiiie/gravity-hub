use std::path::{Path, PathBuf};
use std::process::Command;

use gravity_protocol::GateDiffSummary;

#[derive(Debug, Clone)]
pub struct WorktreeAllocation {
    pub base_repo_path: PathBuf,
    pub worktree_path: PathBuf,
    pub branch_name: String,
    pub cargo_target_dir: Option<PathBuf>,
}

/// Returns the git repository root directory if `cwd` is inside a valid git repository.
pub fn find_git_root(cwd: &Path) -> Option<PathBuf> {
    let out = Command::new("git")
        .args(["rev-parse", "--show-toplevel"])
        .current_dir(cwd)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let raw = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if raw.is_empty() {
        None
    } else {
        Some(PathBuf::from(raw))
    }
}

fn sanitize_slug(raw: &str) -> String {
    let mut out = String::new();
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if (ch == '-' || ch == '_' || ch == ' ') && !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
        if out.len() >= 32 {
            break;
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "worker".to_string()
    } else {
        trimmed
    }
}

fn ensure_worktrees_excluded(repo_root: &Path) {
    let exclude = repo_root.join(".git").join("info").join("exclude");
    if !exclude.is_file() {
        return;
    }
    let content = std::fs::read_to_string(&exclude).unwrap_or_default();
    if !content.lines().any(|l| l.trim() == ".gravity-worktrees/") {
        let next = if content.ends_with('\n') || content.is_empty() {
            format!("{content}.gravity-worktrees/\n")
        } else {
            format!("{content}\n.gravity-worktrees/\n")
        };
        let _ = std::fs::write(&exclude, next);
    }
}

/// Allocates an isolated `git worktree` for a parallel worker, with Windows-friendly bootstrap:
/// - Excludes `.gravity-worktrees/` via `.git/info/exclude` (zero git status pollution)
/// - Handles dirty working trees non-destructively via `git stash create` snapshot ref when available
/// - Copies `.env` / `.env.local` if present
/// - Links existing `node_modules` / `web/node_modules` via Windows NTFS directory junction (0 MB extra disk)
/// - Returns shared `CARGO_TARGET_DIR` for Rust repos to avoid 4–8 GB duplicate builds
pub fn create_isolated_worktree(cwd: &Path, role_hint: &str) -> Result<WorktreeAllocation, String> {
    let repo_root = find_git_root(cwd)
        .ok_or_else(|| "Thư mục này không phải Git repository để tách worktree.".to_string())?;
    ensure_worktrees_excluded(&repo_root);

    let ts = chrono::Utc::now().format("%m%d-%H%M%S");
    let slug = format!("{}-{ts}", sanitize_slug(role_hint));
    let branch_name = format!("gh/{slug}");
    let worktrees_dir = repo_root.join(".gravity-worktrees");
    std::fs::create_dir_all(&worktrees_dir)
        .map_err(|e| format!("Không tạo được thư mục .gravity-worktrees: {e}"))?;
    let worktree_path = worktrees_dir.join(&slug);

    // Check if working tree is dirty; if so, capture a non-destructive stash commit ref as base
    let dirty_out = Command::new("git")
        .args(["status", "--porcelain"])
        .current_dir(&repo_root)
        .output()
        .ok();
    let is_dirty = dirty_out
        .as_ref()
        .is_some_and(|o| o.status.success() && !o.stdout.is_empty());

    let mut base_ref = "HEAD".to_string();
    if is_dirty
        && let Ok(stash_out) = Command::new("git")
            .args(["stash", "create"])
            .current_dir(&repo_root)
            .output()
        && stash_out.status.success()
    {
        let hash = String::from_utf8_lossy(&stash_out.stdout)
            .trim()
            .to_string();
        if !hash.is_empty() {
            base_ref = hash;
        }
    }

    let add_out = Command::new("git")
        .args([
            "worktree",
            "add",
            "-b",
            &branch_name,
            &worktree_path.to_string_lossy(),
            &base_ref,
        ])
        .current_dir(&repo_root)
        .output()
        .map_err(|e| format!("Lỗi chạy git worktree add: {e}"))?;

    if !add_out.status.success() {
        let stderr = String::from_utf8_lossy(&add_out.stderr).trim().to_string();
        return Err(format!("Không tách được git worktree: {stderr}"));
    }

    // Bootstrap lightweight untracked env files
    for env_name in [".env", ".env.local", "web/.env", "web/.env.local"] {
        let src = repo_root.join(env_name);
        let dst = worktree_path.join(env_name);
        if src.is_file() && !dst.exists() {
            if let Some(parent) = dst.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let _ = std::fs::copy(&src, &dst);
        }
    }

    // Bootstrap node_modules via Windows NTFS Junction (or Unix symlink) to avoid disk duplication
    for nm_rel in ["node_modules", "web/node_modules"] {
        let src = repo_root.join(nm_rel);
        let dst = worktree_path.join(nm_rel);
        if src.is_dir() && !dst.exists() {
            link_directory_readonly(&src, &dst);
        }
    }

    let cargo_target_dir = if repo_root.join("Cargo.toml").is_file() {
        Some(repo_root.join("target"))
    } else {
        None
    };

    Ok(WorktreeAllocation {
        base_repo_path: repo_root,
        worktree_path,
        branch_name,
        cargo_target_dir,
    })
}

fn link_directory_readonly(src: &Path, dst: &Path) {
    #[cfg(target_os = "windows")]
    {
        let _ = Command::new("cmd")
            .args([
                "/C",
                "mklink",
                "/J",
                &dst.to_string_lossy(),
                &src.to_string_lossy(),
            ])
            .output();
    }
    #[cfg(unix)]
    {
        let _ = std::os::unix::fs::symlink(src, dst);
    }
}

/// Computes diff summary of a worker's worktree (both committed and uncommitted changes vs HEAD of base repo).
pub fn inspect_worktree_diff(worktree_path: &Path, base_repo_path: &Path) -> GateDiffSummary {
    let base_head = Command::new("git")
        .args(["rev-parse", "HEAD"])
        .current_dir(base_repo_path)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "HEAD".to_string());

    let out = Command::new("git")
        .args(["diff", "--numstat", &base_head])
        .current_dir(worktree_path)
        .output();

    let mut files = Vec::new();
    let mut insertions = 0usize;
    let mut deletions = 0usize;

    if let Ok(o) = out
        && o.status.success()
    {
        for line in String::from_utf8_lossy(&o.stdout).lines() {
            let parts: Vec<&str> = line.split('\t').collect();
            if parts.len() >= 3 {
                insertions += parts[0].parse::<usize>().unwrap_or(0);
                deletions += parts[1].parse::<usize>().unwrap_or(0);
                files.push(parts[2].to_string());
            }
        }
    }

    // Also include untracked files
    if let Ok(u) = Command::new("git")
        .args(["ls-files", "--others", "--exclude-standard"])
        .current_dir(worktree_path)
        .output()
        && u.status.success()
    {
        for line in String::from_utf8_lossy(&u.stdout).lines() {
            let f = line.trim();
            if !f.is_empty() && !files.iter().any(|x| x == f) {
                files.push(f.to_string());
            }
        }
    }

    GateDiffSummary {
        files_changed: files.len(),
        insertions,
        deletions,
        files: files.into_iter().take(40).collect(),
    }
}

/// Commits any remaining changes in the worker worktree, merges `branch_name` into `base_repo_path`,
/// and cleans up the worktree directory and temporary branch on clean merge.
pub fn merge_and_cleanup_worktree(
    base_repo_path: &Path,
    worktree_path: &Path,
    branch_name: &str,
    commit_title: &str,
) -> Result<String, String> {
    // 1. Auto-commit uncommitted edits inside the worker worktree so nothing is lost on merge
    if worktree_path.is_dir() {
        let status = Command::new("git")
            .args(["status", "--porcelain"])
            .current_dir(worktree_path)
            .output()
            .ok();
        if status.is_some_and(|o| o.status.success() && !o.stdout.is_empty()) {
            let add = Command::new("git")
                .args(["add", "-A"])
                .current_dir(worktree_path)
                .output()
                .map_err(|e| format!("Lỗi chạy git add trong worktree: {e}"))?;
            if !add.status.success() {
                let err = String::from_utf8_lossy(&add.stderr).trim().to_string();
                return Err(format!(
                    "Không thể stage thay đổi trong worktree (đã giữ nguyên worktree): {err}"
                ));
            }
            let msg = format!("nekohub: {commit_title}");
            let mut commit = Command::new("git")
                .args(["commit", "-m", &msg])
                .current_dir(worktree_path)
                .output()
                .map_err(|e| format!("Lỗi chạy git commit trong worktree: {e}"))?;
            if !commit.status.success() {
                // Retry once with explicit fallback identity in case global git user.name/email is unset
                commit = Command::new("git")
                    .args([
                        "-c",
                        "user.name=NekoHub",
                        "-c",
                        "user.email=nekohub@local",
                        "commit",
                        "-m",
                        &msg,
                    ])
                    .current_dir(worktree_path)
                    .output()
                    .map_err(|e| format!("Lỗi chạy git commit dự phòng: {e}"))?;
            }
            if !commit.status.success() {
                let stderr = String::from_utf8_lossy(&commit.stderr).trim().to_string();
                return Err(format!(
                    "Không thể commit thay đổi trong worktree (đã dừng merge để không mất dữ liệu): {stderr}"
                ));
            }
        }
    }

    // 2. Merge worker branch into current branch of base repo
    let merge = Command::new("git")
        .args([
            "merge",
            "--no-ff",
            "-m",
            &format!("Merge {branch_name}: {commit_title}"),
            branch_name,
        ])
        .current_dir(base_repo_path)
        .output()
        .map_err(|e| format!("Lỗi chạy git merge: {e}"))?;

    if !merge.status.success() {
        let _ = Command::new("git")
            .args(["merge", "--abort"])
            .current_dir(base_repo_path)
            .output();
        let stderr = String::from_utf8_lossy(&merge.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&merge.stdout).trim().to_string();
        return Err(format!(
            "Xung đột khi merge nhánh {branch_name} (đã hoàn tác an toàn): {stderr} {stdout}"
        ));
    }

    // 3. Clean up worktree + branch
    let _ = discard_worktree(base_repo_path, worktree_path, branch_name);
    Ok(format!(
        "Đã merge nhánh {branch_name} vào nhánh chính và dọn sạch worktree."
    ))
}

/// Discards an isolated worker worktree and deletes its branch without touching the main repo.
pub fn discard_worktree(
    base_repo_path: &Path,
    worktree_path: &Path,
    branch_name: &str,
) -> Result<(), String> {
    if worktree_path.exists() {
        // Remove Windows junctions cleanly before removing worktree
        for nm_rel in ["node_modules", "web/node_modules"] {
            let p = worktree_path.join(nm_rel);
            if p.exists() {
                #[cfg(target_os = "windows")]
                {
                    let _ = Command::new("cmd")
                        .args(["/C", "rmdir", &p.to_string_lossy()])
                        .output();
                }
                #[cfg(unix)]
                {
                    let _ = std::fs::remove_file(&p);
                }
            }
        }
        let _ = Command::new("git")
            .args([
                "worktree",
                "remove",
                "--force",
                &worktree_path.to_string_lossy(),
            ])
            .current_dir(base_repo_path)
            .output();
    }
    let _ = Command::new("git")
        .args(["worktree", "prune"])
        .current_dir(base_repo_path)
        .output();
    if !branch_name.trim().is_empty() {
        let _ = Command::new("git")
            .args(["branch", "-D", branch_name])
            .current_dir(base_repo_path)
            .output();
    }
    Ok(())
}
