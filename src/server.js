'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { openDb } = require('./db');
const { seed } = require('./seed');
const { repositories } = require('./repositories/repositories');
const { services } = require('./services/services');
const { createRouter } = require('./routes/routes');
const { HttpError } = require('./middleware/auth');

const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };

function createServer(dbPath) {
  const db = openDb(dbPath);
  seed(db);
  const repos = repositories(db);
  const svc = services(db, repos);
  const handleApi = createRouter(db, repos, svc);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/api/health')
        return sendJson(res, 200, { status: 'ok', app: 'FitCore', time: new Date().toISOString() });
      if (url.pathname.startsWith('/api/')) {
        const body = await readBody(req);
        return await handleApi(req, res, url, body);
      }
      return serveStatic(url.pathname, res);
    } catch (e) {
      if (e instanceof HttpError)
        return sendJson(res, e.status, { error: { code: e.code, message: e.message } });
      if (/UNIQUE constraint/.test(e.message || ''))
        return sendJson(res, 409, { error: { code: 'CONFLICT', message: 'Registro duplicado' } });
      console.error(e);
      return sendJson(res, 500, { error: { code: 'INTERNAL', message: 'Erro interno' } });
    }
  });
  server.db = db;
  return server;
}
function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) reject(new Error('Payload grande demais')); });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch { resolve({}); }
    });
  });
}
function serveStatic(pathname, res) {
  const file = pathname === '/' ? 'index.html' : pathname.slice(1);
  const full = path.normalize(path.join(PUBLIC, file));
  if (!full.startsWith(PUBLIC) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Não encontrado');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
}
if (require.main === module) {
  const port = process.env.PORT || 3000;
  createServer().listen(port, () =>
    console.log(`FitCore rodando em http://localhost:${port}  (admin demo: admin@fitcore.dev / Admin123)`));
}
module.exports = { createServer };
