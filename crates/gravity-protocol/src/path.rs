use percent_encoding::percent_decode_str;

/// Normalizes Antigravity workspace URIs and OS paths into a canonical display path
/// and a case-folded grouping key so App sessions (`/e%3A/Sach/Test/conmeo`,
/// `file:///e%3A/Sach/Test/conmeo`) and CLI sessions (`E:\Sach\Test\conmeo`) merge
/// into the exact same project group.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NormalizedWorkspace {
    /// Human-readable canonical path (e.g. `E:\Sach\Test\conmeo` on Windows, `/home/me/app` on Unix).
    pub display_path: String,
    /// Stable lowercase key used for grouping sessions by project.
    pub group_key: String,
    /// Short folder label shown in the sidebar (e.g. `conmeo`).
    pub project_name: String,
}

pub fn normalize_workspace_path(raw: &str) -> Option<NormalizedWorkspace> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }

    let without_scheme = trimmed.strip_prefix("file://").unwrap_or(trimmed);

    let decoded = percent_decode_str(without_scheme)
        .decode_utf8_lossy()
        .into_owned();

    let stripped = if has_leading_slash_windows_drive(&decoded) {
        decoded[1..].to_string()
    } else {
        decoded
    };

    let is_windows_drive = is_windows_drive_path(&stripped);
    let mut normalized = if is_windows_drive {
        let mut chars = stripped.chars();
        let drive = chars.next().map_or('C', |c| c.to_ascii_uppercase());
        let rest: String = chars.collect();
        format!("{drive}{}", rest.replace('/', "\\"))
    } else {
        stripped.replace('\\', "/")
    };

    // Trim trailing separators except for bare drive root (`C:\`) or POSIX root (`/`).
    while normalized.len() > 1
        && (normalized.ends_with('\\') || normalized.ends_with('/'))
        && !(is_windows_drive && normalized.len() == 3)
    {
        normalized.pop();
    }

    if normalized.is_empty() {
        return None;
    }

    let project_name = normalized
        .rsplit(['\\', '/'])
        .find(|seg| !seg.is_empty())
        .unwrap_or(&normalized)
        .to_string();

    let group_key = if is_windows_drive {
        normalized.to_ascii_lowercase()
    } else {
        normalized.clone()
    };

    Some(NormalizedWorkspace {
        display_path: normalized,
        group_key,
        project_name,
    })
}

fn has_leading_slash_windows_drive(s: &str) -> bool {
    let bytes = s.as_bytes();
    bytes.len() >= 3
        && (bytes[0] == b'/' || bytes[0] == b'\\')
        && bytes[1].is_ascii_alphabetic()
        && bytes[2] == b':'
}

fn is_windows_drive_path(s: &str) -> bool {
    let bytes = s.as_bytes();
    bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':'
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merges_all_antigravity_windows_uri_variants() {
        let uri_encoded = normalize_workspace_path("file:///e%3A/Sach/Test/conmeo").unwrap();
        let path_encoded = normalize_workspace_path("/e%3A/Sach/Test/conmeo").unwrap();
        let path_slash = normalize_workspace_path("/E:/Sach/Test/conmeo/").unwrap();
        let win_upper = normalize_workspace_path(r"E:\Sach\Test\conmeo").unwrap();
        let win_lower = normalize_workspace_path(r"e:\sach\test\conmeo\").unwrap();

        assert_eq!(uri_encoded.display_path, r"E:\Sach\Test\conmeo");
        assert_eq!(path_encoded.display_path, r"E:\Sach\Test\conmeo");
        assert_eq!(path_slash.display_path, r"E:\Sach\Test\conmeo");
        assert_eq!(win_upper.display_path, r"E:\Sach\Test\conmeo");
        assert_eq!(uri_encoded.group_key, path_encoded.group_key);
        assert_eq!(uri_encoded.group_key, path_slash.group_key);
        assert_eq!(uri_encoded.group_key, win_upper.group_key);
        assert_eq!(uri_encoded.group_key, win_lower.group_key);
        assert_eq!(uri_encoded.project_name, "conmeo");
    }

    #[test]
    fn preserves_posix_paths() {
        let p = normalize_workspace_path("file:///home/dev/my-app/").unwrap();
        assert_eq!(p.display_path, "/home/dev/my-app");
        assert_eq!(p.project_name, "my-app");
    }

    #[test]
    fn rejects_blank_input() {
        assert!(normalize_workspace_path("   ").is_none());
    }
}
