import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDuration, formatRelativeTime, formatUptime } from '../domain/time.ts';
import { en } from './en.ts';
import { vi } from './vi.ts';

function collectLeafPaths(obj: Record<string, unknown>, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [subK, subV] of collectLeafPaths(v as Record<string, unknown>, path)) {
        out.set(subK, subV);
      }
    } else {
      out.set(path, typeof v);
      if (typeof v === 'string') {
        assert.ok(v.trim().length > 0, `Empty translation string at ${path}`);
      }
    }
  }
  return out;
}

test('vi and en catalogs have identical key structure and value types', () => {
  const viLeaves = collectLeafPaths(vi as unknown as Record<string, unknown>);
  const enLeaves = collectLeafPaths(en as unknown as Record<string, unknown>);

  assert.equal(viLeaves.size, enLeaves.size);
  for (const [path, viType] of viLeaves) {
    assert.equal(enLeaves.get(path), viType, `Mismatch at ${path}`);
  }
});

test('time formatters localize cleanly between vi and en', () => {
  const nowIso = new Date().toISOString();
  assert.equal(formatRelativeTime(nowIso, 'vi'), 'vừa xong');
  assert.equal(formatRelativeTime(nowIso, 'en'), 'now');

  assert.equal(formatDuration(125, 'vi'), '2p 5s');
  assert.equal(formatDuration(125, 'en'), '2m 5s');

  assert.equal(formatUptime(3660, 'vi'), '1g 1p');
  assert.equal(formatUptime(3660, 'en'), '1h 1m');
});
