import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { build } from 'esbuild';

test('the single motion bundle leaves the static page alone when a lifecycle API is absent', async () => {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('../client/home_motion.ts', import.meta.url))],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    logLevel: 'silent',
  });
  const source = outputFiles[0].text;
  assert.doesNotMatch(source, /\bimport\s*\(/, 'motion must not request another module');
  const script = new vm.Script(source);
  const unexpected = () => { throw new Error('Unsupported motion must not initialize'); };
  for (const absent of ['IntersectionObserver', 'ResizeObserver', 'matchMedia']) {
    const globals = { IntersectionObserver: unexpected, ResizeObserver: unexpected, matchMedia: unexpected };
    delete globals[absent];
    // No DOM is provided: even animation-engine startup must be skipped.
    assert.doesNotThrow(() => script.runInNewContext(globals, { timeout: 1000 }), absent);
  }
});
