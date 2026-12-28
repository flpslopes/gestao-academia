'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');

let server, base, tokens = {};
test.before(async () => {
  server = createServer(':memory:');
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const [perfil, email, senha] of [
    ['admin', 'admin@fitcore.dev', 'Admin123'], ['recepcao', 'recepcao@fitcore.dev', 'Recepcao123'],
    ['instrutor', 'instrutor@fitcore.dev', 'Instrutor123'], ['aluno', 'aluno@fitcore.dev', 'Aluno123']]) {
    const r = await call('POST', '/api/auth/login', { email, senha });
    tokens[perfil] = r.body.token;
  }
});
test.after(() => server.close());

async function call(method, path, body, perfil) {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json',
    ...(perfil ? { Authorization: `Bearer ${tokens[perfil]}` } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let parsed; try { parsed = JSON.parse(text); } catch { parsed = text; }
  return { status: res.status, body: parsed };
}

test('health público', async () => {
  const r = await call('GET', '/api/health');
  assert.equal(r.status, 200); assert.equal(r.body.status, 'ok');
});
test('login inválido retorna 401 padronizado', async () => {
  const r = await call('POST', '/api/auth/login', { email: 'admin@fitcore.dev', senha: 'errada' });
  assert.equal(r.status, 401); assert.equal(r.body.error.code, 'UNAUTHORIZED');
});
test('sem token retorna 401', async () => {
  assert.equal((await call('GET', '/api/alunos')).status, 401);
});
test('RBAC: aluno não lista alunos nem vê dashboard', async () => {
  assert.equal((await call('GET', '/api/alunos', null, 'aluno')).status, 403);
  assert.equal((await call('GET', '/api/dashboard', null, 'aluno')).status, 403);
});
test('RBAC: instrutor lê alunos mas não cadastra', async () => {
  assert.equal((await call('GET', '/api/alunos', null, 'instrutor')).status, 200);
  assert.equal((await call('POST', '/api/alunos',
    { nome: 'X', email: 'x@x.com' }, 'instrutor')).status, 403);
});
test('cadastro público só cria aluno; equipe exige admin', async () => {
  const ok = await call('POST', '/api/auth/register',
    { nome: 'Novo', email: 'novo@exemplo.com', senha: '123456' });
  assert.equal(ok.status, 201); assert.equal(ok.body.perfil, 'aluno');
  const negado = await call('POST', '/api/auth/register',
    { nome: 'Hacker', email: 'h@exemplo.com', senha: '123456', perfil: 'admin' });
  assert.equal(negado.status, 403);
});
test('CRUD de aluno com busca e paginação', async () => {
  const criado = await call('POST', '/api/alunos',
    { nome: 'Beatriz Teste', email: 'bia@exemplo.com', objetivo: 'Força' }, 'recepcao');
  assert.equal(criado.status, 201);
  const busca = await call('GET', '/api/alunos?q=Beatriz&page=1&limit=10', null, 'admin');
  assert.equal(busca.body.data.length, 1);
  assert.equal(busca.body.pagination.total, 1);
  const upd = await call('PUT', `/api/alunos/${criado.body.id}`, { status: 'trancado' }, 'admin');
  assert.equal(upd.body.status, 'trancado');
  const dup = await call('POST', '/api/alunos',
    { nome: 'Outra', email: 'bia@exemplo.com' }, 'admin');
  assert.equal(dup.status, 409);
});
test('validação: aluno sem e-mail válido retorna 400', async () => {
  const r = await call('POST', '/api/alunos', { nome: 'Sem Email', email: 'invalido' }, 'admin');
  assert.equal(r.status, 400); assert.equal(r.body.error.code, 'VALIDATION_ERROR');
});
test('financeiro: cobrança de plano, inadimplência e pagamento Pix', async () => {
  const planos = await call('GET', '/api/planos', null, 'admin');
  const aluno = await call('POST', '/api/alunos',
    { nome: 'Carlos Fin', email: 'carlos@exemplo.com' }, 'admin');
  const vencida = await call('POST', '/api/cobrancas',
    { aluno_id: aluno.body.id, plano_id: planos.body.data[0].id, vencimento: '2020-01-10' }, 'recepcao');
  assert.equal(vencida.status, 201);
  assert.equal(vencida.body.valor, planos.body.data[0].valor);
  assert.equal(vencida.body.status_efetivo, 'vencida');
  assert.equal(vencida.body.inadimplente, true);
  const lista = await call('GET', '/api/cobrancas?status=vencida', null, 'admin');
  assert.ok(lista.body.data.some((c) => c.id === vencida.body.id));
  const pago = await call('POST', `/api/cobrancas/${vencida.body.id}/pagar`, { metodo: 'pix' }, 'admin');
  assert.equal(pago.body.status, 'paga'); assert.match(pago.body.pix_codigo, /^PIX-DEMO-/);
  const deNovo = await call('POST', `/api/cobrancas/${vencida.body.id}/pagar`, {}, 'admin');
  assert.equal(deNovo.status, 409);
});
test('aulas: conflito de sala e de instrutor retornam 409', async () => {
  const baseAula = { titulo: 'Spinning', sala: 'Sala 9', instrutor_id: 1,
    inicio: '2030-01-01T10:00:00.000Z', fim: '2030-01-01T11:00:00.000Z', capacidade: 2 };
  assert.equal((await call('POST', '/api/aulas', baseAula, 'instrutor')).status, 201);
  const conflitoSala = await call('POST', '/api/aulas',
    { ...baseAula, titulo: 'Outra', instrutor_id: null }, 'admin');
  assert.equal(conflitoSala.status, 409);
  const conflitoInstrutor = await call('POST', '/api/aulas',
    { ...baseAula, titulo: 'Outra', sala: 'Sala 10' }, 'admin');
  assert.equal(conflitoInstrutor.status, 409);
});
test('aulas: capacidade máxima e inscrição duplicada', async () => {
  const aula = await call('POST', '/api/aulas', { titulo: 'Yoga', sala: 'Sala Yoga',
    inicio: '2030-02-01T08:00:00.000Z', fim: '2030-02-01T09:00:00.000Z', capacidade: 1 }, 'admin');
  const alunos = await call('GET', '/api/alunos?limit=5', null, 'admin');
  const [a1, a2] = alunos.body.data;
  assert.equal((await call('POST', `/api/aulas/${aula.body.id}/inscrever`,
    { aluno_id: a1.id }, 'recepcao')).status, 201);
  assert.equal((await call('POST', `/api/aulas/${aula.body.id}/inscrever`,
    { aluno_id: a1.id }, 'recepcao')).status, 409); // duplicada ou lotada
  assert.equal((await call('POST', `/api/aulas/${aula.body.id}/inscrever`,
    { aluno_id: a2.id }, 'recepcao')).status, 409); // lotada
});
test('check-in duplicado no mesmo dia retorna 409', async () => {
  const alunos = await call('GET', '/api/alunos?limit=1', null, 'admin');
  const alunoId = alunos.body.data[0].id;
  const body = { aluno_id: alunoId, data: '2030-03-01' };
  assert.equal((await call('POST', '/api/checkins', body, 'recepcao')).status, 201);
  assert.equal((await call('POST', '/api/checkins', body, 'recepcao')).status, 409);
});
test('equipamentos e funcionários com RBAC', async () => {
  const eq = await call('POST', '/api/equipamentos',
    { nome: 'Remo Indoor', patrimonio: 'EQ-999', tipo: 'cardio' }, 'recepcao');
  assert.equal(eq.status, 201);
  assert.equal((await call('GET', '/api/funcionarios', null, 'instrutor')).status, 403);
  const func = await call('POST', '/api/funcionarios',
    { nome: 'Novo Instrutor', cargo: 'instrutor', email: 'ni@fitcore.dev' }, 'admin');
  assert.equal(func.status, 201);
});
test('dashboard traz métricas coerentes', async () => {
  const r = await call('GET', '/api/dashboard', null, 'admin');
  assert.equal(r.status, 200);
  assert.ok(r.body.alunos_ativos >= 1);
  assert.ok('receita_mes' in r.body && 'inadimplentes' in r.body);
  assert.ok(Array.isArray(r.body.proximas_aulas));
});
test('relatórios CSV exportam', async () => {
  const alunos = await call('GET', '/api/relatorios/alunos.csv', null, 'admin');
  assert.equal(alunos.status, 200); assert.match(alunos.body, /nome/);
  const fin = await call('GET', '/api/relatorios/financeiro.csv', null, 'admin');
  assert.match(fin.body, /vencimento/);
});
test('logout invalida a sessão', async () => {
  const login = await call('POST', '/api/auth/login',
    { email: 'recepcao@fitcore.dev', senha: 'Recepcao123' });
  const t = login.body.token;
  const res = await fetch(`${base}/api/auth/logout`, { method: 'POST',
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 200);
  const depois = await fetch(`${base}/api/auth/me`, { headers: { Authorization: `Bearer ${t}` } });
  assert.equal(depois.status, 401);
});
test('front-end é servido na raiz', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /FitCore/);
});
