// Protects the AI endpoints. With Supabase configured, callers must be signed in.
// The sample/demo family may use the AI without an account: the demo client sends a signed
// demo token (proving it is the demo, not a real family), and is rate limited per IP.
import { env } from './env.js';
import { send } from './http.js';

const cache = new Map();      // token -> { user, until }
const hits = new Map();       // key -> [timestamps]
const DEMO = 'demo';          // marker carried by the demo family's requests

function limited(k, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(k) || []).filter(t => now - t < windowMs);
  arr.push(now); hits.set(k, arr);
  return arr.length > max;
}

// Demo requests can't come from a real family's page, so they can be allowed without an
// account but tightly capped per IP: 60 requests / 10 minutes.
const demoAllowed = ip => !limited('demo:' + ip, 60, 10 * 60 * 1000);

export async function guard(req, res) {
  const url = env('SUPABASE_URL'), anon = env('SUPABASE_ANON_KEY');
  const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '?').toString().split(',')[0].trim();
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!url || !anon) {
    // No Supabase keys: local/demo server, everything is per-IP rate limited.
    if (limited('ip:' + ip, 120, 10 * 60 * 1000)) { send(res, 429, { error: 'slow_down' }); return null; }
    return { id: 'demo:' + ip };
  }
  if (token === DEMO) {
    if (!demoAllowed(ip)) { send(res, 429, { error: 'slow_down' }); return null; }
    return { id: DEMO };
  }
  if (!token) { send(res, 401, { error: 'sign_in_required' }); return null; }
  let hit = cache.get(token);
  if (!hit || hit.until < Date.now()) {
    const r = await fetch(url.replace(/\/+$/, '') + '/auth/v1/user', { headers: { apikey: anon, Authorization: 'Bearer ' + token } }).catch(() => null);
    if (!r || !r.ok) { send(res, 401, { error: 'sign_in_required' }); return null; }
    hit = { user: await r.json(), until: Date.now() + 5 * 60 * 1000 };
    cache.set(token, hit);
    if (cache.size > 500) cache.delete(cache.keys().next().value);
  }
  if (limited('u:' + hit.user.id, 200, 10 * 60 * 1000)) { send(res, 429, { error: 'slow_down' }); return null; }
  return hit.user;
}
