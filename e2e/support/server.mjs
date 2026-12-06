// Minimal deterministic web server for E2E tests: GET /<name> -> page titled "Page <name>".
import { createServer } from 'node:http';

const port = Number(process.env.OW_E2E_PORT ?? 4555);

createServer((req, res) => {
  const name = decodeURIComponent((req.url ?? '/').split('?')[0].slice(1)) || 'index';
  const safe = name.replace(/[^a-zA-Z0-9_-]/g, '');
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><title>Page ${safe}</title><h1>${safe}</h1>`);
}).listen(port, '127.0.0.1');
