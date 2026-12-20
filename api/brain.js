// /api/brain?p=/api/search&q=...   ->  the Second Brain running on this PC (127.0.0.1:3311).
// The brain's key is read here on the server from its data folder and never reaches the page.
// Only a whitelist of brain endpoints is reachable. Brain content is only relayed to this page;
// it is never sent to this dashboard's AI (which may use cloud models).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { send, requireAuth, readBody } from './_lib.js';

const BRAIN_URL = process.env.BRAIN_URL || 'http://127.0.0.1:3311';
const TOKEN_FILE = process.env.BRAIN_TOKEN_FILE || path.join(os.homedir(), 'Documents', 'Brain', 'data', 'api_token');
const GET_OK = new Set(['/api/status', '/api/search', '/api/entry', '/api/today', '/api/ideas', '/api/agenda',
  '/api/graph', '/api/research/history', '/api/research/item', '/api/tasks', '/api/notes', '/api/note']);
const POST_OK = new Set(['/api/research', '/api/evidence', '/api/task/save', '/api/note/save', '/api/open']);

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;
  const u = new URL(req.url, 'http://x');
  const p = u.searchParams.get('p') || '/api/status';
  const isPost = req.method === 'POST';
  if (!(isPost ? POST_OK : GET_OK).has(p)) return send(res, 400, { error: 'not allowed' });
  let token;
  try { token = fs.readFileSync(TOKEN_FILE, 'utf8').trim(); }
  catch { return send(res, 503, { error: 'Second Brain is not on this computer', available: false }); }
  const qs = new URLSearchParams(u.searchParams); qs.delete('p');
  try {
    const r = await fetch(`${BRAIN_URL}${p}${qs.size ? '?' + qs : ''}`, {
      method: isPost ? 'POST' : 'GET',
      headers: { 'X-Brain-Token': token, ...(isPost ? { 'Content-Type': 'application/json' } : {}) },
      body: isPost ? JSON.stringify(await readBody(req) || {}) : undefined,
      signal: AbortSignal.timeout(p === '/api/research' || p === '/api/evidence' ? 480000 : 20000),   // local 35B model: research can take minutes
    });
    const text = await r.text();
    res.writeHead(r.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(text);
  } catch (e) {
    return send(res, 503, { error: 'Second Brain is not running (it starts at logon)', available: false });
  }
}
