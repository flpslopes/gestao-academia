'use strict';
const crypto = require('node:crypto');

class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const err = {
  bad: (m) => new HttpError(400, 'VALIDATION_ERROR', m),
  unauthorized: (m = 'Não autenticado') => new HttpError(401, 'UNAUTHORIZED', m),
  forbidden: (m = 'Sem permissão para esta ação') => new HttpError(403, 'FORBIDDEN', m),
  notFound: (m = 'Recurso não encontrado') => new HttpError(404, 'NOT_FOUND', m),
  conflict: (m) => new HttpError(409, 'CONFLICT', m),
};

function hashPassword(senha) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(senha, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}
function verifyPassword(senha, stored) {
  const [, salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(senha, salt, 64);
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
}
function createSession(db, usuarioId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessoes(token,usuario_id,expira_em) VALUES(?,?,?)')
    .run(token, usuarioId, Date.now() + 8 * 60 * 60 * 1000);
  return token;
}
function authenticate(db, req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw err.unauthorized('Token ausente');
  const row = db.prepare(`SELECT u.id,u.nome,u.email,u.perfil,u.aluno_id,s.expira_em
    FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token=?`).get(token);
  if (!row || row.expira_em < Date.now()) throw err.unauthorized('Sessão inválida ou expirada');
  req.user = row; req.token = token;
  return row;
}
function requireRole(user, ...roles) {
  if (!roles.includes(user.perfil)) throw err.forbidden();
}
module.exports = { HttpError, err, hashPassword, verifyPassword, createSession, authenticate, requireRole };
