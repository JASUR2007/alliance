import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const token = process.env.ADMIN_TOKEN;
if (!token || token.length < 24) throw new Error('Set ADMIN_TOKEN to at least 24 characters.');
const authorization = Buffer.from(`Bearer ${token}`);
const dataDir = process.env.DATA_DIR || 'data';
mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(join(dataDir, 'alliance.sqlite'));
db.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Planned', 'Active', 'Completed')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )
`);
const insert = db.prepare('INSERT INTO projects (name, status) VALUES (?, ?) RETURNING *');
const list = db.prepare('SELECT * FROM projects ORDER BY id DESC');
const update = db.prepare('UPDATE projects SET status = ? WHERE id = ? RETURNING *');
const statuses = new Set(['Planned', 'Active', 'Completed']);

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function readBody(request) {
  let length = 0;
  const chunks = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length <= 4096) chunks.push(chunk);
  }
  if (length > 4096) return null;
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    return null;
  }
}

createServer(async (request, response) => {
  try {
    const { method, url } = request;
    if (method === 'GET' && url === '/api/health') return send(response, 200, { status: 'ok' });
    const supplied = Buffer.from(request.headers.authorization || '');
    if (supplied.length !== authorization.length || !timingSafeEqual(supplied, authorization)) {
      return send(response, 401, { error: 'Enter a valid admin access token.' });
    }
    if (url === '/api/projects') {
      if (method === 'GET') return send(response, 200, list.all());
      if (method === 'POST') {
        const body = await readBody(request);
        const name = typeof body?.name === 'string' ? body.name.trim() : '';
        if (!name || name.length > 120 || !statuses.has(body?.status)) {
          return send(response, 400, { error: 'Use a project name of 1–120 characters and a valid status.' });
        }
        return send(response, 201, insert.get(name, body.status));
      }
    }
    const match = /^\/api\/projects\/(\d+)$/.exec(url);
    if (match && method === 'PATCH') {
      const body = await readBody(request);
      const id = Number(match[1]);
      if (!Number.isSafeInteger(id) || !statuses.has(body?.status)) {
        return send(response, 400, { error: 'Use a valid project ID and status.' });
      }
      const project = update.get(body.status, id);
      return project ? send(response, 200, project) : send(response, 404, { error: 'Project not found.' });
    }
    return send(response, 404, { error: 'Route not found.' });
  } catch (error) {
    console.error(error);
    if (!response.headersSent) send(response, 500, { error: 'The request could not be completed.' });
  }
}).listen(process.env.PORT || 3000, '0.0.0.0');
