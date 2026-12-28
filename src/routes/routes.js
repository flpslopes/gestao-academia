'use strict';
const { err, authenticate, requireRole } = require('../middleware/auth');
const { pagination, pageResult, required, email } = require('../validation');

const EQUIPE = ['admin', 'recepcao', 'instrutor'];
const GESTAO = ['admin', 'recepcao'];

function csv(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  return [cols.join(';'), ...rows.map((r) => cols.map((c) => esc(r[c])).join(';'))].join('\n');
}

function createRouter(db, repos, svc) {
  const routes = [];
  const add = (method, pattern, roles, handler) => {
    const keys = [];
    const regex = new RegExp('^' + pattern.replace(/:[^/]+/g, (m) => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
    routes.push({ method, regex, keys, roles, handler });
  };
  const list = (repo, query, where = '', params = [], decorate = (x) => x) => {
    const p = pagination(query);
    const { rows, total } = repo.list({ where, params, limit: p.limit, offset: p.offset });
    return pageResult(rows.map(decorate), total, p);
  };
  const getOr404 = (repo, id, label) => {
    const row = repo.get(id); if (!row) throw err.notFound(`${label} não encontrado(a)`); return row;
  };
  const crud = (base, repo, label, writeRoles = GESTAO, readRoles = EQUIPE, onCreate) => {
    add('GET', base, readRoles, ({ query }) => {
      const q = query.q;
      return q ? list(repo, query, 'WHERE nome LIKE ?', [`%${q}%`]) : list(repo, query);
    });
    add('GET', `${base}/:id`, readRoles, ({ params }) => getOr404(repo, params.id, label));
    add('POST', base, writeRoles, ({ body }) => ({ status: 201, body: onCreate ? onCreate(body) : repo.create(body) }));
    add('PUT', `${base}/:id`, writeRoles, ({ params, body }) => {
      getOr404(repo, params.id, label); return repo.update(params.id, body);
    });
    add('DELETE', `${base}/:id`, ['admin'], ({ params }) => {
      if (!repo.remove(params.id)) throw err.notFound(`${label} não encontrado(a)`);
      return { removido: true };
    });
  };

  // Auth (roles=null => público; roles=[] => qualquer autenticado)
  add('POST', '/api/auth/register', null, ({ body, req }) => {
    let actor = null;
    try { actor = authenticate(db, req); } catch { /* cadastro público de aluno */ }
    return { status: 201, body: svc.register(body, actor) };
  });
  add('POST', '/api/auth/login', null, ({ body }) => svc.login(body));
  add('POST', '/api/auth/logout', [], ({ req }) => { svc.logout(req.token); return { ok: true }; });
  add('GET', '/api/auth/me', [], ({ req }) => req.user);

  crud('/api/alunos', repos.alunos, 'Aluno', GESTAO, EQUIPE, (b) => svc.createAluno(b));
  crud('/api/planos', repos.planos, 'Plano', ['admin'], [...EQUIPE, 'aluno']);
  crud('/api/equipamentos', repos.equipamentos, 'Equipamento', GESTAO, EQUIPE);
  crud('/api/funcionarios', repos.funcionarios, 'Funcionário', ['admin'], GESTAO);

  // Financeiro
  add('GET', '/api/cobrancas', GESTAO, ({ query }) => {
    const where = []; const params = [];
    if (query.aluno_id) { where.push('aluno_id=?'); params.push(query.aluno_id); }
    if (query.status === 'vencida') where.push("status='pendente' AND vencimento<date('now')");
    else if (query.status) { where.push('status=?'); params.push(query.status); }
    return list(repos.cobrancas, query, where.length ? `WHERE ${where.join(' AND ')}` : '', params,
      (c) => svc.decorateCobranca(c));
  });
  add('POST', '/api/cobrancas', GESTAO, ({ body }) => ({ status: 201, body: svc.createCobranca(body) }));
  add('POST', '/api/cobrancas/:id/pagar', [...GESTAO, 'aluno'], ({ params, body, req }) => {
    const c = getOr404(repos.cobrancas, params.id, 'Cobrança');
    if (req.user.perfil === 'aluno' && c.aluno_id !== req.user.aluno_id) throw err.forbidden();
    return svc.pagarCobranca(params.id, body);
  });

  // Aulas e inscrições
  add('GET', '/api/aulas', [...EQUIPE, 'aluno'], ({ query }) =>
    list(repos.aulas, query, '', [], (a) => svc.aulaComOcupacao(a)));
  add('POST', '/api/aulas', ['admin', 'instrutor'], ({ body }) => ({ status: 201, body: svc.createAula(body) }));
  add('PUT', '/api/aulas/:id', ['admin', 'instrutor'], ({ params, body }) => {
    getOr404(repos.aulas, params.id, 'Aula'); return repos.aulas.update(params.id, body);
  });
  add('DELETE', '/api/aulas/:id', ['admin'], ({ params }) => {
    if (!repos.aulas.remove(params.id)) throw err.notFound('Aula não encontrada');
    return { removido: true };
  });
  add('POST', '/api/aulas/:id/inscrever', [...GESTAO, 'aluno'], ({ params, body, req }) => {
    const alunoId = req.user.perfil === 'aluno' ? req.user.aluno_id : body.aluno_id;
    if (!alunoId) throw err.bad('aluno_id obrigatório');
    return { status: 201, body: svc.inscrever(Number(params.id), Number(alunoId)) };
  });
  add('DELETE', '/api/aulas/:id/inscricao/:alunoId', GESTAO, ({ params }) =>
    svc.cancelarInscricao(Number(params.id), Number(params.alunoId)));

  // Check-in
  add('GET', '/api/checkins', EQUIPE, ({ query }) => {
    const where = query.data ? 'WHERE data=?' : '';
    return list(repos.checkins, query, where, query.data ? [query.data] : []);
  });
  add('POST', '/api/checkins', [...GESTAO, 'aluno'], ({ body, req }) => {
    const aluno_id = req.user.perfil === 'aluno' ? req.user.aluno_id : body.aluno_id;
    return { status: 201, body: svc.checkin({ ...body, aluno_id }) };
  });

  // Dashboard e relatórios
  add('GET', '/api/dashboard', GESTAO, () => svc.dashboard());
  add('GET', '/api/relatorios/alunos.csv', GESTAO, () => ({
    raw: csv(db.prepare('SELECT id,nome,email,telefone,objetivo,status FROM alunos ORDER BY nome').all()),
    contentType: 'text/csv; charset=utf-8' }));
  add('GET', '/api/relatorios/financeiro.csv', GESTAO, () => ({
    raw: csv(db.prepare(`SELECT c.id,a.nome aluno,c.valor,c.vencimento,c.status,c.metodo,c.pago_em
      FROM cobrancas c JOIN alunos a ON a.id=c.aluno_id ORDER BY c.vencimento`).all()),
    contentType: 'text/csv; charset=utf-8' }));
  add('GET', '/api/relatorios/resumo', GESTAO, () => svc.dashboard());

  return async function handle(req, res, url, body) {
    for (const route of routes) {
      if (route.method !== req.method) continue;
      const match = url.pathname.match(route.regex);
      if (!match) continue;
      const params = Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(match[i + 1])]));
      if (route.roles !== null) {
        authenticate(db, req);
        if (route.roles.length) requireRole(req.user, ...route.roles);
      }
      const result = await route.handler({ req, params, query: Object.fromEntries(url.searchParams), body: body || {} });
      if (result && result.raw !== undefined) {
        res.writeHead(200, { 'Content-Type': result.contentType }); return res.end(result.raw);
      }
      const wrapped = result && typeof result.status === 'number' && 'body' in result;
      const status = wrapped ? result.status : 200;
      const payload = wrapped ? result.body : result;
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(payload));
    }
    throw err.notFound('Rota não encontrada');
  };
}
module.exports = { createRouter };
