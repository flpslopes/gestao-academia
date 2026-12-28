'use strict';
const { hashPassword } = require('./middleware/auth');

function seed(db) {
  if (db.prepare('SELECT COUNT(*) c FROM usuarios').get().c > 0) return false;
  const aluno = db.prepare(`INSERT INTO alunos(nome,email,telefone,objetivo,status)
    VALUES('Aluno Demo','aluno@fitcore.dev','21999990000','Hipertrofia','ativo')`).run();
  const alunoId = Number(aluno.lastInsertRowid);
  const users = [
    ['Admin Demo', 'admin@fitcore.dev', 'Admin123', 'admin', null],
    ['Recepção Demo', 'recepcao@fitcore.dev', 'Recepcao123', 'recepcao', null],
    ['Instrutor Demo', 'instrutor@fitcore.dev', 'Instrutor123', 'instrutor', null],
    ['Aluno Demo', 'aluno@fitcore.dev', 'Aluno123', 'aluno', alunoId],
  ];
  for (const [nome, email, senha, perfil, aid] of users)
    db.prepare('INSERT INTO usuarios(nome,email,senha_hash,perfil,aluno_id) VALUES(?,?,?,?,?)')
      .run(nome, email, hashPassword(senha), perfil, aid);

  const nomes = ['Maria Silva', 'João Santos', 'Ana Costa', 'Pedro Lima', 'Carla Mendes'];
  const alunoIds = [alunoId];
  nomes.forEach((nome, i) => {
    const r = db.prepare('INSERT INTO alunos(nome,email,telefone,objetivo) VALUES(?,?,?,?)')
      .run(nome, `aluno${i + 2}@exemplo.com`, `2198888000${i}`, ['Emagrecimento', 'Força', 'Condicionamento'][i % 3]);
    alunoIds.push(Number(r.lastInsertRowid));
  });
  const planos = [['Mensal', 129.9, 30], ['Trimestral', 329.9, 90], ['Anual', 999.9, 365]];
  const planoIds = planos.map(([nome, valor, dias]) =>
    Number(db.prepare('INSERT INTO planos(nome,valor,duracao_dias) VALUES(?,?,?)').run(nome, valor, dias).lastInsertRowid));
  const instrutor = db.prepare(`INSERT INTO funcionarios(nome,cargo,email,especialidade)
    VALUES('Rafael Instrutor','instrutor','rafael@fitcore.dev','Musculação e funcional')`).run();
  db.prepare(`INSERT INTO funcionarios(nome,cargo,email) VALUES('Juliana Recepção','recepcao','juliana@fitcore.dev')`).run();

  const hoje = new Date(); const iso = (d) => d.toISOString().slice(0, 10);
  const venc = new Date(hoje); venc.setDate(venc.getDate() - 10);
  const futuro = new Date(hoje); futuro.setDate(futuro.getDate() + 15);
  db.prepare(`INSERT INTO cobrancas(aluno_id,plano_id,valor,vencimento,status,metodo,pago_em)
    VALUES(?,?,?,?, 'paga','pix',?)`).run(alunoId, planoIds[0], 129.9, iso(hoje), new Date().toISOString());
  db.prepare(`INSERT INTO cobrancas(aluno_id,plano_id,valor,vencimento) VALUES(?,?,?,?)`)
    .run(alunoIds[1], planoIds[0], 129.9, iso(venc)); // vencida -> inadimplência demo
  db.prepare(`INSERT INTO cobrancas(aluno_id,plano_id,valor,vencimento) VALUES(?,?,?,?)`)
    .run(alunoIds[2], planoIds[1], 329.9, iso(futuro));

  const aulaInicio = new Date(hoje); aulaInicio.setHours(aulaInicio.getHours() + 2);
  const aulaFim = new Date(aulaInicio); aulaFim.setHours(aulaFim.getHours() + 1);
  const aula = db.prepare(`INSERT INTO aulas(titulo,instrutor_id,sala,inicio,fim,capacidade)
    VALUES('Funcional HIIT',?,'Sala 1',?,?,20)`)
    .run(Number(instrutor.lastInsertRowid), aulaInicio.toISOString(), aulaFim.toISOString());
  db.prepare('INSERT INTO inscricoes(aula_id,aluno_id) VALUES(?,?)').run(Number(aula.lastInsertRowid), alunoId);
  db.prepare('INSERT INTO checkins(aluno_id,data) VALUES(?,?)').run(alunoId, iso(hoje));

  const equips = [['Esteira Pro 3000', 'EQ-001', 'cardio', 'disponivel', 'Área cardio'],
    ['Supino Reto', 'EQ-002', 'musculação', 'disponivel', 'Área livre'],
    ['Bike Ergométrica', 'EQ-003', 'cardio', 'em_manutencao', 'Área cardio']];
  for (const e of equips)
    db.prepare('INSERT INTO equipamentos(nome,patrimonio,tipo,status,local) VALUES(?,?,?,?,?)').run(...e);
  return true;
}
if (require.main === module) {
  const { openDb } = require('./db');
  const db = openDb();
  console.log(seed(db) ? 'Seed aplicado.' : 'Banco já tinha dados; seed ignorado.');
}
module.exports = { seed };
