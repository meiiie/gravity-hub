import { DurableObject } from 'cloudflare:workers';
import {
  generatePairingCode,
  hashPassword,
  randomHex,
  sha256Hex,
  verifyPassword,
} from './crypto';

export interface UserInfo {
  id: string;
  email: string;
  displayName: string;
  createdAt: number;
}

export interface DeviceRecord {
  id: string;
  userId: string;
  name: string;
  os: string;
  arch: string;
  version: string;
  createdAt: number;
  lastSeenAt: number;
}

export interface PendingCodeResult {
  code: string;
  pollSecret: string;
  expiresAt: number;
}

export type PollCodeResult =
  | { status: 'pending'; expiresAt: number }
  | { status: 'expired' }
  | { status: 'approved'; deviceId: string; deviceToken: string; deviceName: string };

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_LOGIN_FAILURES_PER_WINDOW = 10;
const MAX_REGISTERS_PER_WINDOW = 8;

export class AccountsDO extends DurableObject<unknown> {
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          display_name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS devices (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          os TEXT NOT NULL,
          arch TEXT NOT NULL,
          version TEXT NOT NULL,
          token_hash TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          last_seen_at INTEGER NOT NULL,
          revoked_at INTEGER
        );
        CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);
        CREATE TABLE IF NOT EXISTS device_codes (
          code TEXT PRIMARY KEY,
          poll_secret_hash TEXT NOT NULL,
          device_name TEXT NOT NULL,
          os TEXT NOT NULL,
          arch TEXT NOT NULL,
          version TEXT NOT NULL,
          status TEXT NOT NULL,
          user_id TEXT,
          device_id TEXT,
          issued_token TEXT,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS setup_keys (
          key_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS auth_rate_limits (
          bucket TEXT NOT NULL,
          attempted_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_auth_rate_bucket ON auth_rate_limits(bucket, attempted_at);
      `);
    });
  }

  private checkRateLimit(bucket: string, limit: number): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const cutoff = now - AUTH_RATE_WINDOW_MS;
    this.ctx.storage.sql.exec('DELETE FROM auth_rate_limits WHERE attempted_at < ?', cutoff);
    const rows = this.ctx.storage.sql
      .exec<{ attempted_at: number }>(
        'SELECT attempted_at FROM auth_rate_limits WHERE bucket = ? AND attempted_at >= ? ORDER BY attempted_at ASC',
        bucket,
        cutoff
      )
      .toArray();
    if (rows.length >= limit) {
      const oldest = rows[0].attempted_at;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + AUTH_RATE_WINDOW_MS - now) / 1000));
      return { allowed: false, retryAfterSec };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  private recordRateAttempt(bucket: string): void {
    this.ctx.storage.sql.exec(
      'INSERT INTO auth_rate_limits (bucket, attempted_at) VALUES (?, ?)',
      bucket,
      Date.now()
    );
  }

  private clearRateBucket(bucket: string): void {
    this.ctx.storage.sql.exec('DELETE FROM auth_rate_limits WHERE bucket = ?', bucket);
  }

  async registerUser(
    emailRaw: string,
    displayNameRaw: string,
    password: string,
    clientIp = 'unknown'
  ): Promise<
    | { ok: true; user: UserInfo; sessionToken: string }
    | { ok: false; error: string; rateLimited?: boolean; retryAfterSec?: number }
  > {
    const ipBucket = `reg-ip:${clientIp}`;
    const ipCheck = this.checkRateLimit(ipBucket, MAX_REGISTERS_PER_WINDOW);
    if (!ipCheck.allowed) {
      return {
        ok: false,
        error: `Quá nhiều lượt đăng ký. Thử lại sau ${ipCheck.retryAfterSec} giây.`,
        rateLimited: true,
        retryAfterSec: ipCheck.retryAfterSec,
      };
    }

    const email = emailRaw.trim().toLowerCase();
    const displayName = displayNameRaw.trim() || email.split('@')[0] || 'User';
    if (!email || !email.includes('@') || email.length > 160) {
      return { ok: false, error: 'Email không hợp lệ.' };
    }
    if (password.length < 8 || password.length > 128) {
      return { ok: false, error: 'Mật khẩu cần tối thiểu 8 ký tự.' };
    }

    const existing = this.ctx.storage.sql
      .exec<{ id: string }>('SELECT id FROM users WHERE email = ?', email)
      .toArray();
    if (existing.length > 0) {
      this.recordRateAttempt(ipBucket);
      return { ok: false, error: 'Email này đã được đăng ký. Hãy chuyển sang Đăng nhập.' };
    }

    this.recordRateAttempt(ipBucket);
    const id = crypto.randomUUID();
    const now = Date.now();
    const passwordHash = await hashPassword(password);
    this.ctx.storage.sql.exec(
      'INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
      id,
      email,
      displayName,
      passwordHash,
      now
    );

    const sessionToken = await this.createSession(id);
    return {
      ok: true,
      user: { id, email, displayName, createdAt: now },
      sessionToken,
    };
  }

  async loginUser(
    emailRaw: string,
    password: string,
    clientIp = 'unknown'
  ): Promise<
    | { ok: true; user: UserInfo; sessionToken: string }
    | { ok: false; error: string; rateLimited?: boolean; retryAfterSec?: number }
  > {
    const email = emailRaw.trim().toLowerCase();
    const emailBucket = `login-email:${email}`;
    const ipBucket = `login-ip:${clientIp}`;
    const emailCheck = this.checkRateLimit(emailBucket, MAX_LOGIN_FAILURES_PER_WINDOW);
    if (!emailCheck.allowed) {
      return {
        ok: false,
        error: `Đăng nhập sai quá nhiều lần. Thử lại sau ${emailCheck.retryAfterSec} giây.`,
        rateLimited: true,
        retryAfterSec: emailCheck.retryAfterSec,
      };
    }
    const ipCheck = this.checkRateLimit(ipBucket, MAX_LOGIN_FAILURES_PER_WINDOW * 2);
    if (!ipCheck.allowed) {
      return {
        ok: false,
        error: `Quá nhiều lượt thử từ địa chỉ này. Thử lại sau ${ipCheck.retryAfterSec} giây.`,
        rateLimited: true,
        retryAfterSec: ipCheck.retryAfterSec,
      };
    }

    const rows = this.ctx.storage.sql
      .exec<{
        id: string;
        email: string;
        display_name: string;
        password_hash: string;
        created_at: number;
      }>('SELECT id, email, display_name, password_hash, created_at FROM users WHERE email = ?', email)
      .toArray();
    if (rows.length === 0) {
      this.recordRateAttempt(emailBucket);
      this.recordRateAttempt(ipBucket);
      return { ok: false, error: 'Email hoặc mật khẩu không đúng.' };
    }
    const row = rows[0];
    const valid = await verifyPassword(password, row.password_hash);
    if (!valid) {
      this.recordRateAttempt(emailBucket);
      this.recordRateAttempt(ipBucket);
      return { ok: false, error: 'Email hoặc mật khẩu không đúng.' };
    }

    this.clearRateBucket(emailBucket);
    const sessionToken = await this.createSession(row.id);
    return {
      ok: true,
      user: {
        id: row.id,
        email: row.email,
        displayName: row.display_name,
        createdAt: row.created_at,
      },
      sessionToken,
    };
  }

  async verifySession(rawToken: string): Promise<UserInfo | null> {
    if (!rawToken || rawToken.length < 32) return null;
    const hash = await sha256Hex(rawToken);
    const now = Date.now();
    const rows = this.ctx.storage.sql
      .exec<{
        id: string;
        email: string;
        display_name: string;
        created_at: number;
        expires_at: number;
      }>(
        `SELECT u.id, u.email, u.display_name, u.created_at, s.expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`,
        hash
      )
      .toArray();
    if (rows.length === 0) return null;
    if (rows[0].expires_at < now) {
      this.ctx.storage.sql.exec('DELETE FROM sessions WHERE token_hash = ?', hash);
      return null;
    }
    return {
      id: rows[0].id,
      email: rows[0].email,
      displayName: rows[0].display_name,
      createdAt: rows[0].created_at,
    };
  }

  async deleteSession(rawToken: string): Promise<void> {
    if (!rawToken) return;
    const hash = await sha256Hex(rawToken);
    this.ctx.storage.sql.exec('DELETE FROM sessions WHERE token_hash = ?', hash);
  }

  async createSetupKey(userId: string): Promise<{ key: string; expiresAt: number }> {
    const now = Date.now();
    this.ctx.storage.sql.exec('DELETE FROM setup_keys WHERE expires_at < ?', now);
    const key = randomHex(20);
    const keyHash = await sha256Hex(key);
    const expiresAt = now + CODE_TTL_MS;
    this.ctx.storage.sql.exec(
      'INSERT INTO setup_keys (key_hash, user_id, expires_at) VALUES (?, ?, ?)',
      keyHash,
      userId,
      expiresAt
    );
    return { key, expiresAt };
  }

  async redeemSetupKey(
    rawKey: string,
    meta: { deviceName: string; os: string; arch: string; version: string }
  ): Promise<
    | { ok: true; deviceId: string; deviceToken: string; deviceName: string }
    | { ok: false; error: string }
  > {
    const trimmed = rawKey.trim();
    if (trimmed.length < 24) {
      return { ok: false, error: 'Setup key không hợp lệ.' };
    }
    const now = Date.now();
    const keyHash = await sha256Hex(trimmed);
    const rows = this.ctx.storage.sql
      .exec<{ user_id: string; expires_at: number }>(
        'SELECT user_id, expires_at FROM setup_keys WHERE key_hash = ?',
        keyHash
      )
      .toArray();
    if (rows.length === 0) {
      return { ok: false, error: 'Setup key không tồn tại hoặc đã được sử dụng.' };
    }
    // Single-use: burn immediately regardless of expiry
    this.ctx.storage.sql.exec('DELETE FROM setup_keys WHERE key_hash = ?', keyHash);
    if (rows[0].expires_at < now) {
      return { ok: false, error: 'Setup key đã hết hạn (quá 10 phút). Hãy tạo lệnh mới trên web.' };
    }

    const userId = rows[0].user_id;
    const deviceId = crypto.randomUUID();
    const deviceToken = randomHex(32);
    const tokenHash = await sha256Hex(deviceToken);
    const finalName = (meta.deviceName.trim() || 'My Computer').slice(0, 80);

    this.ctx.storage.sql.exec(
      `INSERT INTO devices (id, user_id, name, os, arch, version, token_hash, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      deviceId,
      userId,
      finalName,
      meta.os.slice(0, 32) || 'unknown',
      meta.arch.slice(0, 32) || 'unknown',
      meta.version.slice(0, 32) || '0.1.0',
      tokenHash,
      now,
      now
    );

    return { ok: true, deviceId, deviceToken, deviceName: finalName };
  }

  async createDeviceCode(meta: {
    deviceName: string;
    os: string;
    arch: string;
    version: string;
  }): Promise<PendingCodeResult> {
    const now = Date.now();
    this.ctx.storage.sql.exec('DELETE FROM device_codes WHERE expires_at < ?', now);

    let code = generatePairingCode();
    for (let i = 0; i < 6; i++) {
      const hit = this.ctx.storage.sql
        .exec<{ code: string }>('SELECT code FROM device_codes WHERE code = ?', code)
        .toArray();
      if (hit.length === 0) break;
      code = generatePairingCode();
    }

    const pollSecret = randomHex(24);
    const pollSecretHash = await sha256Hex(pollSecret);
    const expiresAt = now + CODE_TTL_MS;

    this.ctx.storage.sql.exec(
      `INSERT INTO device_codes
        (code, poll_secret_hash, device_name, os, arch, version, status, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
      code,
      pollSecretHash,
      meta.deviceName.slice(0, 80) || 'My Computer',
      meta.os.slice(0, 32) || 'unknown',
      meta.arch.slice(0, 32) || 'unknown',
      meta.version.slice(0, 32) || '0.1.0',
      expiresAt
    );

    return { code, pollSecret, expiresAt };
  }

  async approveDeviceCode(
    userId: string,
    codeRaw: string,
    customName?: string
  ): Promise<{ ok: true; device: DeviceRecord } | { ok: false; error: string }> {
    const code = codeRaw.trim().toUpperCase();
    const now = Date.now();
    const rows = this.ctx.storage.sql
      .exec<{
        code: string;
        device_name: string;
        os: string;
        arch: string;
        version: string;
        status: string;
        expires_at: number;
      }>('SELECT * FROM device_codes WHERE code = ?', code)
      .toArray();

    if (rows.length === 0) {
      return { ok: false, error: 'Mã ghép nối không tồn tại hoặc đã hết hạn.' };
    }
    const row = rows[0];
    if (row.expires_at < now) {
      this.ctx.storage.sql.exec('DELETE FROM device_codes WHERE code = ?', code);
      return { ok: false, error: 'Mã ghép nối đã hết hạn. Hãy chạy lại neko-hub login.' };
    }
    if (row.status !== 'pending') {
      return { ok: false, error: 'Mã ghép nối này đã được sử dụng.' };
    }

    const deviceId = crypto.randomUUID();
    const deviceToken = randomHex(32);
    const tokenHash = await sha256Hex(deviceToken);
    const finalName = (customName?.trim() || row.device_name || 'My Computer').slice(0, 80);

    this.ctx.storage.sql.exec(
      `INSERT INTO devices (id, user_id, name, os, arch, version, token_hash, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      deviceId,
      userId,
      finalName,
      row.os,
      row.arch,
      row.version,
      tokenHash,
      now,
      now
    );

    this.ctx.storage.sql.exec(
      `UPDATE device_codes
       SET status = 'approved', user_id = ?, device_id = ?, issued_token = ?, device_name = ?
       WHERE code = ?`,
      userId,
      deviceId,
      deviceToken,
      finalName,
      code
    );

    return {
      ok: true,
      device: {
        id: deviceId,
        userId,
        name: finalName,
        os: row.os,
        arch: row.arch,
        version: row.version,
        createdAt: now,
        lastSeenAt: now,
      },
    };
  }

  async pollDeviceCode(codeRaw: string, pollSecret: string): Promise<PollCodeResult> {
    const code = codeRaw.trim().toUpperCase();
    const now = Date.now();
    const rows = this.ctx.storage.sql
      .exec<{
        poll_secret_hash: string;
        status: string;
        device_id: string | null;
        device_name: string;
        issued_token: string | null;
        expires_at: number;
      }>('SELECT poll_secret_hash, status, device_id, device_name, issued_token, expires_at FROM device_codes WHERE code = ?', code)
      .toArray();

    if (rows.length === 0) return { status: 'expired' };
    const row = rows[0];
    const secretHash = await sha256Hex(pollSecret);
    if (secretHash !== row.poll_secret_hash) return { status: 'expired' };
    if (row.expires_at < now) {
      this.ctx.storage.sql.exec('DELETE FROM device_codes WHERE code = ?', code);
      return { status: 'expired' };
    }
    if (row.status === 'approved' && row.device_id && row.issued_token) {
      // One-time retrieval: immediately delete the plaintext issued token after handoff
      this.ctx.storage.sql.exec('DELETE FROM device_codes WHERE code = ?', code);
      return {
        status: 'approved',
        deviceId: row.device_id,
        deviceToken: row.issued_token,
        deviceName: row.device_name,
      };
    }
    return { status: 'pending', expiresAt: row.expires_at };
  }

  async listDevices(userId: string): Promise<DeviceRecord[]> {
    const rows = this.ctx.storage.sql
      .exec<{
        id: string;
        user_id: string;
        name: string;
        os: string;
        arch: string;
        version: string;
        created_at: number;
        last_seen_at: number;
      }>(
        `SELECT id, user_id, name, os, arch, version, created_at, last_seen_at
         FROM devices
         WHERE user_id = ? AND revoked_at IS NULL
         ORDER BY last_seen_at DESC`,
        userId
      )
      .toArray();
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      name: r.name,
      os: r.os,
      arch: r.arch,
      version: r.version,
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at,
    }));
  }

  async verifyDeviceOwner(userId: string, deviceId: string): Promise<DeviceRecord | null> {
    const rows = this.ctx.storage.sql
      .exec<{
        id: string;
        user_id: string;
        name: string;
        os: string;
        arch: string;
        version: string;
        created_at: number;
        last_seen_at: number;
      }>(
        `SELECT id, user_id, name, os, arch, version, created_at, last_seen_at
         FROM devices
         WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
        deviceId,
        userId
      )
      .toArray();
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      id: r.id,
      userId: r.user_id,
      name: r.name,
      os: r.os,
      arch: r.arch,
      version: r.version,
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at,
    };
  }

  async verifyDeviceToken(deviceId: string, rawToken: string): Promise<DeviceRecord | null> {
    if (!deviceId || !rawToken || rawToken.length < 32) return null;
    const hash = await sha256Hex(rawToken);
    const rows = this.ctx.storage.sql
      .exec<{
        id: string;
        user_id: string;
        name: string;
        os: string;
        arch: string;
        version: string;
        created_at: number;
        last_seen_at: number;
      }>(
        `SELECT id, user_id, name, os, arch, version, created_at, last_seen_at
         FROM devices
         WHERE id = ? AND token_hash = ? AND revoked_at IS NULL`,
        deviceId,
        hash
      )
      .toArray();
    if (rows.length === 0) return null;
    const now = Date.now();
    this.ctx.storage.sql.exec('UPDATE devices SET last_seen_at = ? WHERE id = ?', now, deviceId);
    const r = rows[0];
    return {
      id: r.id,
      userId: r.user_id,
      name: r.name,
      os: r.os,
      arch: r.arch,
      version: r.version,
      createdAt: r.created_at,
      lastSeenAt: now,
    };
  }

  async revokeDevice(userId: string, deviceId: string): Promise<boolean> {
    const now = Date.now();
    const res = this.ctx.storage.sql.exec(
      'UPDATE devices SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
      now,
      deviceId,
      userId
    );
    return res.rowsWritten > 0;
  }

  async renameDevice(
    userId: string,
    deviceId: string,
    newNameRaw: string
  ): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
    const clean = newNameRaw.trim().slice(0, 80);
    if (!clean) {
      return { ok: false, error: 'Tên máy tính không được để trống.' };
    }
    const res = this.ctx.storage.sql.exec(
      'UPDATE devices SET name = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
      clean,
      deviceId,
      userId
    );
    if (res.rowsWritten === 0) {
      return { ok: false, error: 'Không tìm thấy máy tính.' };
    }
    return { ok: true, name: clean };
  }

  private async createSession(userId: string): Promise<string> {
    const token = randomHex(32);
    const hash = await sha256Hex(token);
    const expiresAt = Date.now() + SESSION_TTL_MS;
    this.ctx.storage.sql.exec(
      'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
      hash,
      userId,
      expiresAt
    );
    return token;
  }
}
