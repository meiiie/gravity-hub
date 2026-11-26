/** Closes an unclosed triple-backtick code fence while a response is still streaming. */
export function healPartialMarkdown(text: string): string {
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
export function splitStreamingBlocks(text: string): { completed: string[]; active: string } {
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
