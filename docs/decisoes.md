# Decisões de arquitetura (ADRs curtos)

## ADR-001 — Node.js puro, zero dependências
**Decisão:** usar apenas módulos nativos (`http`, `crypto`, `node:sqlite`,
`node:test`). **Motivo:** o projeto roda e testa sem internet nem
`npm install`, e demonstra domínio dos fundamentos (roteamento, auth,
SQL) que frameworks escondem. **Trade-off:** mais código manual; em
produção, Express/Fastify + ORM acelerariam o desenvolvimento.

## ADR-002 — SQLite nativo em vez de banco externo
**Decisão:** `node:sqlite` com arquivo local e seed automático.
**Motivo:** zero setup para quem clona; transações e constraints reais.
**Trade-off:** escrita concorrente limitada — adequado a uma academia
pequena; a camada de repositórios isola uma futura migração.

## ADR-003 — Sessão por token opaco, não JWT
**Decisão:** token aleatório gravado em `sessoes`, com expiração e logout
que invalida de verdade. **Motivo:** revogação imediata e simplicidade;
JWT exigiria lista de revogação para o mesmo efeito. **Trade-off:** uma
consulta ao banco por requisição autenticada.

## ADR-004 — Inadimplência derivada, não gravada
**Decisão:** `status_efetivo='vencida'` é calculado na leitura.
**Motivo:** nunca fica desatualizado e dispensa job agendado.
**Trade-off:** consultas de inadimplência sempre filtram por data
(indexável se o volume crescer).

## ADR-005 — RBAC declarado na rota
**Decisão:** cada rota lista os perfis autorizados; o roteador aplica.
**Motivo:** a matriz de permissões é auditável em um arquivo só e os
testes cobrem os acessos negados. **Trade-off:** regras finas (ex.: aluno
só nas próprias cobranças) continuam no handler/service.

## ADR-006 — Front-end sem framework nem build
**Decisão:** HTML/CSS/JS puro servido pelo próprio servidor.
**Motivo:** foco do projeto é o back-end e as regras; o front prova o
consumo real da API sem toolchain. **Trade-off:** telas grandes pediriam
componentização — está no roadmap.
