import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// Exercise the production Worker router without starting Cloudflare or touching accounts.
function loadModule(name) {
  if (name === './accounts_do') return { AccountsDO: class {} };
  if (name === './device_relay_do') return { DeviceRelayDO: class {} };
  const source = readFileSync(new URL('../src/' + name.replace('./', '') + '.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, require: loadModule, URL, Response, Request, crypto, atob, btoa });
  return exports;
}

const worker = loadModule('./index').default;
const { renderHomeHtml } = loadModule('./home_html');
const env = { ACCOUNTS: { getByName: () => { throw new Error('Public pages must not call account methods'); } } };

test('homepage is public HTML with a short public cache lifetime', async () => {
  const response = await worker.fetch(new Request('https://hub.example/'), env);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.equal(response.headers.get('cache-control'), 'public, max-age=300');
  const html = await response.text();
  assert.match(html, /AI ở nhà/);
  assert.match(html, /irm https:\/\/hub.example\/install.ps1 \| iex/);
  assert.match(html, /href="\/app"/);
  const ids = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), (match) => match[1]));
  for (const [, references] of html.matchAll(/aria-labelledby="([^"]+)"/g)) {
    for (const id of references.split(/\s+/)) assert.ok(ids.has(id), 'Missing accessible label: ' + id);
  }
  new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
});

test('portal and old pairing links retain their form, code, and upstream nonce policy', async () => {
  const nonces = new Set();
  for (const path of ['/app', '/download', '/pair?code=neko-ABC123', '/?code=neko-ABC123']) {
    const response = await worker.fetch(new Request('https://hub.example' + path), env);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('cache-control'), 'no-cache', path);
    const html = await response.text();
    assert.match(html, /id="authForm"/, path);
    assert.match(html, /id="pairForm"/, path);
    assert.match(html, /<a class="brand" href="\/" aria-label="NekoHub — Trang chủ">/, path);
    const script = html.match(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/);
    assert.ok(script, 'Portal script must carry a CSP nonce: ' + path);
    assert.ok(response.headers.get('content-security-policy').includes("'nonce-" + script[1] + "'"), path);
    assert.ok(!nonces.has(script[1]), 'Each portal response must use a fresh nonce');
    nonces.add(script[1]);
    new vm.Script(script[2]);
    if (path.includes('code=')) assert.match(html, /value="NEKO-ABC123"/, path);
  }
});

test('HEAD preserves the public page and installer headers without rendering a body or calling accounts', async () => {
  for (const path of ['/', '/app', '/download', '/pair?code=neko-ABC123', '/?code=neko-ABC123', '/healthz', '/install.ps1', '/install.sh']) {
    const get = await worker.fetch(new Request('https://hub.example' + path), env);
    const head = await worker.fetch(new Request('https://hub.example' + path, { method: 'HEAD' }), env);
    assert.equal(head.status, get.status, path);
    assert.equal(await head.text(), '', path);
    for (const header of ['content-type', 'cache-control', 'x-content-type-options', 'x-frame-options']) {
      assert.equal(head.headers.get(header), get.headers.get(header), path + ': ' + header);
    }
  }
});

test('all platform downloads still redirect to this project’s release assets', async () => {
  for (const [os, asset] of Object.entries({ windows: 'nekohub-windows-x86_64.exe', macos: 'nekohub-macos-arm64', linux: 'nekohub-linux-x86_64', ios: 'NekoHub-unsigned.ipa' })) {
    const response = await worker.fetch(new Request('https://hub.example/dl/' + os), env);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), 'https://github.com/meiiie/neko-hub/releases/latest/download/' + asset);
  }
});

test('a saved computer link opens sign-in, while APIs remain unauthorized', async () => {
  const localEnv = { ACCOUNTS: { getByName: () => ({}) } };
  const response = await worker.fetch(new Request('https://hub.example/d/abc-123/'), localEnv);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), 'https://hub.example/app');
  const api = await worker.fetch(new Request('https://hub.example/d/abc-123/api/sessions'), localEnv);
  assert.equal(api.status, 401);
});

test('the origin is escaped as text and cannot inject a script into the homepage', () => {
  const html = renderHomeHtml('https://hub.example/<script>"&\'');
  assert.match(html, /https:\/\/hub.example\/&lt;script&gt;&quot;&amp;&#39;/);
  assert.equal((html.match(/<script>/g) ?? []).length, 1);
});
