interface FenceState {
  char: '`' | '~';
  len: number;
}

function parseFenceOpen(line: string): FenceState | null {
  const match = /^\s*(`{3,}|~{3,})/.exec(line);
  if (!match) return null;
  const marker = match[1];
  const ch = marker[0] as '`' | '~';
  // Backtick info strings cannot contain backticks (CommonMark spec)
  if (ch === '`' && line.slice(match[0].length).includes('`')) return null;
  return { char: ch, len: marker.length };
}

function isFenceClose(line: string, fence: FenceState): boolean {
  const trimmed = line.trim();
  if (trimmed.length < fence.len) return false;
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] !== fence.char) return false;
  }
  return true;
}

/**
 * Heals incomplete Markdown constructs at the live streaming tail so tokens render cleanly
 * without flashing raw backticks, asterisks, broken links, or unrendered table pipes.
 */
export function healPartialMarkdown(text: string): string {
  if (!text) return text;
  const lines = text.split('\n');
  let openFence: FenceState | null = null;
  let mathDollarCount = 0;

  for (const line of lines) {
    if (!openFence) {
      const opened = parseFenceOpen(line);
      if (opened) {
        openFence = opened;
        continue;
      }
      if (/^\s*\$\$\s*$/.test(line)) {
        mathDollarCount += 1;
      }
    } else if (isFenceClose(line, openFence)) {
      openFence = null;
    }
  }

  // Inside an unclosed fenced code block: close with the exact fence char & length.
  if (openFence) {
    return `${text}\n${openFence.char.repeat(openFence.len)}`;
  }

  // Inside an unclosed display math block `$$`.
  if (mathDollarCount % 2 === 1) {
    return `${text}\n$$`;
  }

  let out = text;

  // Strip dangling incomplete HTML opening tag at the very end (`<span`, `<div class="...`).
  out = out.replace(/<[a-zA-Z][^>\n]*$/, '');

  // Heal trailing incomplete Markdown image (`![alt](url...`) or link (`[label](url...`).
  out = out.replace(/!\[[^\]\n]*\]\([^)\n]*$/, '');
  out = out.replace(/\[([^\]\n]+)\]\([^)\n]*$/, '$1');

  // Heal trailing incomplete GFM table header row (`| A | B |`) before separator line arrives.
  const outLines = out.split('\n');
  const lastIdx = outLines.length - 1;
  const lastLine = outLines[lastIdx]?.trim() ?? '';
  const prevLine = lastIdx > 0 ? (outLines[lastIdx - 1]?.trim() ?? '') : '';
  if (
    lastLine.startsWith('|') &&
    lastLine.endsWith('|') &&
    !prevLine.startsWith('|') &&
    !/^\|[\s:|-]+\|$/.test(lastLine)
  ) {
    const colCount = lastLine
      .slice(1, -1)
      .split('|')
      .filter((c) => c.trim().length > 0).length;
    if (colCount >= 2) {
      const sep = `| ${Array(colCount).fill('---').join(' | ')} |`;
      return `${out}\n${sep}`;
    }
  }

  // Heal unclosed inline formatting tokens on the active trailing line only
  // (never alter a closing code fence line like ``` or ~~~).
  const activeLine = outLines[lastIdx] ?? '';
  if (/^\s*(?:`{3,}|~{3,})\s*$/.test(activeLine)) {
    return out;
  }
  // 1. Unclosed inline code backtick (`...`)
  const backticks = (activeLine.match(/`/g) ?? []).length;
  if (backticks % 2 === 1) {
    return `${out}\``;
  }

  // Strip inline code spans before counting bold/strikethrough delimiters.
  const withoutCode = activeLine.replace(/`[^`]*`/g, '');
  const boldStarCount = (withoutCode.match(/\*\*/g) ?? []).length;
  if (boldStarCount % 2 === 1 && /\*\*\S/.test(withoutCode)) {
    return `${out}**`;
  }
  const boldUnderCount = (withoutCode.match(/__/g) ?? []).length;
  if (boldUnderCount % 2 === 1 && /__\S/.test(withoutCode)) {
    return `${out}__`;
  }
  const strikeCount = (withoutCode.match(/~~/g) ?? []).length;
  if (strikeCount % 2 === 1 && /~~\S/.test(withoutCode)) {
    return `${out}~~`;
  }

  return out;
}

/**
 * Splits a streaming markdown string into immutable completed blocks (never splitting inside
 * fenced code blocks of any length, tilde fences, display math `$$`, or GFM tables) and a
 * single active tail block so live token streaming stays O(1) per frame with zero DOM flicker.
 */
export function splitStreamingBlocks(text: string): { completed: string[]; active: string } {
  const lines = text.split('\n');
  const completed: string[] = [];
  let buf: string[] = [];
  let openFence: FenceState | null = null;
  let inMathBlock = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!openFence) {
      const opened = parseFenceOpen(line);
      if (opened) {
        openFence = opened;
      } else if (/^\s*\$\$\s*$/.test(line)) {
        inMathBlock = !inMathBlock;
      }
    } else if (isFenceClose(line, openFence)) {
      openFence = null;
    }

    if (!openFence && !inMathBlock && line.trim() === '' && buf.length > 0 && i < lines.length - 1) {
      // Keep multi-paragraph list items or blockquotes intact if next line continues them
      const nextLine = lines[i + 1] ?? '';
      const lastBufLine = buf[buf.length - 1] ?? '';
      const continuesQuote = lastBufLine.trimStart().startsWith('>') && nextLine.trimStart().startsWith('>');
      const continuesIndentedList = /^\s{2,}\S/.test(nextLine) && /^\s*(?:[-*+]|\d+\.)\s/.test(buf[0] ?? '');
      if (!continuesQuote && !continuesIndentedList) {
        completed.push(buf.join('\n'));
        buf = [];
        continue;
      }
    }
    buf.push(line);
  }
  return { completed, active: buf.join('\n') };
}
