'use strict';
// Camada de repositórios: todo o SQL fica aqui; services não conhecem tabelas.
function makeRepo(db, table, columns) {
  return {
    list({ where = '', params = [], order = 'id DESC', limit, offset }) {
      const rows = db.prepare(`SELECT * FROM ${table} ${where} ORDER BY ${order} LIMIT ? OFFSET ?`)
        .all(...params, limit, offset);
      const total = db.prepare(`SELECT COUNT(*) c FROM ${table} ${where}`).get(...params).c;
      return { rows, total };
    },
    get(id) { return db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id); },
    create(data) {
      const cols = columns.filter((c) => data[c] !== undefined);
      const info = db.prepare(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`)
        .run(...cols.map((c) => data[c]));
      return this.get(Number(info.lastInsertRowid));
    },
    update(id, data) {
      const cols = columns.filter((c) => data[c] !== undefined);
      if (!cols.length) return this.get(id);
      db.prepare(`UPDATE ${table} SET ${cols.map((c) => `${c}=?`).join(',')} WHERE id=?`)
        .run(...cols.map((c) => data[c]), id);
      return this.get(id);
    },
    remove(id) { return db.prepare(`DELETE FROM ${table} WHERE id=?`).run(id).changes > 0; },
  };
}
function repositories(db) {
  return {
    alunos: makeRepo(db, 'alunos', ['nome', 'email', 'telefone', 'nascimento', 'objetivo', 'status']),
    planos: makeRepo(db, 'planos', ['nome', 'valor', 'duracao_dias', 'descricao', 'ativo']),
    cobrancas: makeRepo(db, 'cobrancas', ['aluno_id', 'plano_id', 'valor', 'vencimento', 'status', 'metodo', 'pago_em']),
    funcionarios: makeRepo(db, 'funcionarios', ['nome', 'cargo', 'email', 'telefone', 'especialidade', 'ativo']),
    aulas: makeRepo(db, 'aulas', ['titulo', 'instrutor_id', 'sala', 'inicio', 'fim', 'capacidade']),
    equipamentos: makeRepo(db, 'equipamentos', ['nome', 'patrimonio', 'tipo', 'status', 'local']),
    checkins: makeRepo(db, 'checkins', ['aluno_id', 'aula_id', 'data']),
  };
}
module.exports = { repositories };
