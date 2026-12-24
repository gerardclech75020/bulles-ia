// Serveur local : node tools/serve.mjs, puis http://localhost:8080
// Il active le contrôle en direct des sites derrière le bouton « Analyser ».
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyse } from './analyse.mjs';

const root = normalize(fileURLToPath(new URL('../', import.meta.url)));
const port = +(process.env.PORT || 8080);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let job = { running: false, done: 0, total: 0, error: null };

createServer(async (req, res) => {
  const send = (code, type, body) => res.writeHead(code, { 'content-type': type, 'cache-control': 'no-cache' }).end(body);
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/api/analyse') {
    if (req.method === 'POST') {
      if (!req.headers['x-bulles']) return send(403, types['.json'], '{}');
      if (!job.running) {
        job = { running: true, done: 0, total: 0, error: null };
        analyse((done, total) => Object.assign(job, { done, total }))
          .catch(e => { job.error = e.message; })
          .finally(() => { job.running = false; });
      }
    }
    return send(200, types['.json'], JSON.stringify(job));
  }
  const file = normalize(join(root, path === '/' ? 'index.html' : path));
  if (!file.startsWith(root) || file.includes(`${sep}.`)) return send(404, 'text/plain', 'Introuvable');
  try { send(200, types[extname(file)] ?? 'application/octet-stream', await readFile(file)); }
  catch { send(404, 'text/plain; charset=utf-8', 'Introuvable'); }
}).listen(port, '127.0.0.1', () => console.log(`Bulles d'IA : http://localhost:${port}`));
