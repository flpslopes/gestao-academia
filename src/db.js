'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS usuarios(
  id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  senha_hash TEXT NOT NULL, perfil TEXT NOT NULL CHECK(perfil IN('admin','recepcao','instrutor','aluno')),
  aluno_id INTEGER REFERENCES alunos(id), criado_em TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessoes(
  token TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  expira_em INTEGER NOT NULL, criado_em TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS alunos(
  id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  telefone TEXT, nascimento TEXT, objetivo TEXT, status TEXT NOT NULL DEFAULT 'ativo'
  CHECK(status IN('ativo','inativo','trancado')), criado_em TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS planos(
  id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, valor REAL NOT NULL CHECK(valor>=0),
  duracao_dias INTEGER NOT NULL DEFAULT 30, descricao TEXT, ativo INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS cobrancas(
  id INTEGER PRIMARY KEY AUTOINCREMENT, aluno_id INTEGER NOT NULL REFERENCES alunos(id),
  plano_id INTEGER REFERENCES planos(id), valor REAL NOT NULL CHECK(valor>=0),
  vencimento TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pendente'
  CHECK(status IN('pendente','paga','cancelada')), metodo TEXT, pago_em TEXT,
  criado_em TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS funcionarios(
  id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, cargo TEXT NOT NULL,
  email TEXT UNIQUE, telefone TEXT, especialidade TEXT, ativo INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS aulas(
  id INTEGER PRIMARY KEY AUTOINCREMENT, titulo TEXT NOT NULL, instrutor_id INTEGER REFERENCES funcionarios(id),
  sala TEXT NOT NULL, inicio TEXT NOT NULL, fim TEXT NOT NULL, capacidade INTEGER NOT NULL CHECK(capacidade>0),
  CHECK(fim>inicio));
CREATE TABLE IF NOT EXISTS inscricoes(
  id INTEGER PRIMARY KEY AUTOINCREMENT, aula_id INTEGER NOT NULL REFERENCES aulas(id),
  aluno_id INTEGER NOT NULL REFERENCES alunos(id), criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(aula_id, aluno_id));
CREATE TABLE IF NOT EXISTS checkins(
  id INTEGER PRIMARY KEY AUTOINCREMENT, aluno_id INTEGER NOT NULL REFERENCES alunos(id),
  aula_id INTEGER REFERENCES aulas(id), data TEXT NOT NULL, criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(aluno_id, data, aula_id));
CREATE TABLE IF NOT EXISTS equipamentos(
  id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, patrimonio TEXT UNIQUE NOT NULL,
  tipo TEXT, status TEXT NOT NULL DEFAULT 'disponivel'
  CHECK(status IN('disponivel','em_manutencao','quebrado','baixado')), local TEXT);
`;

function openDb(dbPath) {
  const file = dbPath || process.env.FITCORE_DB || path.join(__dirname, '..', 'data', 'fitcore.db');
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
  db.exec(SCHEMA);
  return db;
}
module.exports = { openDb };
