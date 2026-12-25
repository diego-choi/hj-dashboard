'use strict';
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

async function hash(secret) {
  const salt = crypto.randomBytes(16);
  return salt.toString('hex') + ':' + (await scrypt(secret, salt, 32)).toString('hex');
}
async function verify(secret, stored) {
  if (typeof secret !== 'string' || secret.length > 200 || !stored) return false;
  const [salt, key] = stored.split(':').map((x) => Buffer.from(x, 'hex'));
  return crypto.timingSafeEqual(await scrypt(secret, salt, 32), key);
}
const newToken = () => crypto.randomBytes(32).toString('base64url');
const tokenHash = (t) => crypto.createHash('sha256').update(t).digest('hex');

/* 창(window) 안에서 max번까지만 시도할 수 있다. 검사 전에 먼저 세어 동시 요청으로 넘지 못하게 한다. */
function limiter(max, windowMs, clock) {
  const hits = new Map();
  return {
    take(key) {
      const now = clock();
      for (const [k, v] of hits) if (v.until <= now) hits.delete(k);
      const h = hits.get(key) || { n: 0, until: now + windowMs };
      if (h.n >= max) return false;
      h.n += 1; hits.set(key, h);
      return true;
    },
    clear(key) { hits.delete(key); }
  };
}
module.exports = { hash, verify, newToken, tokenHash, limiter };
