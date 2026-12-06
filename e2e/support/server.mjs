// Deterministic web server for E2E tests:
// - GET /<name> -> page titled "Page <name>"
// - /drive-api/<namespace>/... -> an in-memory Google Drive (one per namespace = per test)
import { createServer } from 'node:http';
import { createFakeDrive } from './fake-drive.mjs';

const port = Number(process.env.OW_E2E_PORT ?? 4555);
const drives = new Map();

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type',
};

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => resolve(body));
  });
}

createServer(async (req, res) => {
  const url = req.url ?? '/';
  const drive = url.match(/^\/drive-api\/([a-zA-Z0-9_-]+)(\/.*)$/);
  if (drive) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      res.end();
      return;
    }
    const [, namespace, rest] = drive;
    if (!drives.has(namespace)) drives.set(namespace, createFakeDrive());
    const body = await readBody(req);
    const reply = drives.get(namespace).handle(req.method ?? 'GET', rest, req.headers, body);
    res.writeHead(reply.status, { ...reply.headers, ...cors });
    res.end(reply.body);
    return;
  }
  const name = decodeURIComponent(url.split('?')[0].slice(1)) || 'index';
  const safe = name.replace(/[^a-zA-Z0-9_-]/g, '');
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><title>Page ${safe}</title><h1>${safe}</h1>`);
}).listen(port, '127.0.0.1');
