'use strict';
const { err } = require('./middleware/auth');
function required(body, fields) {
  for (const f of fields) if (body[f] === undefined || body[f] === null || body[f] === '')
    throw err.bad(`Campo obrigatório: ${f}`);
}
function email(v) { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v || '')) throw err.bad('E-mail inválido'); }
function positive(v, f) { if (!(Number(v) > 0)) throw err.bad(`${f} deve ser maior que zero`); }
function pagination(query) {
  const page = Math.max(1, parseInt(query.page || '1', 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit || '20', 10) || 20));
  return { page, limit, offset: (page - 1) * limit };
}
function pageResult(rows, total, { page, limit }) {
  return { data: rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 } };
}
module.exports = { required, email, positive, pagination, pageResult };
