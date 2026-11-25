import { memo, useCallback, useMemo } from 'react';
import { Marked } from 'marked';
import DOMPurify from 'dompurify';

const renderer = {
  code({ text, lang }: { text: string; lang?: string }) {
    const safeLang = (lang || 'text').replace(/[^a-zA-Z0-9_+#.-]/g, '') || 'text';
    const escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return `<div class="gh-code-wrap"><div class="gh-code-header"><span class="font-mono">${safeLang}</span><button type="button" class="gh-code-copy" data-copy-code="1">Sao chép</button></div><pre><code>${escaped}</code></pre></div>`;
  },
  link({ href, title, text }: { href: string; title?: string | null; text: string }) {
    const safeHref = href || '#';
    const isExternal = /^https?:\/\//i.test(safeHref);
    const titleAttr = title ? ` title="${title.replace(/"/g, '&quot;')}"` : '';
    const extra = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${safeHref}"${titleAttr}${extra}>${text}</a>`;
  },
};

const markedInstance = new Marked({ gfm: true, breaks: true });
markedInstance.use({ renderer });

export const MarkdownView = memo(function MarkdownView({ text }: { text: string }) {
  const html = useMemo(() => {
    const rendered = markedInstance.parse(text) as string;
    return DOMPurify.sanitize(rendered, {
      ADD_ATTR: ['target', 'rel', 'data-copy-code'],
    });
  }, [text]);

  const handleClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const btn = target?.closest('button[data-copy-code]') as HTMLButtonElement | null;
    if (!btn) return;
    const wrap = btn.closest('.gh-code-wrap');
    const code = wrap?.querySelector('pre code')?.textContent ?? '';
    if (!code) return;
    void navigator.clipboard?.writeText(code).then(() => {
      const prev = btn.textContent;
      btn.textContent = 'Đã chép';
      window.setTimeout(() => {
        btn.textContent = prev || 'Sao chép';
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
