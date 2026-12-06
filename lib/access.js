'use strict';

const { createHash, createHmac, timingSafeEqual, randomBytes } = require('node:crypto');
const NAME = '__Host-counter_session';
const LIFETIME = 30 * 24 * 60 * 60;
const hash = value => createHash('sha256').update(value).digest();
const safeEqual = (a, b) => typeof a === 'string' && timingSafeEqual(hash(a), hash(b));
const sign = (data, key) => createHmac('sha256', key).update('counter/session/v1/' + data).digest('base64url');

function issueCookie(key, now = Date.now()) {
  const data = Math.floor(now / 1000) + LIFETIME + '.' + randomBytes(16).toString('hex');
  const token = data + '.' + sign(data, key);
  return NAME + '=' + token + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + LIFETIME;
}

function authenticated(cookie, key, now = Date.now()) {
  if (typeof cookie !== 'string') return false;
  const value = cookie.split(';').map(pair => pair.trim()).find(pair => pair.startsWith(NAME + '='));
  if (!value) return false;
  const token = value.slice(NAME.length + 1);
  if (!/^\d{1,12}\.[0-9a-f]{32}\.[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const [expires, nonce, sig] = token.split('.');
  return Number(expires) > Math.floor(now / 1000) && safeEqual(sig, sign(expires + '.' + nonce, key));
}

module.exports = { safeEqual, issueCookie, authenticated };
