# Arquitetura — FitCore

## Visão geral

Monólito modular em Node.js puro. Um único processo HTTP serve o front-end
estático (`public/`) e a API REST (`/api/*`), com persistência em SQLite
nativo (`node:sqlite`). Sem dependências de runtime: `npm start` funciona
logo após o clone.

## Camadas

1. **Routes** (`src/routes/`) — traduz HTTP ↔ chamadas de serviço e declara,
   ao lado de cada rota, quais perfis podem acessá-la (matriz RBAC legível
   em um só lugar).
2. **Services** (`src/services/`) — regras de negócio: autenticação,
   inadimplência calculada, conflitos de aula, capacidade, check-in
   duplicado, métricas do dashboard. Não conhecem HTTP.
3. **Repositories** (`src/repositories/`) — todo o SQL. Trocar SQLite por
   PostgreSQL mexeria só aqui (e em `db.js`).
4. **Middleware** (`src/middleware/`) — hash de senha (scrypt), sessões por
   token opaco com expiração, `requireRole`, erros padronizados.
5. **Front-end** (`public/`) — SPA simples sem build; consome a API de
   verdade com o token salvo em `localStorage`.

## Fluxo de uma requisição

`server.js` → roteador casa método+caminho → autentica o Bearer token →
confere o perfil da rota → service aplica a regra → repository persiste →
resposta JSON (ou CSV nos relatórios). Erros de domínio viram
`{error:{code,message}}` com status 400/401/403/404/409.

## Dados

Tabelas: `usuarios`, `sessoes`, `alunos`, `planos`, `cobrancas`,
`funcionarios`, `aulas`, `inscricoes`, `checkins`, `equipamentos`.
Integridade por foreign keys, `UNIQUE` (e-mail, patrimônio, inscrição,
check-in) e `CHECK`s de status/valor. Inadimplência **não** é um status
gravado: é derivada de `status='pendente' AND vencimento < hoje`, evitando
job de atualização e inconsistência.

## Segurança

- Senhas com scrypt + salt aleatório; comparação em tempo constante.
- Token de sessão aleatório de 32 bytes, expira em 8h, logout apaga a sessão.
- Cadastro público só cria perfil `aluno`; equipe só via admin.
- Aluno só paga as próprias cobranças e só se inscreve/faz check-in por si.
