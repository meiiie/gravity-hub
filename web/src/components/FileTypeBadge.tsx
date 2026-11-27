import { FileText, Folder } from 'lucide-react';

/** Theme-calibrated micro-chip file-type badge (WCAG AA on both Obsidian Dark & Paper Light). */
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
  let tone = 'gh-ft-doc';

  if (lower.endsWith('.component.ts') || lower.endsWith('.service.ts')) {
    text = 'NG';
    tone = 'gh-ft-ts';
  } else if (lower.endsWith('.tsx')) {
    text = 'TSX';
    tone = 'gh-ft-tsx';
  } else if (lower.endsWith('.ts')) {
    text = 'TS';
    tone = 'gh-ft-ts';
  } else if (
    lower.endsWith('.mjs') ||
    lower.endsWith('.cjs') ||
    lower.endsWith('.js') ||
    lower.endsWith('.jsx')
  ) {
    text = 'JS';
    tone = 'gh-ft-js';
  } else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    text = '</>';
    tone = 'gh-ft-html';
  } else if (lower.endsWith('.scss') || lower.endsWith('.sass')) {
    text = 'SC';
    tone = 'gh-ft-scss';
  } else if (lower.endsWith('.css')) {
    text = 'CSS';
    tone = 'gh-ft-css';
  } else if (lower.endsWith('.rs')) {
    text = 'RS';
    tone = 'gh-ft-rs';
  } else if (lower.endsWith('.go')) {
    text = 'GO';
    tone = 'gh-ft-go';
  } else if (lower.endsWith('.py')) {
    text = 'PY';
    tone = 'gh-ft-py';
  } else if (lower.endsWith('.java')) {
    text = 'JV';
    tone = 'gh-ft-rs';
  } else if (lower.endsWith('.kt') || lower.endsWith('.kts')) {
    text = 'KT';
    tone = 'gh-ft-sql';
  } else if (
    lower.endsWith('.cpp') ||
    lower.endsWith('.cc') ||
    lower.endsWith('.c') ||
    lower.endsWith('.h')
  ) {
    text = 'C+';
    tone = 'gh-ft-tsx';
  } else if (lower.endsWith('.cs')) {
    text = 'C#';
    tone = 'gh-ft-sh';
  } else if (lower.endsWith('.xml')) {
    text = '<>';
    tone = 'gh-ft-json';
  } else if (lower.endsWith('.txt')) {
    text = 'TXT';
    tone = 'gh-ft-doc';
  } else if (
    lower.endsWith('.json') ||
    lower.endsWith('.toml') ||
    lower.endsWith('.yaml') ||
    lower.endsWith('.yml')
  ) {
    text = '{}';
    tone = 'gh-ft-json';
  } else if (lower.endsWith('.md')) {
    text = 'MD';
    tone = 'gh-ft-doc';
  } else if (lower.endsWith('.sh') || lower.endsWith('.ps1') || lower.endsWith('.cmd')) {
    text = '$_';
    tone = 'gh-ft-sh';
  } else if (lower.endsWith('.sql')) {
    text = 'SQL';
    tone = 'gh-ft-sql';
  } else if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.svg')
  ) {
    text = 'IMG';
    tone = 'gh-ft-img';
  } else {
    return <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />;
  }

  return (
    <span
      className={`inline-flex h-[16px] min-w-[22px] shrink-0 items-center justify-center rounded-[4px] px-1 font-mono text-[8.5px] font-semibold leading-none tracking-tight ${tone}`}
    >
      {text}
    </span>
  );
}
