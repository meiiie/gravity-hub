import { FileText, Folder } from 'lucide-react';

/** Color-coded Antigravity-style file-type micro-badge (TS, JS, </>, Sass, RS, PY, Angular, JSON). */
export function FileTypeBadge({
  fileName,
  isDir = false,
}: {
  fileName?: string;
  isDir?: boolean;
}) {
  if (isDir) {
    return <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />;
  }
  if (!fileName) {
    return <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />;
  }
  const lower = fileName.toLowerCase();

  let text = '•';
  let color = 'text-[var(--ink-muted)]';

  if (lower.endsWith('.component.ts') || lower.endsWith('.service.ts')) {
    text = 'A';
    color = 'text-[#5b9cf6]';
  } else if (lower.endsWith('.tsx')) {
    text = 'TSX';
    color = 'text-[#38bdf8]';
  } else if (lower.endsWith('.ts')) {
    text = 'TS';
    color = 'text-[#3b82f6]';
  } else if (
    lower.endsWith('.mjs') ||
    lower.endsWith('.cjs') ||
    lower.endsWith('.js') ||
    lower.endsWith('.jsx')
  ) {
    text = 'JS';
    color = 'text-[#eab308]';
  } else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    text = '</>';
    color = 'text-[#f97316]';
  } else if (lower.endsWith('.scss') || lower.endsWith('.sass')) {
    text = 'S';
    color = 'text-[#ec4899]';
  } else if (lower.endsWith('.css')) {
    text = '#';
    color = 'text-[#38bdf8]';
  } else if (lower.endsWith('.rs')) {
    text = 'RS';
    color = 'text-[#fb923c]';
  } else if (lower.endsWith('.go')) {
    text = 'GO';
    color = 'text-[#22d3ee]';
  } else if (lower.endsWith('.py')) {
    text = 'PY';
    color = 'text-[#60a5fa]';
  } else if (lower.endsWith('.java')) {
    text = 'JV';
    color = 'text-[#fb923c]';
  } else if (lower.endsWith('.kt') || lower.endsWith('.kts')) {
    text = 'KT';
    color = 'text-[#a78bfa]';
  } else if (lower.endsWith('.cpp') || lower.endsWith('.cc') || lower.endsWith('.c') || lower.endsWith('.h')) {
    text = 'C+';
    color = 'text-[#38bdf8]';
  } else if (lower.endsWith('.cs')) {
    text = 'C#';
    color = 'text-[#4ade80]';
  } else if (lower.endsWith('.xml')) {
    text = '<>';
    color = 'text-[#f59e0b]';
  } else if (lower.endsWith('.txt')) {
    text = 'TXT';
    color = 'text-[#94a3b8]';
  } else if (
    lower.endsWith('.json') ||
    lower.endsWith('.toml') ||
    lower.endsWith('.yaml') ||
    lower.endsWith('.yml')
  ) {
    text = '{}';
    color = 'text-[#f59e0b]';
  } else if (lower.endsWith('.md')) {
    text = 'MD';
    color = 'text-[#94a3b8]';
  } else if (lower.endsWith('.sh') || lower.endsWith('.ps1') || lower.endsWith('.cmd')) {
    text = '$_';
    color = 'text-[#4ade80]';
  } else if (lower.endsWith('.sql')) {
    text = 'SQL';
    color = 'text-[#a78bfa]';
  } else if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.svg')
  ) {
    text = 'IMG';
    color = 'text-[#c084fc]';
  } else {
    return <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />;
  }

  return (
    <span
      className={`inline-flex w-5 shrink-0 items-center justify-center font-mono text-[10px] font-bold tracking-tighter ${color}`}
    >
      {text}
    </span>
  );
}
