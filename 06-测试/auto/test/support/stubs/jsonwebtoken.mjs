// jsonwebtoken 打桩：让产品代码（auth.js）可加载，并复用测试的 HS256 实现。
import { signHS256, verifyHS256 } from '../../support/jwt.mjs';

export function sign(payload, secret, options = {}) {
  return signHS256(payload, secret, options);
}

export function verify(token, secret) {
  return verifyHS256(token, secret);
}

export class TokenExpiredError extends Error {
  constructor(message = 'jwt expired') {
    super(message);
    this.name = 'TokenExpiredError';
  }
}

export default { sign, verify, TokenExpiredError };
