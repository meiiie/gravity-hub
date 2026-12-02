import { AccountsDO } from './accounts_do';
import { base64ToBytes, bytesToBase64 } from './crypto';
import { DeviceRelayDO } from './device_relay_do';
import { renderPortalHtml } from './portal_html';

export { AccountsDO, DeviceRelayDO };

export interface Env {
  ACCOUNTS: DurableObjectNamespace<AccountsDO>;
  DEVICE_RELAY: DurableObjectNamespace<DeviceRelayDO>;
}

const SESSION_COOKIE = 'neko_relay_session';

function parseCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function makeSessionCookie(token: string, requestUrl: URL, maxAgeSeconds = 30 * 24 * 3600): string {
  const secure = requestUrl.protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

async function getAuthedUser(request: Request, env: Env) {
  const token = parseCookie(request.headers.get('Cookie'), SESSION_COOKIE);
  if (!token) return null;
  const accounts = env.ACCOUNTS.getByName('global');
  return accounts.verifySession(token);
}

/**
 * Rewrites NekoHub SPA HTML served through `/d/<deviceId>/` so all static assets,
 * REST API calls, and WebSocket upgrades transparently stay scoped under `/d/<deviceId>`.
 */
function rewriteIndexHtmlForRelay(html: string, basePath: string): string {
  const inject = `<script>window.__NEKO_BASE_PATH__=${JSON.stringify(basePath)};</script>`;
  let out = html.replace('<head>', `<head>\n    ${inject}`);
  out = out.replaceAll('href="/assets/', `href="${basePath}/assets/`);
  out = out.replaceAll('src="/assets/', `src="${basePath}/assets/`);
  out = out.replaceAll('href="/manifest.webmanifest"', `href="${basePath}/manifest.webmanifest"`);
  out = out.replaceAll('href="/icon.svg"', `href="${basePath}/icon.svg"`);
  out = out.replaceAll('href="/favicon.ico"', `href="${basePath}/favicon.ico"`);
  out = out.replaceAll('href="/icon-192.png"', `href="${basePath}/icon-192.png"`);
  out = out.replaceAll('href="/apple-touch-icon.png"', `href="${basePath}/apple-touch-icon.png"`);
  return out;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const accounts = env.ACCOUNTS.getByName('global');

    // Health check
    if (path === '/healthz') {
      return Response.json({ status: 'ok', service: 'nekohub-relay' });
    }

    // Portal UI (Home & Device Code Approval shortcut)
    if (request.method === 'GET' && (path === '/' || path === '/pair')) {
      const code = url.searchParams.get('code') ?? '';
      return new Response(renderPortalHtml(url.origin, code), {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
        },
      });
    }

    // ─── Auth APIs ──────────────────────────────────────────────────────────
    if (request.method === 'POST' && path === '/api/relay/auth/register') {
      const body = (await request.json().catch(() => ({}))) as {
        email?: string;
        displayName?: string;
        password?: string;
      };
      const res = await accounts.registerUser(
        body.email ?? '',
        body.displayName ?? '',
        body.password ?? ''
      );
      if (!res.ok) return Response.json({ error: res.error }, { status: 400 });
      return Response.json(
        { ok: true, user: res.user },
        { headers: { 'set-cookie': makeSessionCookie(res.sessionToken, url) } }
      );
    }

    if (request.method === 'POST' && path === '/api/relay/auth/login') {
      const body = (await request.json().catch(() => ({}))) as {
        email?: string;
        password?: string;
      };
      const res = await accounts.loginUser(body.email ?? '', body.password ?? '');
      if (!res.ok) return Response.json({ error: res.error }, { status: 401 });
      return Response.json(
        { ok: true, user: res.user },
        { headers: { 'set-cookie': makeSessionCookie(res.sessionToken, url) } }
      );
    }

    if (request.method === 'POST' && path === '/api/relay/auth/logout') {
      const token = parseCookie(request.headers.get('Cookie'), SESSION_COOKIE);
      if (token) await accounts.deleteSession(token);
      return Response.json(
        { ok: true },
        { headers: { 'set-cookie': makeSessionCookie('', url, 0) } }
      );
    }

    if (request.method === 'GET' && path === '/api/relay/me') {
      const user = await getAuthedUser(request, env);
      if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 });
      return Response.json({ user });
    }

    // ─── Device Code Pairing Flow (PC CLI <-> Browser Approval) ─────────────
    if (request.method === 'POST' && path === '/api/relay/device-codes') {
      const body = (await request.json().catch(() => ({}))) as {
        deviceName?: string;
        os?: string;
        arch?: string;
        version?: string;
      };
      const created = await accounts.createDeviceCode({
        deviceName: body.deviceName ?? 'My Computer',
        os: body.os ?? 'unknown',
        arch: body.arch ?? 'unknown',
        version: body.version ?? '0.1.0',
      });
      return Response.json({
        ...created,
        verificationUrl: `${url.origin}/pair?code=${encodeURIComponent(created.code)}`,
      });
    }

    if (request.method === 'POST' && path === '/api/relay/device-codes/poll') {
      const body = (await request.json().catch(() => ({}))) as {
        code?: string;
        pollSecret?: string;
      };
      const polled = await accounts.pollDeviceCode(body.code ?? '', body.pollSecret ?? '');
      return Response.json(polled);
    }

    if (request.method === 'POST' && path === '/api/relay/device-codes/approve') {
      const user = await getAuthedUser(request, env);
      if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 });
      const body = (await request.json().catch(() => ({}))) as {
        code?: string;
        name?: string;
      };
      const res = await accounts.approveDeviceCode(user.id, body.code ?? '', body.name);
      if (!res.ok) return Response.json({ error: res.error }, { status: 400 });
      return Response.json({ ok: true, device: res.device });
    }

    // ─── User Device Management ─────────────────────────────────────────────
    if (request.method === 'GET' && path === '/api/relay/devices') {
      const user = await getAuthedUser(request, env);
      if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 });
      const devices = await accounts.listDevices(user.id);
      const enriched = await Promise.all(
        devices.map(async (d) => {
          const relay = env.DEVICE_RELAY.getByName(d.id);
          const status = await relay.isOnline();
          return { ...d, online: status.online, clientCount: status.clientCount };
        })
      );
      return Response.json({ devices: enriched });
    }

    const delMatch = /^\/api\/relay\/devices\/([a-f0-9-]+)$/i.exec(path);
    if (request.method === 'DELETE' && delMatch) {
      const user = await getAuthedUser(request, env);
      if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 });
      const deviceId = delMatch[1];
      const ok = await accounts.revokeDevice(user.id, deviceId);
      if (ok) {
        const relay = env.DEVICE_RELAY.getByName(deviceId);
        await relay.disconnectAll('Device revoked by owner');
      }
      return Response.json({ ok });
    }

    // ─── Outbound Agent WebSocket Endpoint (PC -> Cloudflare Relay) ─────────
    if (path === '/agent') {
      const deviceId =
        request.headers.get('X-Neko-Device-Id') ?? url.searchParams.get('device_id') ?? '';
      const authHeader = request.headers.get('Authorization') ?? '';
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const device = await accounts.verifyDeviceToken(deviceId, bearer);
      if (!device) {
        return Response.json({ error: 'invalid_device_credentials' }, { status: 401 });
      }
      const relay = env.DEVICE_RELAY.getByName(device.id);
      const doUrl = new URL(request.url);
      doUrl.searchParams.set('role', 'agent');
      return relay.fetch(new Request(doUrl.toString(), request));
    }

    // ─── Per-Device Multiplexed Proxy (/d/<device_id>/*) ────────────────────
    const deviceRoute = /^\/d\/([a-f0-9-]+)(\/.*)?$/i.exec(path);
    if (deviceRoute) {
      const deviceId = deviceRoute[1];
      const subPath = deviceRoute[2];
      if (!subPath) {
        return Response.redirect(`${url.origin}/d/${deviceId}/`, 302);
      }

      const user = await getAuthedUser(request, env);
      if (!user) {
        if (subPath.startsWith('/api/')) {
          return Response.json({ error: 'unauthorized' }, { status: 401 });
        }
        return Response.redirect(`${url.origin}/`, 302);
      }

      const owned = await accounts.verifyDeviceOwner(user.id, deviceId);
      if (!owned) {
        return Response.json({ error: 'forbidden' }, { status: 403 });
      }

      const relay = env.DEVICE_RELAY.getByName(deviceId);

      // WebSocket upgrade (/d/<device_id>/ws)
      if (
        subPath === '/ws' &&
        request.headers.get('Upgrade')?.toLowerCase() === 'websocket'
      ) {
        const doUrl = new URL(request.url);
        doUrl.searchParams.set('role', 'client');
        doUrl.searchParams.set('q', url.search.startsWith('?') ? url.search.slice(1) : '');
        return relay.fetch(new Request(doUrl.toString(), request));
      }

      // HTTP proxy over agent's outbound WSS
      const fwdHeaders: Record<string, string> = {};
      for (const [k, v] of request.headers.entries()) {
        const lk = k.toLowerCase();
        if (
          lk === 'host' ||
          lk === 'cookie' ||
          lk === 'authorization' ||
          lk === 'content-length' ||
          lk === 'accept-encoding' ||
          lk.startsWith('cf-') ||
          lk.startsWith('x-forwarded-')
        ) {
          continue;
        }
        fwdHeaders[lk] = v;
      }

      const bodyBuf =
        request.method === 'GET' || request.method === 'HEAD'
          ? new Uint8Array(0)
          : new Uint8Array(await request.arrayBuffer());

      const targetPath = `${subPath}${url.search}`;
      const res = await relay.proxyHttp({
        method: request.method,
        path: targetPath,
        headers: fwdHeaders,
        bodyB64: bodyBuf.byteLength > 0 ? bytesToBase64(bodyBuf) : '',
      });

      const outHeaders = new Headers();
      for (const [k, v] of Object.entries(res.headers)) {
        const lk = k.toLowerCase();
        if (lk === 'content-length' || lk === 'content-encoding' || lk === 'transfer-encoding' || lk === 'set-cookie') {
          continue;
        }
        outHeaders.set(k, v);
      }

      const rawBytes = base64ToBytes(res.bodyB64);
      const contentType = outHeaders.get('content-type') ?? '';
      if (res.status === 200 && contentType.includes('text/html')) {
        const html = new TextDecoder().decode(rawBytes);
        const rewritten = rewriteIndexHtmlForRelay(html, `/d/${deviceId}`);
        return new Response(rewritten, { status: res.status, headers: outHeaders });
      }

      return new Response(rawBytes, { status: res.status, headers: outHeaders });
    }

    return Response.json({ error: 'not_found' }, { status: 404 });
  },
};
