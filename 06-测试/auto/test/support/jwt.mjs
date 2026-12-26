// 零依赖 HS256 JWT 签发/校验：供 contract / integration 用测试密钥自签 token。
// 只实现测试需要的 HS256；不做算法协商，避免把测试工具变成万能令牌工厂。
import crypto from 'node:crypto';

const b64u = (buf) => Buffer.from(buf).toString('base64url');

function parseExpiresIn(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === 'number') return value;
  const m = String(value).trim().match(/^(-?\d+)\s*(s|m|h|d)?$/i);
  if (!m) throw new Error(`不支持的 expiresIn: ${value}`);
  const n = Number(m[1]);
  const unit = (m[2] || 's').toLowerCase();
  return n * ({ s: 1, m: 60, h: 3600, d: 86400 }[unit] ?? 1);
}

export function signHS256(payload, secret, { expiresIn } = {}) {
  if (!secret) throw new Error('JWT_SECRET 未配置，无法自签 token');
  const body = { ...payload };
  const expires = parseExpiresIn(expiresIn);
  if (expires !== null) body.exp = Math.floor(Date.now() / 1000) + expires;
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const data = `${head}.${b64u(JSON.stringify(body))}`;
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyHS256(token, secret) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('invalid token');
  const [head, body, sig] = parts;
  const header = JSON.parse(Buffer.from(head, 'base64url').toString('utf8'));
  if (header.alg !== 'HS256') throw new Error('invalid algorithm');
  const expected = crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  if (Buffer.byteLength(sig) !== Buffer.byteLength(expected)) throw new Error('invalid signature');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) throw new Error('invalid signature');
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (payload.exp && Math.floor(Date.now() / 1000) >= payload.exp) {
    const err = new Error('jwt expired');
    err.name = 'TokenExpiredError';
    throw err;
  }
  return payload;
}

export function decode(token) {
  const body = String(token || '').split('.')[1];
  if (!body) throw new Error('invalid token');
  return JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
}

/** 构造一枚已过期 token（exp 直接写死，便于边界用例） */
export function expiredToken(openid, secret, secondsAgo = 60) {
  return signHS256({ openid, exp: Math.floor(Date.now() / 1000) - secondsAgo }, secret);
}
