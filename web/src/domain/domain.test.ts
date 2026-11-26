import assert from 'node:assert/strict';
import test from 'node:test';
import { buildContextualDiffLines, computeLineDiffCounts } from './diff.ts';
import { healPartialMarkdown, splitStreamingBlocks } from './markdown-stream.ts';
import {
  buildModelMenuEntries,
  FALLBACK_EFFORT_OPTION,
  FALLBACK_MODEL_OPTION,
  formatModelTriggerDisplay,
  modelSupportsThinkingEffort,
} from './model-catalog.ts';
import { formatDuration, formatRelativeTime } from './time.ts';
import { describeToolCall, parseUserMessageParts } from './tool-descriptor.ts';
import { extractSessionFileChanges, groupTimelineIntoTurns } from './turn-grouping.ts';
import type { TimelineItem } from '../types.ts';

test('computeLineDiffCounts trims unchanged outer prefix and suffix', () => {
  const res = computeLineDiffCounts('a\nb\nc\nd', 'a\nx\ny\nz\nd');
  assert.deepEqual(res, { added: 3, removed: 2 });
});

test('buildContextualDiffLines preserves 2 lines of surrounding context and emits ellipsis', () => {
  const oldText = ['1', '2', '3', '4', 'old', '5', '6', '7', '8'].join('\n');
  const newText = ['1', '2', '3', '4', 'new', '5', '6', '7', '8'].join('\n');
  const lines = buildContextualDiffLines(oldText, newText);
  assert.equal(lines[0].kind, 'ellipsis');
  assert.equal(lines.filter((l) => l.kind === 'context').length, 4);
  assert.equal(lines.filter((l) => l.kind === 'del').length, 1);
  assert.equal(lines.filter((l) => l.kind === 'add').length, 1);
  assert.equal(lines[lines.length - 1].kind, 'ellipsis');
});

test('parseUserMessageParts extracts Windows and POSIX @[file] mentions cleanly', () => {
  const parts = parseUserMessageParts('Read @[E:\\Sach\\Test\\app.tsx] and @[src/lib.rs] now');
  assert.deepEqual(parts, [
    { kind: 'text', value: 'Read ' },
    { kind: 'file', path: 'E:\\Sach\\Test\\app.tsx', name: 'app.tsx' },
    { kind: 'text', value: ' and ' },
    { kind: 'file', path: 'src/lib.rs', name: 'lib.rs' },
    { kind: 'text', value: ' now' },
  ]);
});

test('splitStreamingBlocks keeps blank lines inside code fences intact while splitting outer prose', () => {
  const md = [
    'Intro paragraph',
    '',
    '```ts',
    'const a = 1;',
    '',
    'const b = 2;',
    '```',
    '',
    'Trailing streaming line',
  ].join('\n');
  const { completed, active } = splitStreamingBlocks(md);
  assert.equal(completed.length, 2);
  assert.equal(completed[0], 'Intro paragraph');
  assert.ok(completed[1].includes('const a = 1;\n\nconst b = 2;'));
  assert.equal(active, 'Trailing streaming line');
});

test('healPartialMarkdown closes odd triple-backtick code fences safely', () => {
  assert.equal(healPartialMarkdown('```rs\nlet x = 1;'), '```rs\nlet x = 1;\n```');
  assert.equal(healPartialMarkdown('```rs\nlet x = 1;\n```'), '```rs\nlet x = 1;\n```');
});

test('groupTimelineIntoTurns groups activity clusters, caches by WeakMap, and aggregates file changes', () => {
  const items: TimelineItem[] = [
    {
      id: 'u1',
      stepIndex: 0,
      timestamp: '2026-11-26T10:00:00Z',
      payload: { kind: 'user_message', text: 'Fix bug' },
    },
    {
      id: 'tc-focus',
      stepIndex: 1,
      timestamp: '2026-11-26T10:00:01Z',
      payload: {
        kind: 'tool_call',
        tool: { id: 'f1', name: 'update_focus', input: { focus: 'Patching core' } },
      },
    },
    {
      id: 'tc-edit',
      stepIndex: 2,
      timestamp: '2026-11-26T10:00:04Z',
      payload: {
        kind: 'tool_call',
        tool: {
          id: 'e1',
          name: 'edit_file',
          input: { Path: 'src/main.rs', Target: 'old', Replacement: 'new1\nnew2' },
        },
      },
    },
    {
      id: 'asst-1',
      stepIndex: 3,
      timestamp: '2026-11-26T10:00:06Z',
      payload: { kind: 'assistant_message', text: 'All done!', model: 'gemini-4-neon-xhigh' },
    },
  ];

  const turns1 = groupTimelineIntoTurns(items);
  const turns2 = groupTimelineIntoTurns(items);
  assert.strictEqual(turns1, turns2, 'WeakMap cache must return exact same reference');
  assert.equal(turns1.length, 1);
  assert.equal(turns1[0].totalAdded, 2);
  assert.equal(turns1[0].totalRemoved, 1);
  assert.equal(turns1[0].segments[0].kind, 'activity');

  const changes1 = extractSessionFileChanges(turns1);
  const changes2 = extractSessionFileChanges(turns1);
  assert.strictEqual(changes1, changes2);
  assert.equal(changes1.length, 1);
  assert.equal(changes1[0].fileName, 'main.rs');
});

test('describeToolCall respects backend diffStats when write_file Content was compacted', () => {
  const described = describeToolCall({
    id: 'w1',
    name: 'write_file',
    input: { Path: 'crates/app/src/lib.rs', Overwrite: false },
    diffStats: { added: 142, removed: 0, isNewFile: true },
  });
  assert.equal(described.verb, 'Created');
  assert.equal(described.linesAdded, 142);
  assert.equal(described.fileName, 'lib.rs');
});

test('time formatters handle durations and relative timestamps cleanly', () => {
  assert.equal(formatDuration(0), null);
  assert.equal(formatDuration(45), '45s');
  assert.equal(formatDuration(125), '2m 5s');
  assert.equal(formatRelativeTime(new Date().toISOString()), 'now');
});

test('model-catalog groups Orchestrator variants and omits effort on fixed models', () => {
  const entries = buildModelMenuEntries(FALLBACK_MODEL_OPTION);
  assert.equal(entries.length, 9);
  assert.equal(entries[0].label, 'Gemini 4 Neon');
  assert.equal(entries[0].badge?.label, 'New');
  assert.deepEqual(entries[0].supportedEfforts, ['low', 'medium', 'high', 'xhigh']);
  const carbon = entries.find((e) => e.value === 'gemini-4-carbon');
  assert.deepEqual(carbon?.supportedEfforts, ['low', 'medium', 'high']);
  const orch = entries.find((e) => e.label === 'Orchestrator');
  assert.ok(orch);
  assert.equal(orch.orchestratorVariants?.length, 3);

  assert.equal(modelSupportsThinkingEffort('gemini-4-neon'), true);
  assert.equal(modelSupportsThinkingEffort('claude-sonnet-4-6'), false);
  assert.equal(modelSupportsThinkingEffort('claude-opus-4-6-thinking'), false);
  assert.equal(modelSupportsThinkingEffort('gpt-oss-120b-medium'), false);

  const neonTrigger = formatModelTriggerDisplay(
    { ...FALLBACK_MODEL_OPTION, currentValue: 'gemini-4-neon' },
    { ...FALLBACK_EFFORT_OPTION, currentValue: 'low' }
  );
  assert.equal(neonTrigger.primary, 'Gemini 4 Neon');
  assert.equal(neonTrigger.secondary, 'Low');

  const claudeTrigger = formatModelTriggerDisplay(
    { ...FALLBACK_MODEL_OPTION, currentValue: 'claude-opus-4-6-thinking' },
    { ...FALLBACK_EFFORT_OPTION, currentValue: 'xhigh' }
  );
  assert.equal(claudeTrigger.primary, 'Claude Opus 4.6 (Thinking)');
  assert.equal(claudeTrigger.secondary, null);
});
