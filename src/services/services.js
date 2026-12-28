'use strict';
const { err, hashPassword, verifyPassword, createSession } = require('../middleware/auth');
const { required, email, positive } = require('../validation');

const today = () => new Date().toISOString().slice(0, 10);

function services(db, repos) {
  return {
    // ---------- Auth ----------
    register(body, actor) {
      required(body, ['nome', 'email', 'senha']); email(body.email);
      if (String(body.senha).length < 6) throw err.bad('Senha deve ter ao menos 6 caracteres');
      const perfil = body.perfil || 'aluno';
      if (perfil !== 'aluno' && (!actor || actor.perfil !== 'admin'))
        throw err.forbidden('Apenas admin cria usuários de equipe');
      if (db.prepare('SELECT id FROM usuarios WHERE email=?').get(body.email))
        throw err.conflict('E-mail já cadastrado');
      const info = db.prepare('INSERT INTO usuarios(nome,email,senha_hash,perfil,aluno_id) VALUES(?,?,?,?,?)')
        .run(body.nome, body.email, hashPassword(body.senha), perfil, body.aluno_id || null);
      return { id: Number(info.lastInsertRowid), nome: body.nome, email: body.email, perfil };
    },
    login(body) {
      required(body, ['email', 'senha']);
      const u = db.prepare('SELECT * FROM usuarios WHERE email=?').get(body.email);
      if (!u || !verifyPassword(body.senha, u.senha_hash)) throw err.unauthorized('E-mail ou senha inválidos');
      return { token: createSession(db, u.id),
        usuario: { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil, aluno_id: u.aluno_id } };
    },
    logout(token) { db.prepare('DELETE FROM sessoes WHERE token=?').run(token); },

    // ---------- Alunos ----------
    createAluno(body) {
      required(body, ['nome', 'email']); email(body.email);
      if (db.prepare('SELECT id FROM alunos WHERE email=?').get(body.email))
        throw err.conflict('Aluno com este e-mail já existe');
      return repos.alunos.create(body);
    },

    // ---------- Financeiro ----------
    createCobranca(body) {
      required(body, ['aluno_id', 'vencimento']);
      if (!repos.alunos.get(body.aluno_id)) throw err.notFound('Aluno não encontrado');
      let valor = body.valor;
      if (body.plano_id) {
        const plano = repos.planos.get(body.plano_id);
        if (!plano) throw err.notFound('Plano não encontrado');
        if (valor === undefined) valor = plano.valor;
      }
      positive(valor, 'valor');
      return this.decorateCobranca(repos.cobrancas.create({ ...body, valor }));
    },
    decorateCobranca(c) {
      const vencida = c.status === 'pendente' && c.vencimento < today();
      return { ...c, status_efetivo: vencida ? 'vencida' : c.status, inadimplente: vencida };
    },
    pagarCobranca(id, body = {}) {
      const c = repos.cobrancas.get(id);
      if (!c) throw err.notFound('Cobrança não encontrada');
      if (c.status === 'paga') throw err.conflict('Cobrança já paga');
      if (c.status === 'cancelada') throw err.conflict('Cobrança cancelada não pode ser paga');
      // Pagamento simulado (Pix fictício): gera código copia-e-cola de demonstração.
      const codigo = `PIX-DEMO-${id}-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
      return { ...this.decorateCobranca(repos.cobrancas.update(id,
        { status: 'paga', metodo: body.metodo || 'pix', pago_em: new Date().toISOString() })),
        pix_codigo: codigo };
    },

    // ---------- Aulas ----------
    createAula(body) {
      required(body, ['titulo', 'sala', 'inicio', 'fim', 'capacidade']);
      positive(body.capacidade, 'capacidade');
      if (!(body.fim > body.inicio)) throw err.bad('Horário final deve ser depois do inicial');
      const conflito = db.prepare(`SELECT id FROM aulas WHERE sala=? AND inicio<? AND fim>?`)
        .get(body.sala, body.fim, body.inicio);
      if (conflito) throw err.conflict('Conflito de horário nesta sala');
      if (body.instrutor_id) {
        const ci = db.prepare(`SELECT id FROM aulas WHERE instrutor_id=? AND inicio<? AND fim>?`)
          .get(body.instrutor_id, body.fim, body.inicio);
        if (ci) throw err.conflict('Instrutor já tem aula neste horário');
      }
      return repos.aulas.create(body);
    },
    inscrever(aulaId, alunoId) {
      const aula = repos.aulas.get(aulaId);
      if (!aula) throw err.notFound('Aula não encontrada');
      if (!repos.alunos.get(alunoId)) throw err.notFound('Aluno não encontrado');
      const inscritos = db.prepare('SELECT COUNT(*) c FROM inscricoes WHERE aula_id=?').get(aulaId).c;
      if (inscritos >= aula.capacidade) throw err.conflict('Aula lotada');
      try {
        db.prepare('INSERT INTO inscricoes(aula_id,aluno_id) VALUES(?,?)').run(aulaId, alunoId);
      } catch { throw err.conflict('Aluno já inscrito nesta aula'); }
      return { aula_id: aulaId, aluno_id: alunoId, inscritos: inscritos + 1, capacidade: aula.capacidade };
    },
    cancelarInscricao(aulaId, alunoId) {
      const r = db.prepare('DELETE FROM inscricoes WHERE aula_id=? AND aluno_id=?').run(aulaId, alunoId);
      if (!r.changes) throw err.notFound('Inscrição não encontrada');
      return { removido: true };
    },
    aulaComOcupacao(aula) {
      const inscritos = db.prepare('SELECT COUNT(*) c FROM inscricoes WHERE aula_id=?').get(aula.id).c;
      return { ...aula, inscritos, vagas_restantes: aula.capacidade - inscritos };
    },

    // ---------- Check-in ----------
    checkin(body) {
      required(body, ['aluno_id']);
      if (!repos.alunos.get(body.aluno_id)) throw err.notFound('Aluno não encontrado');
      const data = body.data || today();
      const dup = db.prepare('SELECT id FROM checkins WHERE aluno_id=? AND data=? AND aula_id IS ?')
        .get(body.aluno_id, data, body.aula_id || null);
      if (dup) throw err.conflict('Check-in duplicado para este aluno nesta data/aula');
      return repos.checkins.create({ aluno_id: body.aluno_id, aula_id: body.aula_id || null, data });
    },

    // ---------- Dashboard / relatórios ----------
    dashboard() {
      const one = (sql, ...p) => db.prepare(sql).get(...p);
      const receitaMes = one(`SELECT COALESCE(SUM(valor),0) v FROM cobrancas
        WHERE status='paga' AND substr(pago_em,1,7)=substr(date('now'),1,7)`).v;
      const inadimplentes = one(`SELECT COUNT(DISTINCT aluno_id) c, COALESCE(SUM(valor),0) v
        FROM cobrancas WHERE status='pendente' AND vencimento<date('now')`);
      return {
        alunos_ativos: one("SELECT COUNT(*) c FROM alunos WHERE status='ativo'").c,
        alunos_total: one('SELECT COUNT(*) c FROM alunos').c,
        receita_mes: receitaMes,
        cobrancas_pendentes: one("SELECT COUNT(*) c FROM cobrancas WHERE status='pendente'").c,
        inadimplentes: inadimplentes.c, valor_inadimplente: inadimplentes.v,
        aulas_hoje: one("SELECT COUNT(*) c FROM aulas WHERE substr(inicio,1,10)=date('now')").c,
        checkins_hoje: one("SELECT COUNT(*) c FROM checkins WHERE data=date('now')").c,
        equipamentos_manutencao: one("SELECT COUNT(*) c FROM equipamentos WHERE status IN('em_manutencao','quebrado')").c,
        proximas_aulas: db.prepare(`SELECT * FROM aulas WHERE inicio>=datetime('now')
          ORDER BY inicio LIMIT 5`).all().map((a) => this.aulaComOcupacao(a)),
      };
    },
  };
}
module.exports = { services, today };
