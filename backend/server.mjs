import { createServer } from 'node:http';
import { gzip } from 'node:zlib';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createMaya } from './maya.mjs';
import { postgres } from './postgres.mjs';

const dataDir = process.env.DATA_DIR || 'data';
mkdirSync(dataDir, { recursive: true });
const db = process.env.DATABASE_URL ? postgres(process.env.DATABASE_URL) : new DatabaseSync(join(dataDir, 'alliance.sqlite'));
const maya = await createMaya(db);
(await db.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Planned', 'Active', 'Completed')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )
`));
const insert = db.prepare('INSERT INTO projects (name, status) VALUES (?, ?) RETURNING *');
const list = db.prepare('SELECT * FROM projects ORDER BY id DESC');
const update = db.prepare('UPDATE projects SET status = ? WHERE id = ? RETURNING *');
const statuses = new Set(['Planned', 'Active', 'Completed']);

function send(response, status, body) {
  const payload=JSON.stringify(body);
  const headers={ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (Buffer.byteLength(payload)>1024) {
    const vary=response.getHeader('Vary');
    headers.Vary=vary?vary+', Accept-Encoding':'Accept-Encoding';
    if (response.req.headers['accept-encoding']?.split(',').some(value=>/^gzip\s*(?:;\s*q\s*=\s*(?!0(?:\.0*)?$)[\d.]+)?$/i.test(value.trim()))) {
      return gzip(payload,(error,compressed)=>{
        response.writeHead(status,error?headers:{...headers,'Content-Encoding':'gzip'});
        response.end(error?payload:compressed);
      });
    }
  }
  response.writeHead(status,headers);
  response.end(payload);
}

async function readBody(request) {
  const limit = 16384;
  let length = 0;
  const chunks = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length <= limit) chunks.push(chunk);
  }
  if (length > limit) throw Object.assign(new Error('Request is too large.'), { status: 413 });
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    return null;
  }
}

createServer(async (request, response) => {
  try {
    const { method, url } = request;
    if (request.headers.origin && request.headers.origin === process.env.FRONTEND_ORIGIN) {
      response.setHeader('Access-Control-Allow-Origin', process.env.FRONTEND_ORIGIN);
      response.setHeader('Vary', 'Origin');
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
      response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (method === 'OPTIONS' && url.startsWith('/api/')) {
      response.writeHead(204);
      return response.end();
    }
    if (method === 'GET' && url === '/api/health') return send(response, 200, { status: 'ok' });
    if ((method === 'POST' || method === 'PATCH') &&
        request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return send(response, 415, { error: 'Send a JSON request body.' });
    }
    if (url.startsWith('/api/maya/')) {
      const body = method === 'POST' || method === 'PATCH' ? await readBody(request) : undefined;
      return send(response, 200, await maya(method, url.slice('/api/maya'.length), body));
    }
    if (url === '/api/projects') {
      if (method === 'GET') return send(response, 200, (await list.all()));
      if (method === 'POST') {
        const body = await readBody(request);
        const name = typeof body?.name === 'string' ? body.name.trim() : '';
        if (!name || name.length > 120 || !statuses.has(body?.status)) {
          return send(response, 400, { error: 'Use a project name of 1–120 characters and a valid status.' });
        }
        return send(response, 201, (await insert.get(name, body.status)));
      }
    }
    const match = /^\/api\/projects\/(\d+)$/.exec(url);
    if (match && method === 'PATCH') {
      const body = await readBody(request);
      const id = Number(match[1]);
      if (!Number.isSafeInteger(id) || !statuses.has(body?.status)) {
        return send(response, 400, { error: 'Use a valid project ID and status.' });
      }
      const project = (await update.get(body.status, id));
      return project ? send(response, 200, project) : send(response, 404, { error: 'Project not found.' });
    }
    return send(response, 404, { error: 'Route not found.' });
  } catch (error) {
    if (error.status) return send(response, error.status, { error: error.message });
    console.error(error);
    if (!response.headersSent) send(response, 500, { error: 'The request could not be completed.' });
  }
}).listen(process.env.PORT || 3000, '0.0.0.0');
