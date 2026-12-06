'use strict';

const { safeEqual, issueCookie, authenticated } = require('../lib/access');
const { CounterError, parseCommand } = require('../lib/counter');
const store = require('../lib/store');

function parseBody(req) {
  if ((req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new CounterError(415, 'Send a JSON request.');
  }
  let body = req.body;
  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  if ((typeof body === 'string' && Buffer.byteLength(body) > 2048) || Number(req.headers['content-length']) > 2048) {
    throw new CounterError(413, 'Request is too large.');
  }
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { throw new CounterError(400, 'Invalid JSON.'); }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new CounterError(400, 'Invalid request.');
  return body;
}

function checkOrigin(req) {
  if (req.headers['sec-fetch-site'] === 'cross-site') throw new CounterError(403, 'Cross-site request denied.');
  if (req.headers.origin === undefined) return;
  try {
    const url = new URL(req.headers.origin);
    if (['https:', 'http:'].includes(url.protocol) && url.host === req.headers.host) return;
  } catch {}
  throw new CounterError(403, 'Cross-site request denied.');
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('Vary', 'Cookie');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const key = process.env.COUNTER_ACCESS_KEY;
    if (!key || key.length < 24) throw new Error('Access key unavailable');
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      throw new CounterError(405, 'Method not allowed.');
    }
    let body;
    if (req.method === 'POST') {
      checkOrigin(req);
      body = parseBody(req);
      if (body.action === 'unlock') {
        if (typeof body.key !== 'string' || body.key.length > 1024 || !safeEqual(body.key, key)) {
          throw new CounterError(401, 'Incorrect access key.');
        }
        res.setHeader('Set-Cookie', issueCookie(key));
        return res.status(200).json({ ok: true });
      }
    }
    if (!authenticated(req.headers.cookie, key)) throw new CounterError(401, 'Unlock the counter to continue.');
    const state = req.method === 'GET' ? await store.getState() : await store.mutate(parseCommand(body));
    return res.status(200).json(state);
  } catch (error) {
    if (error instanceof CounterError) return res.status(error.status).json({ error: error.message });
    return res.status(503).json({ error: 'Counter temporarily unavailable.' });
  }
}

module.exports = handler;
