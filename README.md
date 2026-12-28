# 💪 FitCore — Sistema de Gestão para Academias

> Alunos, financeiro, aulas, check-in e equipamentos em um único sistema web — **sem nenhuma dependência externa**: só Node.js puro + SQLite nativo.

Projeto pessoal de estudo/portfólio de **Felipe Lopes Ferreira**, estudante de Ciência da Computação. Nasceu para praticar, de ponta a ponta, o que um sistema corporativo pequeno exige: autenticação, controle de acesso por perfil (RBAC), regras de negócio reais, API REST em camadas, front-end consumindo a API e testes automatizados.

## ✨ O que ele faz

| Módulo | Funcionalidades |
|---|---|
| 🔐 Autenticação | Cadastro/login com senha hasheada (scrypt), sessão por token com expiração, logout que invalida a sessão |
| 🛡️ RBAC | Perfis `admin`, `recepcao`, `instrutor` e `aluno`, com autorização por rota |
| 👥 Alunos | CRUD completo, busca por nome, paginação, status (ativo/inativo/trancado) |
| 💳 Financeiro | Planos, cobranças, pagamento simulado via Pix, detecção automática de inadimplência |
| 🗓️ Aulas | Agendamento com detecção de conflito de sala **e** de instrutor, capacidade máxima, inscrições |
| ✅ Check-in | Registro de presença com bloqueio de duplicidade no mesmo dia/aula |
| 🏋️ Equipamentos | Inventário por patrimônio, status e localização |
| 🧑‍🏫 Funcionários | Cadastro de instrutores e equipe (somente admin) |
| 📊 Dashboard | Alunos ativos, receita do mês, inadimplentes, aulas e check-ins do dia, próximas aulas |
| 📄 Relatórios | Exportação CSV de alunos e financeiro + resumo JSON |

## 🚀 Como rodar

Pré-requisito: **Node.js 22+** (usa o SQLite nativo `node:sqlite`). Nenhum `npm install` é necessário.

```bash
git clone https://github.com/flpslopes/gestao-academia.git
cd gestao-academia
npm start
# FitCore rodando em http://localhost:3000
```

Na primeira execução o banco SQLite é criado em `data/fitcore.db` e populado com dados de demonstração (seed).

### Credenciais demo

| Perfil | E-mail | Senha |
|---|---|---|
| Admin | `admin@fitcore.dev` | `Admin123` |
| Recepção | `recepcao@fitcore.dev` | `Recepcao123` |
| Instrutor | `instrutor@fitcore.dev` | `Instrutor123` |
| Aluno | `aluno@fitcore.dev` | `Aluno123` |

### Com Docker (opcional)

```bash
docker compose up --build
```

## 🧪 Testes

```bash
npm test
```

**17 testes automatizados** (`node:test`) sobem o servidor real em memória e cobrem: login válido/inválido, sessão e logout, matriz RBAC, cadastro público restrito a aluno, CRUD + busca + paginação, validação, inadimplência, pagamento Pix e pagamento duplicado, conflitos de aula, capacidade/inscrição duplicada, check-in duplicado, dashboard, relatórios CSV e o front-end servido.

## 🏗️ Arquitetura

```
public/                 Front-end (HTML/CSS/JS puro, sem build)
src/
  server.js             HTTP nativo: serve o front e delega /api/*
  routes/routes.js      Rotas REST + matriz de permissões por perfil
  services/services.js  Regras de negócio (auth, financeiro, aulas, check-in, dashboard)
  repositories/         Camada de acesso a dados (todo o SQL fica aqui)
  middleware/auth.js    scrypt, sessões, RBAC, erros padronizados
  validation.js         Validação de entrada e paginação
  db.js                 SQLite (node:sqlite) + schema
  seed.js               Dados e usuários de demonstração
tests/api.test.js       Testes de integração da API
docs/                   Arquitetura e decisões (ADRs)
```

Detalhes em [`docs/arquitetura.md`](docs/arquitetura.md) e [`docs/decisoes.md`](docs/decisoes.md).

## 🔌 Endpoints principais

```
POST   /api/auth/register | /login | /logout      GET /api/auth/me
GET|POST|PUT|DELETE /api/alunos        (busca ?q=, paginação ?page=&limit=)
GET|POST|PUT|DELETE /api/planos
GET|POST            /api/cobrancas     (?status=vencida, ?aluno_id=)
POST   /api/cobrancas/:id/pagar        (Pix simulado)
GET|POST|PUT|DELETE /api/aulas
POST   /api/aulas/:id/inscrever        DELETE /api/aulas/:id/inscricao/:alunoId
GET|POST            /api/checkins
GET|POST|PUT|DELETE /api/equipamentos
GET|POST|PUT|DELETE /api/funcionarios  (admin)
GET    /api/dashboard
GET    /api/relatorios/alunos.csv | financeiro.csv | resumo
```

Erros seguem o padrão `{ "error": { "code": "CONFLICT", "message": "..." } }` com status HTTP coerente (400/401/403/404/409).

## 🗺️ Roadmap honesto

- [ ] Refresh token e recuperação de senha por e-mail
- [ ] Pagamento Pix real via PSP (hoje é simulado)
- [ ] Notificações de vencimento (e-mail/WhatsApp)
- [ ] App mobile do aluno consumindo a mesma API
- [ ] Migração do front para um framework (React/Vue) mantendo a API

## ⚠️ Limitações

Projeto de estudo: o Pix é simulado, não há envio de e-mail, e o SQLite local atende bem a uma unidade pequena — para produção multiunidade, o próximo passo seria PostgreSQL (a camada de repositórios isola essa troca).

## 📄 Licença

MIT — use, estude e adapte.
