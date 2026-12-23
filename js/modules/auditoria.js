import { esc } from './html.js'
import { API, apiFetch, apiDados } from './api.js'

// O texto de cada log (acao, registro, mudancas) já vem pronto do backend
// (backend/auditoria-texto.js) — o mesmo das exportações PDF/CSV. A cor segue o método.
const COR_POR_METODO = { POST: '#198754', PUT: '#0d6efd', PATCH: '#0d6efd', DELETE: '#dc3545' }

// ===== RENDERIZA A PÁGINA (Cadastros → Auditoria, só admin) ===================
export function inicializarAuditoria() {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'))
  const container = document.getElementById('auditoria')
  container.classList.add('active')

  container.innerHTML = `
    <div class="tab">Auditoria</div>
    <p style="font-size:13px; color:#999;">Registro de quem criou, alterou ou removeu dados no sistema.</p>

    <div class="filtros-grid" style="margin-bottom: 8px;">
      <div>
        <label style="font-size:12px;">Área</label>
        <select id="filtro-auditoria-entidade" class="form-control form-control-sm" onchange="carregarAuditoria(1)">
          <option value="">Todas</option>
        </select>
      </div>
      <div>
        <label style="font-size:12px;">Nº do registro (id)</label>
        <input type="number" id="filtro-auditoria-entidadeId" class="form-control form-control-sm" onchange="carregarAuditoria(1)">
      </div>
      <div>
        <label style="font-size:12px;">Usuário</label>
        <select id="filtro-auditoria-usuario" class="form-control form-control-sm" onchange="carregarAuditoria(1)">
          <option value="">Todos</option>
        </select>
      </div>
      <div>
        <label style="font-size:12px;">De</label>
        <input type="date" id="filtro-auditoria-de" class="form-control form-control-sm" onchange="carregarAuditoria(1)">
      </div>
      <div>
        <label style="font-size:12px;">Até</label>
        <input type="date" id="filtro-auditoria-ate" class="form-control form-control-sm" onchange="carregarAuditoria(1)">
      </div>
      <div style="grid-column: span 2; display:flex; gap:8px; align-items:flex-end;">
        <button class="btn btn-sm btn-outline-primary" style="flex:1; white-space:nowrap;" onclick="exportarAuditoria('pdf')">Exportar PDF</button>
        <button class="btn btn-sm btn-outline-primary" style="flex:1; white-space:nowrap;" onclick="exportarAuditoria('csv')">Exportar CSV</button>
      </div>
    </div>

    <div class="table-scroll">
      <table class="table-certificados">
        <thead>
          <tr>
            <th>Data / hora</th>
            <th>Usuário</th>
            <th>Ação</th>
            <th>Registro</th>
            <th>Mudanças</th>
          </tr>
        </thead>
        <tbody id="tabela-auditoria">
          <tr><td colspan="5" style="text-align:center; color:#999; padding:30px;">Carregando...</td></tr>
        </tbody>
      </table>
    </div>
    <div id="contador-auditoria" style="margin-top:12px;"></div>
  `

  carregarUsuariosFiltro()
  carregarAuditoria(1)
}

async function carregarUsuariosFiltro() {
  try {
    const usuarios = await apiDados(`${API}/auth/simples`)
    const select = document.getElementById('filtro-auditoria-usuario')
    if (!select) return
    select.innerHTML = '<option value="">Todos</option>' +
      usuarios.map(u => `<option value="${u.id}">${esc(u.nome)}</option>`).join('')
  } catch {
    // filtro de usuário é opcional — a lista carrega sem ele
  }
}

function filtrosAuditoria() {
  const valor = id => document.getElementById(id)?.value || ''
  return {
    entidade: valor('filtro-auditoria-entidade'),
    entidadeId: valor('filtro-auditoria-entidadeId'),
    usuarioId: valor('filtro-auditoria-usuario'),
    de: valor('filtro-auditoria-de'),
    ate: valor('filtro-auditoria-ate'),
  }
}

// Abre em nova aba (PDF) ou baixa (CSV) — sem header Authorization, o token vai
// na query. Exporta tudo que os filtros acham, não só a página na tela.
window.exportarAuditoria = function (formato) {
  const params = new URLSearchParams({ formato, token: localStorage.getItem('ns_token') || '' })
  for (const [chave, v] of Object.entries(filtrosAuditoria())) if (v) params.append(chave, v)
  window.open(`${API}/auditoria/exportar?${params}`, '_blank')
}

// Até 4 linhas aparecem direto; o resto fica no "ver mais"
const LINHAS_VISIVEIS = 4

function htmlMudancas({ titulo, linhas }) {
  if (linhas.length === 0) return '<span style="color:#999;">—</span>'
  const item = l => `<li>${esc(l)}</li>`
  const lista = `<ul style="list-style:none; padding:0; margin:2px 0 0;">${linhas.slice(0, LINHAS_VISIVEIS).map(item).join('')}</ul>`
  const resto = linhas.length > LINHAS_VISIVEIS
    ? `<details><summary style="cursor:pointer; color:var(--acento);">ver mais ${linhas.length - LINHAS_VISIVEIS}</summary><ul style="list-style:none; padding:0; margin:0;">${linhas.slice(LINHAS_VISIVEIS).map(item).join('')}</ul></details>`
    : ''
  return `<small style="color:#999;">${esc(titulo)}</small>${lista}${resto}`
}

window.carregarAuditoria = async function (pagina = 1) {
  const params = new URLSearchParams({ pagina })
  const filtros = filtrosAuditoria()
  for (const [chave, v] of Object.entries(filtros)) if (v) params.append(chave, v)

  const tabela = document.getElementById('tabela-auditoria')

  try {
    const res = await apiFetch(`${API}/auditoria?${params}`)
    if (!res.ok) throw new Error()
    const dados = await res.json()

    // Opções de "Área" vêm do que já existe no log; preserva a escolha atual
    const selectEntidade = document.getElementById('filtro-auditoria-entidade')
    selectEntidade.innerHTML = '<option value="">Todas</option>' +
      dados.entidades.map(e => `<option value="${esc(e)}" ${e === filtros.entidade ? 'selected' : ''}>${esc(e)}</option>`).join('')

    if (dados.registros.length === 0) {
      tabela.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#999; padding:30px;">Nenhum registro encontrado</td></tr>`
    } else {
      tabela.innerHTML = dados.registros.map(r => `
          <tr>
            <td style="white-space:nowrap;">${new Date(r.criadoEm).toLocaleString('pt-BR')}</td>
            <td>${esc(r.usuarioNome) || '<span style="color:#999;">—</span>'}</td>
            <td><span style="color:${COR_POR_METODO[r.metodo] || '#333'}; font-weight:600;">${esc(r.acao)}</span></td>
            <td>${esc(r.registro)}</td>
            <td style="max-width:420px; word-break:break-word;">${htmlMudancas(r.mudancas)}</td>
          </tr>
        `).join('')
    }

    document.getElementById('contador-auditoria').innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span>${dados.total} registro(s)</span>
        <div style="display:flex; gap:8px; align-items:center;">
          <button class="btn btn-sm btn-secondary" onclick="carregarAuditoria(${pagina - 1})" ${pagina <= 1 ? 'disabled' : ''}>← Anterior</button>
          <span>Página ${pagina} de ${dados.totalPaginas || 1}</span>
          <button class="btn btn-sm btn-secondary" onclick="carregarAuditoria(${pagina + 1})" ${pagina >= (dados.totalPaginas || 1) ? 'disabled' : ''}>Próxima →</button>
        </div>
      </div>
    `
  } catch {
    tabela.innerHTML = `<tr><td colspan="5" style="text-align:center; color:red; padding:30px;">Erro ao carregar a auditoria</td></tr>`
  }
}
