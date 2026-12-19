// Small gateway between the Climate web app and Tesla's official tesla-http-proxy.
// - The web app only knows a passcode; Tesla credentials stay on this server.
// - Only the five calls the widget needs are allowed through.
// - Refreshes the Tesla access token automatically and persists the rotated refresh token.
'use strict';
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const env = (k, d) => process.env[k] ?? d;
const PORT = +env('PORT', 8080);
const PASSCODE = env('WIDGET_PASSCODE');
const CLIENT_ID = env('TESLA_CLIENT_ID');
const CLIENT_SECRET = env('TESLA_CLIENT_SECRET', '');
const ORIGIN = env('ALLOWED_ORIGIN', 'https://sid-ai-projects.github.io');
const UPSTREAM = new URL(env('UPSTREAM', 'https://127.0.0.1:4443'));
const AUTH_URL = env('TESLA_AUTH_URL', 'https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/token');
const DATA_DIR = env('DATA_DIR', '.');
const TOKEN_FILE = path.join(DATA_DIR, 'refresh_token');

if (!PASSCODE || PASSCODE.length < 12) { console.error('Set WIDGET_PASSCODE (12+ characters).'); process.exit(1); }

const ALLOWED = [
  /^\/api\/1\/vehicles\/[A-Za-z0-9]{1,32}\/wake_up$/,
  /^\/api\/1\/vehicles\/[A-Za-z0-9]{1,32}\/command\/(auto_conditioning_start|auto_conditioning_stop|set_temps|remote_seat_heater_request)$/,
];

let refreshToken = (fs.existsSync(TOKEN_FILE) && fs.readFileSync(TOKEN_FILE, 'utf8').trim()) || env('TESLA_REFRESH_TOKEN');
let access = { token: null, exp: 0 };

function json(res, code, obj, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(obj));
}

function request(url, opts, body, insecure) {
  return new Promise((resolve, reject) => {
    const r = https.request(url, { ...opts, rejectUnauthorized: !insecure }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }));
    });
    r.setTimeout(30000, () => r.destroy(new Error('upstream timeout')));
    r.on('error', reject); r.end(body);
  });
}

async function accessToken() {
  if (access.token && Date.now() < access.exp - 60000) return access.token;
  if (!refreshToken) throw new Error('No Tesla refresh token configured');
  const form = new URLSearchParams({ grant_type: 'refresh_token', client_id: CLIENT_ID, refresh_token: refreshToken });
  if (CLIENT_SECRET) form.set('client_secret', CLIENT_SECRET);
  const r = await request(AUTH_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, form.toString());
  if (r.status !== 200) throw new Error('Tesla token refresh failed (' + r.status + ')');
  const j = JSON.parse(r.body);
  access = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  if (j.refresh_token && j.refresh_token !== refreshToken) {
    refreshToken = j.refresh_token;
    try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(TOKEN_FILE, refreshToken, { mode: 0o600 }); }
    catch (e) { console.error('Could not persist refresh token:', e.message); }
  }
  return access.token;
}

const safeEq = (a, b) => { const x = crypto.createHash('sha256').update(a).digest(), y = crypto.createHash('sha256').update(b).digest(); return crypto.timingSafeEqual(x, y); };

// crude per-IP limit: 30 requests/minute
const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();

http.createServer(async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.url === '/health') return json(res, 200, { ok: true }, cors);

  const ip = req.socket.remoteAddress; hits.set(ip, (hits.get(ip) || 0) + 1);
  if (hits.get(ip) > 30) return json(res, 429, { error: 'Too many requests' }, cors);
  const given = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!safeEq(given, PASSCODE)) return json(res, 401, { error: 'Wrong passcode' }, cors);
  const url = new URL(req.url, 'http://x');
  if (req.method !== 'POST' || !ALLOWED.some(re => re.test(url.pathname))) return json(res, 404, { error: 'Not allowed' }, cors);

  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 4096) return json(res, 413, { error: 'Too large' }, cors); chunks.push(c); }
  try {
    const token = await accessToken();
    const body = Buffer.concat(chunks);
    const up = await request(new URL(url.pathname, UPSTREAM), {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'Content-Length': body.length },
    }, body, UPSTREAM.hostname === '127.0.0.1' || UPSTREAM.hostname === 'localhost'); // local proxy uses a self-signed cert
    res.writeHead(up.status, { 'Content-Type': 'application/json', ...cors }); res.end(up.body);
  } catch (e) { console.error(e.message); json(res, 502, { error: e.message }, cors); }
}).listen(PORT, () => console.log('Climate gateway on :' + PORT));
