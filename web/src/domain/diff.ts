export interface EditDiffInfo {
  filePath: string;
  fileName: string;
  target: string;
  replacement: string;
  added: number;
  removed: number;
}

export interface SessionFileChange {
  filePath: string;
  fileName: string;
  verb: 'Created' | 'Edited';
  added: number;
  removed: number;
  touches: number;
  latestDiff?: EditDiffInfo;
}

export interface ContextualDiffLine {
  kind: 'context' | 'del' | 'add' | 'ellipsis';
  text: string;
}

/** Computes exact changed line counts (+added / -removed) trimming unchanged outer lines. */
export function computeLineDiffCounts(
  target: string,
  replacement: string
): { added: number; removed: number } {
  const oldLines = target ? target.split('\n') : [];
  const newLines = replacement ? replacement.split('\n') : [];

  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix += 1;
  }

  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (
    oldEnd > prefix &&
    newEnd > prefix &&
    oldLines[oldEnd - 1] === newLines[newEnd - 1]
  ) {
    oldEnd -= 1;
    newEnd -= 1;
  }

  return {
    removed: Math.max(0, oldEnd - prefix),
    added: Math.max(0, newEnd - prefix),
  };
}

/**
 * Builds a clean contextual unified diff by trimming unchanged leading/trailing lines
 * (keeping 2 lines of context around the actual edit hunk, matching GitHub / Cursor craft).
 */
export function buildContextualDiffLines(
  target: string,
  replacement: string,
  maxLinesPerSide = 48
): ContextualDiffLine[] {
  const oldLines = target ? target.split('\n') : [];
  const newLines = replacement ? replacement.split('\n') : [];

  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix += 1;
  }

  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (
    oldEnd > prefix &&
    newEnd > prefix &&
    oldLines[oldEnd - 1] === newLines[newEnd - 1]
  ) {
    oldEnd -= 1;
    newEnd -= 1;
  }

  const out: ContextualDiffLine[] = [];
  const leadStart = Math.max(0, prefix - 2);
  if (leadStart > 0) {
    out.push({ kind: 'ellipsis', text: `… ${leadStart} dòng không đổi …` });
  }
  for (let i = leadStart; i < prefix; i += 1) {
    out.push({ kind: 'context', text: oldLines[i] });
  }

  const delSlice = oldLines.slice(prefix, oldEnd);
  for (const line of delSlice.slice(0, maxLinesPerSide)) {
    out.push({ kind: 'del', text: line });
  }
  if (delSlice.length > maxLinesPerSide) {
    out.push({ kind: 'ellipsis', text: `… còn ${delSlice.length - maxLinesPerSide} dòng bị xóa …` });
  }

  const addSlice = newLines.slice(prefix, newEnd);
  for (const line of addSlice.slice(0, maxLinesPerSide)) {
    out.push({ kind: 'add', text: line });
  }
  if (addSlice.length > maxLinesPerSide) {
    out.push({ kind: 'ellipsis', text: `… còn ${addSlice.length - maxLinesPerSide} dòng mới …` });
  }

  const trailEnd = Math.min(oldLines.length, oldEnd + 2);
  for (let i = oldEnd; i < trailEnd; i += 1) {
    out.push({ kind: 'context', text: oldLines[i] });
  }
  if (trailEnd < oldLines.length) {
    out.push({ kind: 'ellipsis', text: `… ${oldLines.length - trailEnd} dòng không đổi …` });
  }
  return out;
}
