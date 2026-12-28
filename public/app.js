'use strict';
let token = localStorage.getItem('fitcore_token') || '';
let usuario = null;
const $ = (s) => document.querySelector(s);
const feedback = (m) => { $('#feedback').textContent = m; };

async function api(path, options = {}) {
  const res = await fetch(path, { ...options, headers: {
    'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(options.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `Erro ${res.status}`);
  return data;
}
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });
const money = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
function table(el, cols, rows) {
  el.innerHTML = rows.length
    ? `<table><thead><tr>${cols.map((c) => `<th>${c[0]}</th>`).join('')}</tr></thead>
       <tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    : '<p>Nenhum registro.</p>';
}

async function loadDashboard() {
  const d = await api('/api/dashboard');
  const cards = [['Alunos ativos', d.alunos_ativos], ['Receita do mês', money(d.receita_mes)],
    ['Inadimplentes', d.inadimplentes], ['Valor inadimplente', money(d.valor_inadimplente)],
    ['Aulas hoje', d.aulas_hoje], ['Check-ins hoje', d.checkins_hoje],
    ['Equip. em manutenção', d.equipamentos_manutencao]];
  $('#metricas').innerHTML = cards.map(([k, v]) =>
    `<div class="metrica"><span>${k}</span><b>${v}</b></div>`).join('');
  table($('#proximas-aulas'), [['Aula', (a) => a.titulo], ['Sala', (a) => a.sala],
    ['Início', (a) => new Date(a.inicio).toLocaleString('pt-BR')],
    ['Ocupação', (a) => `${a.inscritos}/${a.capacidade}`]], d.proximas_aulas);
}
async function loadAlunos(q = '') {
  const { data } = await api(`/api/alunos?limit=50${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  table($('#lista-alunos'), [['ID', (a) => a.id], ['Nome', (a) => a.nome], ['E-mail', (a) => a.email],
    ['Objetivo', (a) => a.objetivo || '-'], ['Status', (a) => a.status]], data);
}
async function loadFinanceiro() {
  const planos = await api('/api/planos?limit=50');
  table($('#lista-planos'), [['Plano', (p) => `#${p.id} ${p.nome}`], ['Valor', (p) => money(p.valor)],
    ['Duração', (p) => `${p.duracao_dias} dias`]], planos.data);
  const { data } = await api('/api/cobrancas?limit=50');
  table($('#lista-cobrancas'), [['ID', (c) => c.id], ['Aluno', (c) => c.aluno_id],
    ['Valor', (c) => money(c.valor)], ['Vencimento', (c) => c.vencimento],
    ['Status', (c) => `<span class="badge ${c.status_efetivo}">${c.status_efetivo}</span>`],
    ['Ação', (c) => c.status === 'pendente'
      ? `<button onclick="pagar(${c.id})">Pagar via Pix</button>` : '-']], data);
}
window.pagar = async (id) => {
  try { const r = await post(`/api/cobrancas/${id}/pagar`, { metodo: 'pix' });
    feedback(`Cobrança ${id} paga. Código Pix demo: ${r.pix_codigo}`); loadFinanceiro();
  } catch (e) { feedback(e.message); }
};
async function loadAulas() {
  const { data } = await api('/api/aulas?limit=50');
  table($('#lista-aulas'), [['Aula', (a) => a.titulo], ['Sala', (a) => a.sala],
    ['Início', (a) => new Date(a.inicio).toLocaleString('pt-BR')],
    ['Vagas', (a) => `${a.vagas_restantes}/${a.capacidade}`],
    ['Inscrever aluno', (a) => `<input type="number" id="insc-${a.id}" placeholder="ID" style="width:70px">
      <button onclick="inscrever(${a.id})">Inscrever</button>`]], data);
}
window.inscrever = async (aulaId) => {
  try { await post(`/api/aulas/${aulaId}/inscrever`,
      { aluno_id: Number(document.querySelector(`#insc-${aulaId}`).value) });
    feedback('Inscrição realizada.'); loadAulas();
  } catch (e) { feedback(e.message); }
};
async function loadCheckins() {
  const { data } = await api('/api/checkins?limit=50');
  table($('#lista-checkins'), [['ID', (c) => c.id], ['Aluno', (c) => c.aluno_id], ['Data', (c) => c.data]], data);
}
async function loadEquipamentos() {
  const { data } = await api('/api/equipamentos?limit=50');
  table($('#lista-equipamentos'), [['Equipamento', (e) => e.nome], ['Patrimônio', (e) => e.patrimonio],
    ['Tipo', (e) => e.tipo || '-'], ['Status', (e) => e.status], ['Local', (e) => e.local || '-']], data);
}
const loaders = { dashboard: loadDashboard, alunos: () => loadAlunos(), financeiro: loadFinanceiro,
  aulas: loadAulas, checkin: loadCheckins, equipamentos: loadEquipamentos };

document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', async () => {
  document.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== b.dataset.view; });
  try { await loaders[b.dataset.view](); } catch (e) { feedback(e.message); }
}));
function formHandler(id, fn) {
  $(id).addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const body = Object.fromEntries(new FormData(ev.target));
    Object.keys(body).forEach((k) => { if (body[k] === '') delete body[k];
      else if (!Number.isNaN(Number(body[k])) && /_id$|valor|capacidade/.test(k)) body[k] = Number(body[k]); });
    try { await fn(body); ev.target.reset(); } catch (e) { feedback(e.message); }
  });
}
formHandler('#form-aluno', async (b) => { await post('/api/alunos', b); feedback('Aluno cadastrado.'); loadAlunos(); });
formHandler('#form-cobranca', async (b) => { await post('/api/cobrancas', b); feedback('Cobrança gerada.'); loadFinanceiro(); });
formHandler('#form-aula', async (b) => {
  b.inicio = new Date(b.inicio).toISOString(); b.fim = new Date(b.fim).toISOString();
  await post('/api/aulas', b); feedback('Aula agendada.'); loadAulas(); });
formHandler('#form-checkin', async (b) => { await post('/api/checkins', b); feedback('Check-in registrado.'); loadCheckins(); });
formHandler('#form-equipamento', async (b) => { await post('/api/equipamentos', b); feedback('Equipamento cadastrado.'); loadEquipamentos(); });
$('#busca-aluno').addEventListener('input', (e) => loadAlunos(e.target.value).catch((err) => feedback(err.message)));

async function downloadCsv(path, nome) {
  const res = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
  const blob = await res.blob(); const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nome; a.click();
}
$('#csv-alunos').addEventListener('click', (e) => { e.preventDefault(); downloadCsv('/api/relatorios/alunos.csv', 'alunos.csv'); });
$('#csv-financeiro').addEventListener('click', (e) => { e.preventDefault(); downloadCsv('/api/relatorios/financeiro.csv', 'financeiro.csv'); });

$('#login-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const body = Object.fromEntries(new FormData(ev.target));
  try {
    const r = await fetch('/api/auth/login', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json());
    if (!r.token) throw new Error(r.error?.message || 'Falha no login');
    token = r.token; usuario = r.usuario; localStorage.setItem('fitcore_token', token);
    showApp();
  } catch (e) { $('#login-erro').textContent = e.message; }
});
$('#logout').addEventListener('click', async () => {
  await post('/api/auth/logout', {}).catch(() => {});
  token = ''; localStorage.removeItem('fitcore_token'); location.reload();
});
async function showApp() {
  $('#login-view').hidden = true; $('#app-view').hidden = false;
  $('#usuario-info').textContent = `${usuario.nome} (${usuario.perfil})`;
  try { await loadDashboard(); } catch (e) { feedback(`Dashboard indisponível para o perfil ${usuario.perfil}.`); }
}
if (token) api('/api/auth/me').then((u) => { usuario = u; showApp(); }).catch(() => { token = ''; });
