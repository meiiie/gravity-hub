import { memo, useCallback, useMemo } from 'react';
import { Marked } from 'marked';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import go from 'highlight.js/lib/languages/go';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import plaintext from 'highlight.js/lib/languages/plaintext';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sh', bash);
hljs.registerLanguage('shell', bash);
hljs.registerLanguage('powershell', bash);
hljs.registerLanguage('ps1', bash);
hljs.registerLanguage('css', css);
hljs.registerLanguage('diff', diff);
hljs.registerLanguage('go', go);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('jsx', javascript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('md', markdown);
hljs.registerLanguage('plaintext', plaintext);
hljs.registerLanguage('text', plaintext);
hljs.registerLanguage('python', python);
hljs.registerLanguage('py', python);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('rs', rust);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('tsx', typescript);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('svg', xml);
hljs.registerLanguage('yaml', yaml);
hljs.registerLanguage('yml', yaml);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const renderer = {
  code({ text, lang }: { text: string; lang?: string }) {
    const rawLang = (lang || '').trim().toLowerCase();
    const safeLang = rawLang.replace(/[^a-z0-9_+#.-]/g, '') || 'text';
    let highlighted: string;
    try {
      if (rawLang && hljs.getLanguage(rawLang)) {
        highlighted = hljs.highlight(text, { language: rawLang }).value;
      } else {
        highlighted = escapeHtml(text);
      }
    } catch {
      highlighted = escapeHtml(text);
    }
    return `<div class="gh-code-wrap"><div class="gh-code-header"><span class="font-mono">${safeLang}</span><div class="gh-code-actions"><button type="button" class="gh-code-btn" data-wrap-code="1" title="Bật/tắt xuống dòng">Wrap</button><button type="button" class="gh-code-copy gh-code-btn" data-copy-code="1">Sao chép</button></div></div><pre><code class="hljs">${highlighted}</code></pre></div>`;
  },
  codespan({ text }: { text: string }) {
    const escaped = escapeHtml(text);
    const shortClass = text.length <= 28 && !text.includes(' ') ? ' class="gh-code-short"' : '';
    return `<code${shortClass}>${escaped}</code>`;
  },
  link({ href, title, text }: { href: string; title?: string | null; text: string }) {
    const safeHref = href || '#';
    const isExternal = /^https?:\/\//i.test(safeHref);
    const titleAttr = title ? ` title="${title.replace(/"/g, '&quot;')}"` : '';
    const extra = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${safeHref}"${titleAttr}${extra}>${text}</a>`;
  },
  table(this: { parser: { parseInline: (tokens: unknown[]) => string } }, token: { header: { tokens: unknown[] }[]; rows: { tokens: unknown[] }[][] }) {
    const headCells = token.header
      .map((cell) => `<th>${this.parser.parseInline(cell.tokens)}</th>`)
      .join('');
    const bodyRows = token.rows
      .map(
        (row) =>
          `<tr>${row.map((cell) => `<td>${this.parser.parseInline(cell.tokens)}</td>`).join('')}</tr>`
      )
      .join('');
    return `<div class="gh-table-wrap"><table><thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>`;
  },
};

const markedInstance = new Marked({ gfm: true, breaks: true });
markedInstance.use({ renderer: renderer as never });

// Bounded LRU HTML cache for completed markdown blocks: eliminates redundant
// marked + highlight.js + DOMPurify CPU work during session switches, streaming, and upward reveals.
const MAX_MD_CACHE = 512;
const markdownHtmlCache = new Map<string, string>();

function renderSanitizedMarkdown(input: string, cacheable: boolean): string {
  if (cacheable) {
    const hit = markdownHtmlCache.get(input);
    if (hit !== undefined) {
      markdownHtmlCache.delete(input);
      markdownHtmlCache.set(input, hit);
      return hit;
    }
  }
  const rendered = markedInstance.parse(input) as string;
  const clean = DOMPurify.sanitize(rendered, {
    ADD_ATTR: ['target', 'rel', 'data-copy-code', 'data-wrap-code', 'class', 'title'],
  });
  if (cacheable) {
    if (markdownHtmlCache.size >= MAX_MD_CACHE) {
      const oldest = markdownHtmlCache.keys().next().value;
      if (oldest !== undefined) markdownHtmlCache.delete(oldest);
    }
    markdownHtmlCache.set(input, clean);
  }
  return clean;
}

/**
 * Pre-warms completed markdown strings in small browser-idle chunks so upward infinite
 * scroll and instant session switches hit `markdownHtmlCache` in ~0.01 ms with zero jank.
 */
export function prewarmMarkdownBlocks(texts: string[]): () => void {
  const queue = texts.filter((t) => t && !markdownHtmlCache.has(t));
  if (queue.length === 0) return () => undefined;

  let cancelled = false;
  let idx = 0;
  let handle: number | null = null;
  const ric = (
    window as unknown as {
      requestIdleCallback?: (cb: (d: { timeRemaining: () => number }) => void) => number;
      cancelIdleCallback?: (id: number) => void;
    }
  ).requestIdleCallback;
  const cic = (
    window as unknown as {
      cancelIdleCallback?: (id: number) => void;
    }
  ).cancelIdleCallback;

  const step = (deadline?: { timeRemaining: () => number }) => {
    if (cancelled) return;
    const start = performance.now();
    while (idx < queue.length) {
      if (deadline ? deadline.timeRemaining() < 6 : performance.now() - start > 8) break;
      renderSanitizedMarkdown(queue[idx], true);
      idx += 1;
    }
    if (!cancelled && idx < queue.length) {
      handle = ric ? ric(step) : window.setTimeout(() => step(), 24);
    }
  };

  handle = ric ? ric(step) : window.setTimeout(() => step(), 60);
  return () => {
    cancelled = true;
    if (handle !== null) {
      if (ric && cic) cic(handle);
      else window.clearTimeout(handle);
    }
  };
}

function healPartialMarkdown(text: string): string {
  const fenceCount = (text.match(/(?:^|\n)```/g) ?? []).length;
  if (fenceCount % 2 === 1) {
    return `${text}\n\`\`\``;
  }
  return text;
}

/**
 * Splits a streaming markdown string into immutable completed blocks (outside fenced code
 * blocks) and a single active tail block so live token streaming stays O(1) per frame.
 */
function splitStreamingBlocks(text: string): { completed: string[]; active: string } {
  const lines = text.split('\n');
  const completed: string[] = [];
  let buf: string[] = [];
  let inFence = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
    }
    if (!inFence && line.trim() === '' && buf.length > 0 && i < lines.length - 1) {
      completed.push(buf.join('\n'));
      buf = [];
      continue;
    }
    buf.push(line);
  }
  return { completed, active: buf.join('\n') };
}

export const MarkdownView = memo(function MarkdownView({
  text,
  isStreaming = false,
}: {
  text: string;
  isStreaming?: boolean;
}) {
  const html = useMemo(() => {
    if (!isStreaming) {
      return renderSanitizedMarkdown(text, true);
    }
    const { completed, active } = splitStreamingBlocks(text);
    const parts = completed.map((blk) => renderSanitizedMarkdown(blk, true));
    if (active) {
      parts.push(renderSanitizedMarkdown(healPartialMarkdown(active), false));
    }
    return parts.join('');
  }, [text, isStreaming]);

  const handleClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const wrapBtn = target?.closest('button[data-wrap-code]') as HTMLButtonElement | null;
    if (wrapBtn) {
      const wrap = wrapBtn.closest('.gh-code-wrap');
      if (wrap) {
        const nextWrapped = wrap.classList.toggle('gh-code-wrapped');
        wrapBtn.setAttribute('data-active', nextWrapped ? '1' : '0');
      }
      return;
    }
    const btn = target?.closest('button[data-copy-code]') as HTMLButtonElement | null;
    if (!btn) return;
    const wrap = btn.closest('.gh-code-wrap');
    const code = wrap?.querySelector('pre code')?.textContent ?? '';
    if (!code) return;
    void navigator.clipboard?.writeText(code).then(() => {
      const prev = btn.textContent;
      btn.textContent = '✓ Đã chép';
      btn.classList.add('gh-code-copied');
      window.setTimeout(() => {
        btn.textContent = prev || 'Sao chép';
        btn.classList.remove('gh-code-copied');
      }, 1500);
    });
  }, []);

  return (
    <div
      className="gh-prose"
      onClick={handleClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});
