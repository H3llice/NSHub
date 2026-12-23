import { esc } from './html.js'
import { API, apiFetch, apiJson, apiDados } from './api.js'

const usuarioAtual = JSON.parse(localStorage.getItem('ns_usuario') || 'null')
const perfil = usuarioAtual?.perfil || 'usuario'
const podeGerenciar = perfil === 'admin' || perfil === 'gerente'

// ─── Labels de status ─────────────────────────────────────────────────────────
const STATUS_LABEL = {
  disponivel: { texto: 'Disponível', cor: '#198754' },
  locado: { texto: 'Locado', cor: '#0d6efd' },
  vendido: { texto: 'Vendido', cor: '#6c757d' },
  // Segue a condição (backend/balsa-status.js): condenada no estoque não é "disponível"
  condenada: { texto: 'Condenada', cor: '#dc3545' },
}

function badgeStatus(status) {
  const s = STATUS_LABEL[status] || { texto: status, cor: '#6c757d' }
  return `<span style="background:${s.cor}; color:white; padding:2px 8px; border-radius:12px; font-size:12px;">${esc(s.texto)}</span>`
}

// ─── Condição física (separada do status — ver Balsa.condicao no schema) ────────
// Condenada não pode ser locada nem vendida (o backend recusa); a inspecionar
// pode, mas a tela avisa. Mesma lista em routes/estoque.js (CONDICOES_VALIDAS).
const CONDICAO_LABEL = {
  a_inspecionar: { texto: 'A inspecionar', cor: '#fd7e14' },
  inspecionada: { texto: 'Inspecionada', cor: '#198754' },
  condenada: { texto: 'Condenada', cor: '#dc3545' },
}

function badgeCondicao(condicao) {
  const c = CONDICAO_LABEL[condicao] || { texto: condicao || '-', cor: '#6c757d' }
  return `<span style="border:1px solid ${c.cor}; color:${c.cor}; padding:1px 8px; border-radius:12px; font-size:12px; white-space:nowrap;">${esc(c.texto)}</span>`
}

function opcoesCondicao(selecionada) {
  return Object.entries(CONDICAO_LABEL)
    .map(([valor, { texto }]) => `<option value="${valor}" ${valor === selecionada ? 'selected' : ''}>${texto}</option>`)
    .join('')
}

// ─── Patrimônio automático (SIGLA-NNN) ────────────────────────────────────────
// Escolhe-se só a sigla; o número sai no backend (routes/estoque.js, mesma lista).
const SIGLAS_PATRIMONIO = [
  { sigla: 'NSB', nome: 'Balsa de locação Natal Safety' },
  { sigla: 'NS', nome: 'Balsa nova para venda' },
  { sigla: 'SB', nome: 'Superbraço' },
  { sigla: 'SSB', nome: 'Balsa Salvador Safety' },
]
const SIGLA_PADRAO = { locacao: 'NSB', venda: 'NS' }

// Sigla de um patrimônio já no formato novo (NSB-001 → 'NSB'), senão null
function siglaDoPatrimonio(patrimonio) {
  const m = /^([A-Z]+)-(\d+)$/.exec(String(patrimonio || '').trim().toUpperCase())
  return m && SIGLAS_PATRIMONIO.some(s => s.sigla === m[1]) ? m[1] : null
}

// <select> da sigla. Na edição de balsa com patrimônio antigo (fora do formato)
// a 1ª opção é "manter o atual" (value vazio = backend não mexe no patrimônio).
function selectSiglaPatrimonio({ selecionada, patrimonioAntigo }) {
  return `
    <select id="balsa-siglaPatrimonio" class="form-control" onchange="atualizarPreviaPatrimonio()">
      ${patrimonioAntigo ? `<option value="">Manter o atual (${esc(patrimonioAntigo)})</option>` : ''}
      ${SIGLAS_PATRIMONIO.map(s => `<option value="${s.sigla}" ${s.sigla === selecionada ? 'selected' : ''}>${s.sigla} — ${esc(s.nome)}</option>`).join('')}
    </select>
    <small id="balsa-previaPatrimonio" style="color:#666;"></small>
  `
}

// Prévia do número embaixo do select. patrimonioAtual: o da balsa em edição —
// se a sigla escolhida é a dele, o número não muda.
let patrimonioEmEdicao = null
window.atualizarPreviaPatrimonio = async function () {
  const sigla = document.getElementById('balsa-siglaPatrimonio')?.value
  const previa = document.getElementById('balsa-previaPatrimonio')
  if (!previa) return
  if (!sigla) { previa.textContent = 'O patrimônio não muda.'; return }
  if (patrimonioEmEdicao && siglaDoPatrimonio(patrimonioEmEdicao) === sigla) {
    previa.textContent = `Continua ${patrimonioEmEdicao}.`
    return
  }
  previa.textContent = 'Calculando número...'
  try {
    const { patrimonio } = await apiDados(`${API}/estoque/proximo-patrimonio?sigla=${sigla}`, { semAviso: true })
    // Ignora resposta atrasada se a pessoa já trocou de sigla
    if (document.getElementById('balsa-siglaPatrimonio')?.value !== sigla) return
    previa.textContent = `${patrimonioEmEdicao ? 'Novo número' : 'Vai ser cadastrada como'}: ${patrimonio} (confirmado ao salvar)`
  } catch {
    previa.textContent = 'O número é gerado ao salvar.'
  }
}

// Guarda a lista completa (sem filtro) recebida do backend, por finalidade
const balsasCache = {}

// Seleção em lote (checkbox da tabela) — ids das balsas marcadas, por finalidade.
// Sobrevive a filtro e a ir/voltar do formulário de lote. Qualquer balsa entra:
// disponível vai pra "Locar/Vender selecionadas", locada/vendida pra "Marcar como disponível".
const balsasSelecionadas = { locacao: new Set(), venda: new Set() }
// O que a tabela está mostrando agora (depois dos filtros) — base do "selecionar todas"
const balsasVisiveis = { locacao: [], venda: [] }

// Coluna do checkbox + coluna de ações só existem pra quem gerencia
const COLUNAS_TABELA = podeGerenciar ? 12 : 10

// ===== RENDERIZA A PÁGINA DE ESTOQUE (locação ou venda) ======================
// finalidade: 'locacao' | 'venda'
export function inicializarEstoque(finalidade) {
  const containerId = finalidade === 'locacao' ? 'estoqueLocacao' : 'estoqueVendas'
  const titulo = finalidade === 'locacao' ? 'Estoque de Locação' : 'Estoque de Vendas'

  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'))
  document.getElementById(containerId).classList.add('active')

  const container = document.getElementById(containerId)
  container.innerHTML = `
    <div class="tab">${titulo}</div>
    ${podeGerenciar ? `<button class="btn btn-success" onclick="abrirFormularioBalsa('${finalidade}')">+ Nova Balsa</button>` : ''}

    <div style="margin: 16px 0 8px; display:flex; align-items:center; gap:8px; font-size:13px;">
      <label for="situacao-${finalidade}">Mostrar:</label>
      <select id="situacao-${finalidade}" class="form-control form-control-sm" style="width:auto;" onchange="carregarBalsasWrapper('${finalidade}')">
        <option value="disponivel">Só disponíveis</option>
        ${finalidade === 'locacao'
      ? '<option value="locado">Só locadas</option>'
      : '<option value="vendido">Só vendidas</option>'}
        <option value="condenada">Só condenadas</option>
        <option value="todas">Todas</option>
      </select>
    </div>

    <!-- Filtros -->
    <div class="filtros-grid" style="margin-bottom: 8px;">
      <div>
        <label style="font-size:12px;">Nº Série</label>
        <input type="text" id="filtro-numeroSerie-${finalidade}" class="form-control form-control-sm" oninput="aplicarFiltrosBalsa('${finalidade}')">
      </div>
      <div>
        <label style="font-size:12px;">Patrimônio</label>
        <input type="text" id="filtro-patrimonio-${finalidade}" class="form-control form-control-sm" oninput="aplicarFiltrosBalsa('${finalidade}')">
      </div>
      <div>
        <label style="font-size:12px;">Fabricante</label>
        <input type="text" id="filtro-fabricante-${finalidade}" class="form-control form-control-sm" oninput="aplicarFiltrosBalsa('${finalidade}')">
      </div>
      <div>
        <label style="font-size:12px;">Modelo</label>
        <input type="text" id="filtro-modelo-${finalidade}" class="form-control form-control-sm" oninput="aplicarFiltrosBalsa('${finalidade}')">
      </div>
      <div>
        <label style="font-size:12px;">Tipo</label>
        <input type="text" id="filtro-tipo-${finalidade}" class="form-control form-control-sm" oninput="aplicarFiltrosBalsa('${finalidade}')">
      </div>
      <div>
        <label style="font-size:12px;">Armazém</label>
        <input type="text" id="filtro-armazem-${finalidade}" class="form-control form-control-sm" oninput="aplicarFiltrosBalsa('${finalidade}')">
      </div>
      <div>
        <label style="font-size:12px;">Ano mín.</label>
        <input type="number" id="filtro-anoMin-${finalidade}" class="form-control form-control-sm" oninput="aplicarFiltrosBalsa('${finalidade}')">
      </div>
      <div>
        <label style="font-size:12px;">Ano máx.</label>
        <input type="number" id="filtro-anoMax-${finalidade}" class="form-control form-control-sm" oninput="aplicarFiltrosBalsa('${finalidade}')">
      </div>
      <div>
        <label style="font-size:12px;">Capacidade</label>
        <input type="number" id="filtro-capacidade-${finalidade}" class="form-control form-control-sm" oninput="aplicarFiltrosBalsa('${finalidade}')">
      </div>
      <div>
        <label style="font-size:12px;">Condição</label>
        <select id="filtro-condicao-${finalidade}" class="form-control form-control-sm" onchange="aplicarFiltrosBalsa('${finalidade}')">
          <option value="">Todas</option>
          ${opcoesCondicao(null)}
        </select>
      </div>
      <!-- Duas colunas do grid: numa só os botões quebravam o texto e ficavam mais altos que os campos -->
      <div style="grid-column: span 2; display:flex; gap:8px;">
        <button class="btn btn-sm btn-outline-secondary" style="flex:1; white-space:nowrap;" onclick="limparFiltrosBalsa('${finalidade}')">Limpar filtros</button>
        <button class="btn btn-sm btn-outline-primary" style="flex:1; white-space:nowrap;" onclick="exportarPdfEstoque('${finalidade}')">Exportar PDF</button>
      </div>
    </div>

    <div id="contador-balsas-${finalidade}" style="color:#999; font-size:12px; margin-bottom: 8px;"></div>

    <div id="barra-selecao-${finalidade}" style="display:none; align-items:center; gap:8px; flex-wrap:wrap; background:#eef4ff; border:1px solid #cfe0ff; border-radius:6px; padding:8px 12px; margin-bottom:8px;"></div>

    <div class="table-scroll">
      <table class="table-certificados">
        <thead>
          <tr>
            ${podeGerenciar ? `<th style="width:32px;"><input type="checkbox" id="selecionar-todas-${finalidade}" title="Selecionar todas as balsas da lista" onchange="selecionarTodasBalsas('${finalidade}', this.checked)"></th>` : ''}
            <th>Capacidade</th>
            <th>Patrimônio</th>
            <th>Fabricante</th>
            <th>Nº Série</th>
            <th>Modelo</th>
            <th>Ano</th>
            <th>Tipo</th>
            <th>Armazém</th>
            <th>Status</th>
            <th>Condição</th>
            ${podeGerenciar ? '<th class="col-acoes">Ações</th>' : ''}
          </tr>
        </thead>
        <tbody id="tabela-balsas-${finalidade}">
          <tr><td colspan="${COLUNAS_TABELA}" style="text-align:center; color:#999; padding:30px;">Carregando...</td></tr>
        </tbody>
      </table>
    </div>
  `

  carregarBalsas(finalidade)
}

// Ordenação fixa: sempre por capacidade, menor para maior
const CAMPO_ORDEM = 'capacidade'
const DIRECAO_ORDEM = 'asc'

const CAMPOS_FILTRO = ['numeroSerie', 'patrimonio', 'fabricante', 'modelo', 'tipo', 'armazem', 'anoMin', 'anoMax', 'capacidade', 'condicao']

// ===== CARREGA BALSAS DO BACKEND ==============================================
// disponivel | locado | vendido | condenada | todas (seletor "Mostrar" — ver lerSituacao em routes/estoque.js)
const situacaoAtual = finalidade => document.getElementById(`situacao-${finalidade}`)?.value || 'disponivel'

async function carregarBalsas(finalidade) {
  const situacao = situacaoAtual(finalidade)

  try {
    const params = new URLSearchParams({ finalidade, situacao })

    const res = await apiFetch(`${API}/estoque?${params}`)
    const balsas = await res.json()
    balsasCache[finalidade] = balsas

    // Tira da seleção o que não está mais na lista (trocou o "Mostrar", foi excluída, etc.)
    const naLista = new Set(balsas.map(b => b.id))
    balsasSelecionadas[finalidade].forEach(id => { if (!naLista.has(id)) balsasSelecionadas[finalidade].delete(id) })

    aplicarFiltros(finalidade, situacao)
  } catch (err) {
    document.getElementById(`tabela-balsas-${finalidade}`).innerHTML = `
      <tr><td colspan="${COLUNAS_TABELA}" style="text-align:center; color:red; padding:30px;">Erro ao conectar com o servidor</td></tr>
    `
  }
}

// Wrapper acessível globalmente (usado pelo onchange do checkbox)
window.carregarBalsasWrapper = function (finalidade) {
  carregarBalsas(finalidade)
}

// ===== APLICA FILTROS + ORDENAÇÃO (client-side, sobre o cache) ===============
window.aplicarFiltrosBalsa = function (finalidade) {
  aplicarFiltros(finalidade, situacaoAtual(finalidade))
}

window.limparFiltrosBalsa = function (finalidade) {
  CAMPOS_FILTRO.forEach(campo => {
    const el = document.getElementById(`filtro-${campo}-${finalidade}`)
    if (el) el.value = ''
  })
  aplicarFiltrosBalsa(finalidade)
}

// PDF abre em nova aba — sem header Authorization, o token vai na query. Manda os
// filtros preenchidos e o backend (GET /estoque/pdf) aplica a mesma regra de aplicarFiltros
window.exportarPdfEstoque = function (finalidade) {
  const params = new URLSearchParams({ finalidade, situacao: situacaoAtual(finalidade), token: localStorage.getItem('ns_token') || '' })
  CAMPOS_FILTRO.forEach(campo => {
    const valor = (document.getElementById(`filtro-${campo}-${finalidade}`)?.value || '').trim()
    if (valor) params.append(campo, valor)
  })
  window.open(`${API}/estoque/pdf?${params}`, '_blank')
}

// PDF só das balsas marcadas, ignorando os filtros (a seleção pode ter balsa que
// o filtro atual esconde). Mesma rota, com ?ids=
window.exportarPdfSelecionadas = function (finalidade) {
  const ids = (balsasCache[finalidade] || []).filter(b => balsasSelecionadas[finalidade].has(b.id)).map(b => b.id)
  if (ids.length === 0) return
  const params = new URLSearchParams({ finalidade, situacao: situacaoAtual(finalidade), ids: ids.join(','), token: localStorage.getItem('ns_token') || '' })
  window.open(`${API}/estoque/pdf?${params}`, '_blank')
}

const CONTADOR_SITUACAO = { disponivel: 'disponível(is)', locado: 'locada(s)', vendido: 'vendida(s)', condenada: 'condenada(s)', todas: 'no total' }

function aplicarFiltros(finalidade, situacao) {
  let balsas = [...(balsasCache[finalidade] || [])]

  const texto = campo => (document.getElementById(`filtro-${campo}-${finalidade}`)?.value || '').trim().toLowerCase()
  const numero = campo => {
    const v = document.getElementById(`filtro-${campo}-${finalidade}`)?.value
    return v ? Number(v) : null
  }

  const fNumeroSerie = texto('numeroSerie')
  const fPatrimonio = texto('patrimonio')
  const fFabricante = texto('fabricante')
  const fModelo = texto('modelo')
  const fTipo = texto('tipo')
  const fArmazem = texto('armazem')
  const anoMin = numero('anoMin')
  const anoMax = numero('anoMax')
  const capacidade = numero('capacidade')

  if (fNumeroSerie) balsas = balsas.filter(b => b.numeroSerie.toLowerCase().includes(fNumeroSerie))
  if (fPatrimonio) balsas = balsas.filter(b => (b.patrimonio || '').toLowerCase().includes(fPatrimonio))
  if (fFabricante) balsas = balsas.filter(b => b.fabricante.toLowerCase().includes(fFabricante))
  if (fModelo) balsas = balsas.filter(b => b.modelo.toLowerCase().includes(fModelo))
  if (fTipo) balsas = balsas.filter(b => b.tipo.toLowerCase().includes(fTipo))
  if (fArmazem) balsas = balsas.filter(b => (b.armazem || '').toLowerCase().includes(fArmazem))
  if (anoMin !== null) balsas = balsas.filter(b => b.anoFabricacao >= anoMin)
  if (anoMax !== null) balsas = balsas.filter(b => b.anoFabricacao <= anoMax)
  if (capacidade !== null) balsas = balsas.filter(b => b.capacidade === capacidade)
  const fCondicao = document.getElementById(`filtro-condicao-${finalidade}`)?.value
  if (fCondicao) balsas = balsas.filter(b => b.condicao === fCondicao)

  balsas.sort((a, b) => {
    let valA = a[CAMPO_ORDEM]
    let valB = b[CAMPO_ORDEM]
    if (typeof valA === 'string') {
      valA = valA.toLowerCase()
      valB = (valB || '').toLowerCase()
    }
    if (valA < valB) return DIRECAO_ORDEM === 'asc' ? -1 : 1
    if (valA > valB) return DIRECAO_ORDEM === 'asc' ? 1 : -1
    return 0
  })

  renderizarTabela(finalidade, balsas)

  const contador = document.getElementById(`contador-balsas-${finalidade}`)
  if (contador) {
    const totalCache = (balsasCache[finalidade] || []).length
    contador.textContent = balsas.length === totalCache
      ? `${balsas.length} balsa(s) ${CONTADOR_SITUACAO[situacao] || ''}`
      : `${balsas.length} de ${totalCache} balsa(s) (filtro aplicado)`
  }
}

// ===== RENDERIZA A TABELA =====================================================
function renderizarTabela(finalidade, balsas) {
  const tabela = document.getElementById(`tabela-balsas-${finalidade}`)
  balsasVisiveis[finalidade] = balsas
  atualizarBarraSelecao(finalidade)

  if (balsas.length === 0) {
    tabela.innerHTML = `<tr><td colspan="${COLUNAS_TABELA}" style="text-align:center; color:#999; padding:30px;">Nenhuma balsa encontrada</td></tr>`
    return
  }

  const selecionadas = balsasSelecionadas[finalidade]
  tabela.innerHTML = balsas.map(b => `
    <tr>
      ${podeGerenciar ? `<td><input type="checkbox" ${selecionadas.has(b.id) ? 'checked' : ''} onchange="alternarSelecaoBalsa('${finalidade}', ${b.id}, this.checked)"></td>` : ''}
      <td${podeGerenciar ? ` style="cursor:pointer;" onclick="editarBalsa(${b.id}, '${finalidade}')"` : ''}><strong>${esc(b.capacidade)}</strong></td>
      <td>${esc(b.patrimonio) || '-'}</td>
      <td${podeGerenciar ? ` style="cursor:pointer;" onclick="editarBalsa(${b.id}, '${finalidade}')"` : ''}>${esc(b.fabricante)}</td>
      <td>${esc(b.numeroSerie)}</td>
      <td>${esc(b.modelo)}</td>
      <td>${esc(b.anoFabricacao)}</td>
      <td>${esc(b.tipo)}</td>
      <td>${esc(b.armazem || '-')}</td>
      <td>${badgeStatus(b.status)}</td>
      <td>${badgeCondicao(b.condicao)}</td>
      ${podeGerenciar ? `
        <td class="col-acoes">
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            <button class="btn btn-sm btn-info" onclick="editarBalsa(${b.id}, '${finalidade}')">Editar</button>
            ${b.status === 'disponivel' && b.condicao !== 'condenada' && finalidade === 'locacao'
        ? `<button class="btn btn-sm btn-warning" onclick="marcarLocadaBalsa(${esc(JSON.stringify({ id: b.id, nome: b.patrimonio || b.numeroSerie, condicao: b.condicao }))}, '${finalidade}')">Marcar locado</button>`
        : ''}
            ${b.status === 'disponivel' && b.condicao !== 'condenada'
        ? `<button class="btn btn-sm btn-secondary" onclick="marcarStatusBalsa(${b.id}, 'vendido', '${finalidade}', '${b.condicao}')">Marcar vendido</button>`
        : ''}
            ${b.status !== 'disponivel' && b.status !== 'condenada'
        ? `<button class="btn btn-sm btn-success" onclick="marcarStatusBalsa(${b.id}, 'disponivel', '${finalidade}')">Reativar</button>`
        : ''}
          </div>
        </td>
      ` : ''}
    </tr>
  `).join('')
}

// ===== SELEÇÃO EM LOTE ========================================================
window.alternarSelecaoBalsa = function (finalidade, id, marcada) {
  if (marcada) balsasSelecionadas[finalidade].add(id)
  else balsasSelecionadas[finalidade].delete(id)
  atualizarBarraSelecao(finalidade)
}

// "Todas" = as que a tabela está mostrando agora (respeita os filtros e o "Mostrar")
window.selecionarTodasBalsas = function (finalidade, marcar) {
  balsasVisiveis[finalidade].forEach(b => {
    if (marcar) balsasSelecionadas[finalidade].add(b.id)
    else balsasSelecionadas[finalidade].delete(b.id)
  })
  renderizarTabela(finalidade, balsasVisiveis[finalidade])
}

window.limparSelecaoBalsas = function (finalidade) {
  balsasSelecionadas[finalidade].clear()
  renderizarTabela(finalidade, balsasVisiveis[finalidade])
}

function atualizarBarraSelecao(finalidade) {
  const barra = document.getElementById(`barra-selecao-${finalidade}`)
  if (!barra) return
  const selecionadas = balsasSelecionadas[finalidade]
  const qtd = selecionadas.size

  const visiveis = balsasVisiveis[finalidade]
  const checkTodas = document.getElementById(`selecionar-todas-${finalidade}`)
  if (checkTodas) {
    checkTodas.checked = visiveis.length > 0 && visiveis.every(b => selecionadas.has(b.id))
  }

  if (qtd === 0) {
    barra.style.display = 'none'
    return
  }

  // Locar/Vender só com todas disponíveis e nenhuma condenada (o contrato/venda
  // recusa); "Marcar como disponível" age só nas locadas/vendidas (condenada só
  // sai de condenada trocando a condição)
  const marcadas = (balsasCache[finalidade] || []).filter(b => selecionadas.has(b.id))
  const indisponiveis = marcadas.filter(b => b.status === 'locado' || b.status === 'vendido').length
  const condenadas = marcadas.filter(b => b.condicao === 'condenada').length
  const aInspecionar = marcadas.filter(b => b.condicao === 'a_inspecionar').length
  const rotuloLote = finalidade === 'locacao' ? 'Locar selecionadas' : 'Vender selecionadas'

  let acaoPrincipal
  if (indisponiveis > 0) {
    acaoPrincipal = `<button class="btn btn-sm btn-success" onclick="marcarDisponivelLote('${finalidade}')">Marcar como disponível${indisponiveis < qtd ? ` (${indisponiveis})` : ''}</button>
         ${indisponiveis < qtd ? `<small style="color:#666;">${rotuloLote} só com todas disponíveis</small>` : ''}`
  } else if (condenadas > 0) {
    acaoPrincipal = `<small style="color:#dc3545;">${condenadas} condenada(s) na seleção — não dá pra ${finalidade === 'locacao' ? 'locar' : 'vender'}</small>`
  } else {
    acaoPrincipal = `<button class="btn btn-sm btn-primary" onclick="abrirFormularioLoteBalsas('${finalidade}')">${rotuloLote}</button>
         ${aInspecionar > 0 ? `<small style="color:#fd7e14;">${aInspecionar} ainda a inspecionar</small>` : ''}`
  }

  barra.style.display = 'flex'
  barra.innerHTML = `
    <strong>${qtd} balsa(s) selecionada(s)</strong>
    ${acaoPrincipal}
    <span style="display:flex; align-items:center; gap:4px; margin-left:8px;">
      <select id="condicao-lote-${finalidade}" class="form-control form-control-sm" style="width:auto;">
        <option value="">Trocar condição...</option>
        ${opcoesCondicao(null)}
      </select>
      <button class="btn btn-sm btn-outline-primary" onclick="marcarCondicaoLote('${finalidade}')">Aplicar</button>
    </span>
    <button class="btn btn-sm btn-outline-primary" onclick="exportarPdfSelecionadas('${finalidade}')">Exportar PDF das selecionadas</button>
    <button class="btn btn-sm btn-outline-secondary" onclick="limparSelecaoBalsas('${finalidade}')">Limpar seleção</button>
  `
}

// Inspeção em lote: troca a condição das selecionadas (POST /estoque/condicao-lote)
window.marcarCondicaoLote = async function (finalidade) {
  const condicao = document.getElementById(`condicao-lote-${finalidade}`)?.value
  if (!condicao) { alert('Escolha a condição!'); return }
  const selecionadas = balsasSelecionadas[finalidade]
  const ids = (balsasCache[finalidade] || []).filter(b => selecionadas.has(b.id)).map(b => b.id)
  if (ids.length === 0) return
  if (!confirm(`Marcar ${ids.length} balsa(s) como "${CONDICAO_LABEL[condicao].texto}"?`)) return

  const res = await apiJson(`${API}/estoque/condicao-lote`, {
    method: 'POST',
    body: JSON.stringify({ ids, condicao })
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    alert('Erro: ' + (err.erro || 'Falha ao trocar a condição'))
    return
  }
  selecionadas.clear()
  carregarBalsas(finalidade)
}

// Mesmo efeito do "Reativar" de cada linha, em várias de uma vez
window.marcarDisponivelLote = async function (finalidade) {
  const selecionadas = balsasSelecionadas[finalidade]
  const alvo = (balsasCache[finalidade] || []).filter(b => selecionadas.has(b.id) && (b.status === 'locado' || b.status === 'vendido'))
  if (alvo.length === 0) return

  const locadas = alvo.filter(b => b.status === 'locado').length
  const aviso = locadas > 0
    ? `\n\nAtenção: ${locadas} delas está(ão) locada(s). Isto só muda o status da balsa — não registra a devolução no contrato. Para devolver balsa de um contrato, use a tela do contrato.`
    : ''
  if (!confirm(`Marcar ${alvo.length} balsa(s) como disponível(is) novamente?${aviso}`)) return

  const res = await apiJson(`${API}/estoque/disponivel-lote`, {
    method: 'POST',
    body: JSON.stringify({ ids: alvo.map(b => b.id) })
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    alert('Erro: ' + (err.erro || 'Falha ao atualizar status'))
    return
  }
  alvo.forEach(b => selecionadas.delete(b.id))
  carregarBalsas(finalidade)
}

// ===== LOCAR / VENDER EM LOTE — contrato/venda simplificado ===================
// Cria um Contrato de locação (ou uma Venda) de verdade pelas mesmas rotas do
// formulário completo — numeração, fatura em Contas a Receber e status das
// balsas saem iguais —, só que pedindo o mínimo: cliente, valor total (dividido
// igualmente entre as balsas) e, na locação, a data de fim. O resto (frete,
// desconto, condições) dá pra completar depois editando o contrato/venda.

let clienteLote = null // { id, nome, cpfCnpj } quando escolhido na busca

// Data local como YYYY-MM-DD — toISOString() daria o dia seguinte depois das 21h em Brasília
function dataLocalISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Mesmo dia N meses depois; 31/01 + 1 mês vira 28/02 (e não 03/03, como o Date faria sozinho)
function somarMeses(iso, meses) {
  const [a, m, d] = iso.split('-').map(Number)
  const ultimoDia = new Date(a, m - 1 + meses + 1, 0).getDate()
  return dataLocalISO(new Date(a, m - 1 + meses, Math.min(d, ultimoDia)))
}

// Divide o total em centavos inteiros; a sobra da divisão vai 1 centavo pra cada
// uma das primeiras balsas, pra soma bater exatamente com o total digitado
function dividirValor(total, qtd) {
  const centavos = Math.round(total * 100)
  const base = Math.floor(centavos / qtd)
  const sobra = centavos - base * qtd
  return Array.from({ length: qtd }, (_, i) => (base + (i < sobra ? 1 : 0)) / 100)
}

const moedaBR = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

window.abrirFormularioLoteBalsas = async function (finalidade) {
  const containerId = finalidade === 'locacao' ? 'estoqueLocacao' : 'estoqueVendas'
  const locacao = finalidade === 'locacao'
  const balsas = (balsasCache[finalidade] || []).filter(b => balsasSelecionadas[finalidade].has(b.id))
  if (balsas.length === 0) { alert('Selecione ao menos uma balsa!'); return }
  balsas.sort((a, b) => a.capacidade - b.capacidade)

  clienteLote = null
  const hoje = dataLocalISO(new Date())

  // Venda exige vendedor responsável (é dele a comissão na folha) — vem marcado quem está logado, se for vendedor
  let vendedores = []
  if (!locacao) {
    vendedores = await apiDados(`${API}/colaboradores/vendedores`, { semAviso: true }).catch(() => [])
  }

  document.getElementById(containerId).innerHTML = `
    <div style="margin-top:20px; max-width:700px;">
      <button class="btn btn-secondary" onclick="inicializarEstoqueWrapper('${finalidade}')">← Voltar</button>
      <h3 style="margin:20px 0 4px;">${locacao ? 'Locar' : 'Vender'} ${balsas.length} balsa(s)</h3>
      <div style="color:#999; font-size:13px; margin-bottom:16px;">
        Cria ${locacao ? 'um contrato de locação' : 'uma venda'} com o mínimo de dados — frete, desconto e condições podem ser completados depois em ${locacao ? 'Contratos' : 'Vendas'}.
      </div>

      <div class="table-scroll" style="margin-bottom:20px;">
        <table class="table-certificados">
          <thead><tr><th>Capacidade</th><th>Patrimônio</th><th>Nº Série</th><th>Fabricante / Modelo</th><th>Valor</th></tr></thead>
          <tbody>
            ${balsas.map((b, i) => `
              <tr>
                <td><strong>${esc(b.capacidade)}</strong></td>
                <td>${esc(b.patrimonio) || '-'}</td>
                <td>${esc(b.numeroSerie)}</td>
                <td>${esc(b.fabricante)} ${esc(b.modelo)}</td>
                <td id="lote-valor-balsa-${i}" style="white-space:nowrap;">-</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px;">
        <div style="grid-column:span 2; position:relative;">
          <label>${locacao ? 'Para quem vai (cliente)' : 'Comprador (cliente)'} *</label>
          <input type="text" id="lote-cliente" class="form-control" placeholder="Digite o nome ou CPF/CNPJ..." autocomplete="off" oninput="buscarClienteLote(this.value)">
          <div id="lote-sugestoes-cliente" style="position:absolute; background:white; border:1px solid #ccc; border-radius:4px; width:100%; z-index:999; display:none; top:100%;"></div>
        </div>
        <div style="grid-column:span 2;" id="lote-cliente-novo">
          <label>CPF/CNPJ <small style="color:#999;">(só pra cliente novo — escolhendo um da lista, vem preenchido)</small></label>
          <input type="text" id="lote-cpfCnpj" class="form-control" placeholder="Somente números">
        </div>

        ${locacao ? `
          <div><label>Fim da locação *</label><input type="date" id="lote-dataFim" class="form-control" min="${hoje}" oninput="atualizarResumoLote(${balsas.length}, '${finalidade}')"></div>
          <div><label>Valor mensal (total das balsas)</label><input type="number" id="lote-valor" class="form-control" step="0.01" min="0" oninput="atualizarResumoLote(${balsas.length}, '${finalidade}')"></div>
        ` : `
          <div>
            <label>Vendedor responsável *</label>
            <select id="lote-vendedorId" class="form-control">
              <option value="">Selecione...</option>
              ${vendedores.map(u => `<option value="${u.id}" ${u.id === usuarioAtual?.id ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}
            </select>
          </div>
          <div><label>Valor total da venda</label><input type="number" id="lote-valor" class="form-control" step="0.01" min="0" oninput="atualizarResumoLote(${balsas.length}, '${finalidade}')"></div>
          <div><label>Vencimento do pagamento</label><input type="date" id="lote-dataVencimento" class="form-control" value="${hoje}"></div>
        `}
      </div>

      <div id="lote-resumo" style="margin-top:12px; color:#555; font-size:13px;"></div>

      <button type="button" id="lote-salvar" class="btn btn-success" style="margin-top:20px;" onclick="salvarLoteBalsas('${finalidade}')">
        ${locacao ? 'Criar contrato de locação' : 'Registrar venda'}
      </button>
    </div>
  `
  atualizarResumoLote(balsas.length, finalidade)
}

// Mostra o valor de cada balsa (divisão do total) e, na locação, quando vence a 1ª fatura
window.atualizarResumoLote = function (qtd, finalidade) {
  const total = parseFloat(document.getElementById('lote-valor').value) || 0
  const valores = total > 0 ? dividirValor(total, qtd) : null
  for (let i = 0; i < qtd; i++) {
    const cel = document.getElementById(`lote-valor-balsa-${i}`)
    if (cel) cel.textContent = valores ? moedaBR(valores[i]) : '-'
  }

  const resumo = document.getElementById('lote-resumo')
  if (!total) {
    resumo.textContent = 'Sem valor, nenhuma fatura é criada em Contas a Receber.'
    return
  }
  if (finalidade === 'locacao') {
    const vencimento = primeiroVencimentoLocacao()
    resumo.textContent = `Fatura mensal de ${moedaBR(total)}${vencimento ? ` — a 1ª vence em ${vencimento.split('-').reverse().join('/')}` : ''}.`
  } else {
    resumo.textContent = `Fatura única de ${moedaBR(total)}.`
  }
}

// 1ª parcela da locação: um mês depois de hoje — ou no fim, se a locação acabar antes disso
function primeiroVencimentoLocacao() {
  const fim = document.getElementById('lote-dataFim')?.value
  const umMes = somarMeses(dataLocalISO(new Date()), 1)
  return fim && fim < umMes ? fim : umMes
}

window.buscarClienteLote = async function (q) {
  const div = document.getElementById('lote-sugestoes-cliente')
  // Digitou de novo depois de escolher: volta a ser cliente "a definir"
  if (clienteLote) {
    clienteLote = null
    const cpf = document.getElementById('lote-cpfCnpj')
    cpf.value = ''
    cpf.disabled = false
  }

  if (q.trim().length < 2) { div.style.display = 'none'; return }

  const clientes = await apiDados(`${API}/clientes/buscar?q=${encodeURIComponent(q.trim())}`, { semAviso: true }).catch(() => [])
  if (!Array.isArray(clientes) || clientes.length === 0) { div.style.display = 'none'; return }

  div.style.display = 'block'
  div.innerHTML = clientes.map(c => `
    <div onclick="selecionarClienteLote(${esc(JSON.stringify({ id: c.id, nome: c.nome, cpfCnpj: c.cpfCnpj }))})"
      style="padding: 8px 12px; cursor:pointer; border-bottom: 1px solid #eee;"
      onmouseover="this.style.background='#f5f5f5'" onmouseout="this.style.background='white'">
      <strong>${esc(c.nome)}</strong>
      <span style="color:#999; font-size:12px; margin-left:8px;">${esc(c.cpfCnpj)}</span>
    </div>
  `).join('')
}

window.selecionarClienteLote = function (c) {
  clienteLote = c
  document.getElementById('lote-cliente').value = c.nome
  const cpf = document.getElementById('lote-cpfCnpj')
  cpf.value = c.cpfCnpj
  cpf.disabled = true
  document.getElementById('lote-sugestoes-cliente').style.display = 'none'
}

document.addEventListener('click', (e) => {
  const div = document.getElementById('lote-sugestoes-cliente')
  if (div && !div.contains(e.target) && e.target.id !== 'lote-cliente') div.style.display = 'none'
})

// Cliente escolhido na busca, ou cadastra um novo só com nome + CPF/CNPJ (o tipo
// de pessoa sai do nº de dígitos). Devolve o id, ou null se não deu.
async function resolverClienteLote() {
  if (clienteLote) return clienteLote.id

  const nome = document.getElementById('lote-cliente').value.trim()
  const cpfCnpj = document.getElementById('lote-cpfCnpj').value.replace(/\D/g, '')
  if (!nome) { alert('Informe o cliente!'); return null }
  if (cpfCnpj.length !== 11 && cpfCnpj.length !== 14) {
    alert('Cliente não encontrado na lista. Pra cadastrar um novo, informe o CPF (11 dígitos) ou CNPJ (14 dígitos).')
    return null
  }

  const res = await apiJson(`${API}/clientes`, {
    method: 'POST',
    body: JSON.stringify({ tipoPessoa: cpfCnpj.length === 11 ? 'fisica' : 'juridica', cpfCnpj, nome })
  })
  const dados = await res.json().catch(() => ({}))
  if (res.ok) return dados.id

  // CPF/CNPJ já cadastrado com outro nome — oferece usar o cadastro existente
  if (dados.cliente) {
    return confirm(`Já existe um cliente com esse CPF/CNPJ: ${dados.cliente.nome}. Usar esse cadastro?`) ? dados.cliente.id : null
  }
  alert('Erro ao cadastrar cliente: ' + (dados.erro || ''))
  return null
}

window.salvarLoteBalsas = async function (finalidade) {
  const locacao = finalidade === 'locacao'
  const balsas = (balsasCache[finalidade] || []).filter(b => balsasSelecionadas[finalidade].has(b.id))
  balsas.sort((a, b) => a.capacidade - b.capacidade)
  const hoje = dataLocalISO(new Date())

  const dataFim = locacao ? document.getElementById('lote-dataFim').value : null
  if (locacao && !dataFim) { alert('Informe o fim da locação!'); return }
  if (locacao && dataFim < hoje) { alert('O fim da locação não pode ser antes de hoje!'); return }

  const vendedorId = locacao ? null : document.getElementById('lote-vendedorId').value
  if (!locacao && !vendedorId) { alert('Selecione o vendedor responsável!'); return }

  const total = parseFloat(document.getElementById('lote-valor').value) || 0
  const dataVencimento = locacao ? primeiroVencimentoLocacao() : document.getElementById('lote-dataVencimento').value
  if (total && !dataVencimento) { alert('Informe o vencimento do pagamento!'); return }
  if (!total && !confirm('Sem valor, nenhuma fatura será criada em Contas a Receber. Continuar assim?')) return

  const botao = document.getElementById('lote-salvar')
  botao.disabled = true
  try {
    const clienteId = await resolverClienteLote()
    if (!clienteId) return

    const valores = total ? dividirValor(total, balsas.length) : balsas.map(() => null)
    const body = {
      clienteId,
      balsas: balsas.map((b, i) => ({ balsaId: b.id, valor: valores[i] })),
      valor: total || null,
      dataVencimento: total ? dataVencimento : null,
      ...(locacao
        ? { dataInicio: hoje, dataFim, periodicidadePagamento: 'mensal' }
        : { dataVenda: hoje, vendedorId, periodicidadePagamento: 'unico' })
    }

    const res = await apiJson(`${API}/${locacao ? 'contratos' : 'vendas'}`, { method: 'POST', body: JSON.stringify(body) })
    const criado = await res.json().catch(() => ({}))
    if (!res.ok) {
      alert(`Erro ao ${locacao ? 'criar contrato' : 'registrar venda'}: ` + (criado.erro || ''))
      return
    }

    balsasSelecionadas[finalidade].clear()
    // Tela de confirmação com link (e não window.open): depois dos awaits o
    // navegador já não conta como clique do usuário e bloquearia a aba como pop-up
    const token = encodeURIComponent(localStorage.getItem('ns_token') || '')
    document.getElementById(locacao ? 'estoqueLocacao' : 'estoqueVendas').innerHTML = `
      <div style="margin-top:20px; max-width:700px;">
        <h3 style="margin:20px 0 8px;">${locacao ? 'Contrato' : 'Venda'} ${criado.numero}.${criado.ano} ${locacao ? 'criado' : 'registrada'}</h3>
        <div style="color:#555; margin-bottom:20px;">
          ${balsas.length} balsa(s) marcada(s) como ${locacao ? 'locada(s)' : 'vendida(s)'} para ${esc(criado.cliente?.nome)}${total ? ` — fatura de ${moedaBR(total)} em Contas a Receber` : ''}.
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${locacao ? `<a class="btn btn-primary" href="${API}/contratos/${criado.id}/pdf?token=${token}" target="_blank">Abrir PDF do contrato</a>` : ''}
          <button class="btn btn-secondary" onclick="inicializarEstoqueWrapper('${finalidade}')">← Voltar ao estoque</button>
        </div>
      </div>
    `
  } finally {
    // Some junto com o formulário quando dá certo; no erro, libera pra tentar de novo
    if (document.body.contains(botao)) botao.disabled = false
  }
}

// ===== MARCAR LOCADA =========================================================
// Balsa só fica locada através de contrato. O "Marcar locado" tem dois caminhos:
// - contrato existente: entra como aditivo (POST /contratos/:id/balsas);
// - novo: pede o mínimo — pra quem (cliente) e quando vence — e cria um contrato
//   de locação sem valores (POST /contratos).
// Assim a balsa aparece no aviso de contrato vencido da tela Início e sai pelo
// Encerrar/Renovar como qualquer outra.
window.marcarLocadaBalsa = async function (balsa, finalidade) {
  const ativos = await apiDados(`${API}/contratos/ativos-resumo`, { semAviso: true }).catch(() => [])
  const dataPuraBr = d => d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'sem data de fim'
  let clienteId = null
  const hoje = new Date().toISOString().split('T')[0]
  const modal = document.createElement('div')
  modal.style = `
    position:fixed; inset:0; background:rgba(0,0,0,0.5);
    display:flex; align-items:center; justify-content:center; z-index:9999;
  `
  modal.innerHTML = `
    <div style="background:white; border-radius:8px; padding:24px; width:480px; max-width:92vw;">
      <h5 style="margin-bottom:8px;">Marcar ${esc(balsa.nome)} como locada</h5>
      ${balsa.condicao === 'a_inspecionar' ? '<p style="font-size:13px; color:#fd7e14; margin-bottom:8px;">Atenção: esta balsa ainda está <strong>a inspecionar</strong>.</p>' : ''}
      <div style="display:flex; gap:16px; margin-bottom:12px; font-size:14px;">
        <label style="cursor:pointer;"><input type="radio" name="modo-locar" value="existente" ${ativos.length ? 'checked' : 'disabled'}> Contrato existente</label>
        <label style="cursor:pointer;"><input type="radio" name="modo-locar" value="novo" ${ativos.length ? '' : 'checked'}> Novo contrato</label>
      </div>

      <div data-campo="blocoExistente" style="display:${ativos.length ? 'block' : 'none'};">
        <p style="font-size:13px; color:#666;">A balsa entra no contrato como um novo aditivo; o valor informado soma no valor do contrato.</p>
        <div style="margin-bottom:12px;">
          <label>Contrato *</label>
          <select class="form-control" data-campo="contratoId">
            <option value="">Selecione...</option>
            ${ativos.map(c => `<option value="${c.id}">${c.numero}.${c.ano} — ${esc(c.cliente?.nome)} (fim: ${dataPuraBr(c.dataFim)})</option>`).join('')}
          </select>
        </div>
        <div><label>Valor da balsa</label><input type="number" step="0.01" min="0" class="form-control" data-campo="valor"></div>
      </div>

      <div data-campo="blocoNovo" style="display:${ativos.length ? 'none' : 'block'};">
      <p style="font-size:13px; color:#666;">Cria um contrato de locação simples (sem valores) com esta balsa. Valores e condições podem ser completados depois no contrato.</p>
      <div style="position:relative; margin-bottom:12px;">
        <label>Cliente * <small style="color:#999;">(busca por nome ou CPF/CNPJ)</small></label>
        <input type="text" class="form-control" data-campo="busca" autocomplete="off" placeholder="Digite nome ou CPF/CNPJ...">
        <div data-campo="sugestoes" style="position:absolute; background:white; border:1px solid #ccc; border-radius:4px; width:100%; z-index:10000; display:none; top:100%; max-height:200px; overflow-y:auto;"></div>
      </div>
      <div data-campo="novo" style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
        <div style="grid-column:span 2; font-size:12px; color:#999;">Não achou? Preencha para cadastrar:</div>
        <div>
          <label>Tipo</label>
          <select class="form-control" data-campo="tipoPessoa">
            <option value="juridica">Pessoa Jurídica</option>
            <option value="fisica">Pessoa Física</option>
          </select>
        </div>
        <div><label>CPF/CNPJ</label><input type="text" class="form-control" data-campo="cpfCnpj"></div>
        <div style="grid-column:span 2;"><label>Nome / Razão Social</label><input type="text" class="form-control" data-campo="nome"></div>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div><label>Início *</label><input type="date" class="form-control" data-campo="dataInicio" value="${hoje}"></div>
        <div><label>Vencimento (fim) *</label><input type="date" class="form-control" data-campo="dataFim"></div>
      </div>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button class="btn btn-secondary" data-acao="fechar">Voltar</button>
        <button class="btn btn-warning" data-acao="confirmar">Marcar locada</button>
      </div>
    </div>
  `
  const el = nome => modal.querySelector(`[data-campo="${nome}"]`)
  const sugestoes = el('sugestoes')
  const modo = () => modal.querySelector('input[name="modo-locar"]:checked')?.value
  modal.querySelectorAll('input[name="modo-locar"]').forEach(r => {
    r.onchange = () => {
      el('blocoExistente').style.display = modo() === 'existente' ? 'block' : 'none'
      el('blocoNovo').style.display = modo() === 'novo' ? 'block' : 'none'
    }
  })

  const concluir = msg => {
    modal.remove()
    alert(msg)
    if (document.getElementById(`tabela-balsas-${finalidade}`)) carregarBalsas(finalidade)
    else inicializarEstoqueWrapper(finalidade)
  }

  el('busca').oninput = async (e) => {
    clienteId = null
    el('novo').style.display = 'grid'
    const q = e.target.value.trim()
    if (q.length < 2) { sugestoes.style.display = 'none'; return }
    const resultados = await apiDados(`${API}/clientes/buscar?q=${encodeURIComponent(q)}`, { semAviso: true }).catch(() => [])
    if (resultados.length === 0) { sugestoes.style.display = 'none'; return }
    sugestoes.innerHTML = resultados.map((c, i) => `
      <div data-i="${i}" style="padding:8px 12px; cursor:pointer; border-bottom:1px solid #eee;">
        <strong>${esc(c.nome)}</strong> <span style="color:#999; font-size:12px;">${esc(c.cpfCnpj)}</span>
      </div>
    `).join('')
    sugestoes.querySelectorAll('[data-i]').forEach(div => {
      div.onclick = () => {
        const c = resultados[Number(div.dataset.i)]
        clienteId = c.id
        el('busca').value = c.nome
        el('novo').style.display = 'none'
        sugestoes.style.display = 'none'
      }
    })
    sugestoes.style.display = 'block'
  }

  modal.querySelector('[data-acao="fechar"]').onclick = () => modal.remove()
  modal.querySelector('[data-acao="confirmar"]').onclick = async (e) => {
    if (modo() === 'existente') {
      const contratoId = el('contratoId').value
      if (!contratoId) { alert('Escolha o contrato!'); return }
      e.target.disabled = true
      const res = await apiJson(`${API}/contratos/${contratoId}/balsas`, {
        method: 'POST',
        body: JSON.stringify({ balsas: [{ balsaId: balsa.id, valor: el('valor').value || null }] })
      })
      e.target.disabled = false
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        alert('Erro ao incluir no contrato: ' + (err.erro || ''))
        return
      }
      const c = await res.json()
      concluir(`Balsa locada — incluída no contrato ${c.numero}.${c.ano}.`)
      return
    }

    const dataInicio = el('dataInicio').value
    const dataFim = el('dataFim').value
    if (!dataInicio || !dataFim) { alert('Informe o início e o vencimento da locação!'); return }
    if (dataFim < dataInicio) { alert('O vencimento não pode ser anterior ao início!'); return }

    if (!clienteId) {
      const cpfCnpj = el('cpfCnpj').value.trim()
      const nome = el('nome').value.trim()
      if (!cpfCnpj || !nome) { alert('Selecione um cliente existente ou preencha CPF/CNPJ e nome para cadastrar.'); return }
      const res = await apiJson(`${API}/clientes`, {
        method: 'POST',
        body: JSON.stringify({ tipoPessoa: el('tipoPessoa').value, cpfCnpj, nome })
      })
      const novo = await res.json().catch(() => ({}))
      if (!res.ok) { alert('Erro ao cadastrar cliente: ' + (novo.erro || '')); return }
      clienteId = novo.id
    }

    e.target.disabled = true
    const res = await apiJson(`${API}/contratos`, {
      method: 'POST',
      body: JSON.stringify({
        clienteId,
        balsas: [{ balsaId: balsa.id }],
        dataInicio,
        dataFim,
        observacoes: 'Criado pelo "Marcar locado" do estoque — completar valores e condições.'
      })
    })
    e.target.disabled = false
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      alert('Erro ao marcar como locada: ' + (err.erro || ''))
      return
    }
    const contrato = await res.json()
    concluir(`Balsa locada — contrato ${contrato.numero}.${contrato.ano} criado.`)
  }
  document.body.appendChild(modal)
}

// ===== MARCA STATUS (vendido / disponível novamente) ==========================
// "locado" não passa por aqui — ver marcarLocadaBalsa
window.marcarStatusBalsa = async function (id, status, finalidade, condicao) {
  const confirmacoes = {
    vendido: 'Marcar esta balsa como vendida? Ela sairá da lista de disponíveis.',
    disponivel: 'Marcar esta balsa como disponível novamente?',
  }
  const aviso = status === 'vendido' && condicao === 'a_inspecionar' ? '\n\nAtenção: esta balsa ainda está a inspecionar.' : ''
  if (!confirm((confirmacoes[status] || 'Confirmar alteração de status?') + aviso)) return

  const res = await apiJson(`${API}/estoque/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ status })
  })

  if (res.ok) {
    // Chamado tanto da lista quanto de dentro da balsa aberta (editarBalsa) —
    // nesse segundo caso a tabela da lista não está no DOM, então volta pra
    // lista em vez de tentar atualizar um elemento que não existe mais.
    if (document.getElementById(`tabela-balsas-${finalidade}`)) carregarBalsas(finalidade)
    else inicializarEstoqueWrapper(finalidade)
  } else {
    const err = await res.json()
    alert('Erro: ' + (err.erro || 'Falha ao atualizar status'))
  }
}

// ===== DOCUMENTOS DA BALSA (mesmo esquema dos documentos de colaborador) ======
function secaoDocumentosBalsaHtml(documentos) {
  const token = encodeURIComponent(localStorage.getItem('ns_token') || '')
  const salvos = documentos?.length > 0
    ? documentos.map(d => `
        <li style="padding: 6px 0; border-bottom: 1px solid #eee; display:flex; justify-content:space-between; align-items:center;">
          <a href="${API}/estoque/documentos/${d.id}/arquivo?token=${token}" target="_blank">📄 ${esc(d.titulo)}</a>
          <button class="btn btn-sm btn-danger" onclick="removerDocumentoBalsa(${d.id}, this)">✕</button>
        </li>
      `).join('')
    : documentos ? '<li style="color:#999; padding: 6px 0;">Nenhum documento</li>' : ''

  return `
    <div style="margin-top: 24px;">
      <h5>Documentos</h5>
      <ul id="lista-documentos-balsa-salvos" style="padding: 0; list-style: none; margin-bottom: 12px;">${salvos}</ul>
      <div style="display:grid; grid-template-columns: 1fr 1fr auto; gap: 12px; align-items:end;">
        <div>
          <label>Título</label>
          <input type="text" id="documento-balsa-titulo" class="form-control" placeholder="Ex.: Certificado, Nota fiscal, Foto">
        </div>
        <div>
          <label>Arquivo (PDF ou imagem)</label>
          <input type="file" id="documento-balsa-arquivo" class="form-control" accept="application/pdf,image/*">
        </div>
        <button type="button" class="btn btn-secondary" onclick="adicionarDocumentoBalsaPendente()">+ Adicionar</button>
      </div>
      <ul id="lista-documentos-balsa-pendentes" style="margin-top: 12px; padding: 0; list-style: none;"></ul>
    </div>
  `
}

// Documentos escolhidos no formulário mas ainda não enviados — sobem ao salvar
let documentosBalsaPendentes = []

window.adicionarDocumentoBalsaPendente = function () {
  const titulo = document.getElementById('documento-balsa-titulo').value.trim()
  const input = document.getElementById('documento-balsa-arquivo')
  const arquivo = input.files[0]

  if (!titulo) { alert('Informe um título para o documento!'); return }
  if (!arquivo) { alert('Selecione um arquivo!'); return }
  if (arquivo.type !== 'application/pdf' && !arquivo.type.startsWith('image/')) { alert('Só são aceitos arquivos PDF ou imagem.'); return }

  documentosBalsaPendentes.push({ titulo, arquivo })

  const li = document.createElement('li')
  li.style = 'padding: 6px 0; border-bottom: 1px solid #eee; display:flex; justify-content:space-between;'
  li.innerHTML = `
    <span>📎 ${esc(titulo)} <small style="color:#999">(${esc(arquivo.name)} — será enviado ao salvar)</small></span>
    <button class="btn btn-sm btn-danger" onclick="removerDocumentoBalsaPendente(${documentosBalsaPendentes.length - 1}, this)">✕</button>
  `
  document.getElementById('lista-documentos-balsa-pendentes').appendChild(li)
  document.getElementById('documento-balsa-titulo').value = ''
  input.value = ''
}

window.removerDocumentoBalsaPendente = function (index, btn) {
  documentosBalsaPendentes[index] = null
  btn.closest('li').remove()
}

async function enviarDocumentosBalsaPendentes(balsaId) {
  const pendentes = documentosBalsaPendentes.filter(d => d !== null)
  const resultados = await Promise.all(pendentes.map(d => {
    const formData = new FormData()
    formData.append('titulo', d.titulo)
    formData.append('arquivo', d.arquivo)
    return apiFetch(`${API}/estoque/${balsaId}/documentos`, { method: 'POST', body: formData })
  }))
  documentosBalsaPendentes = []
  return resultados.every(r => r.ok)
}

window.removerDocumentoBalsa = async function (id, btn) {
  if (!confirm('Remover este documento? O arquivo será apagado.')) return
  const res = await apiFetch(`${API}/estoque/documentos/${id}`, { method: 'DELETE' })
  if (res.ok) btn.closest('li').remove()
  else alert('Erro ao remover documento')
}

// ===== HISTÓRICO DE LOCAÇÕES DA BALSA ==========================================
// Uma linha por passagem da balsa por um contrato (ver ContratoBalsa no schema)
const ESTADO_DEVOLUCAO_LABEL = { bom: 'Bom estado', avariado: 'Avariada' }

function dataPura(data) {
  return data ? new Date(data).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'
}

function secaoHistoricoLocacoesHtml(locacoes) {
  if (!locacoes || locacoes.length === 0) return ''

  return `
    <div style="margin-top: 24px;">
      <h5>Histórico de locações</h5>
      <div class="table-scroll">
        <table class="table-certificados">
          <thead>
            <tr><th>Contrato</th><th>Cliente</th><th>Saída</th><th>Devolução</th><th>Vistoria</th></tr>
          </thead>
          <tbody>
            ${locacoes.map(l => `
              <tr>
                <td>${l.contrato.numero}.${l.contrato.ano}${l.aditivo ? ` <small style="color:#999;">(aditivo ${l.aditivo})</small>` : ''}</td>
                <td>${esc(l.contrato.cliente?.nome)}</td>
                <td>${dataPura(l.aditivo ? l.criadoEm : l.contrato.dataInicio)}</td>
                <td>${l.devolvidaEm ? dataPura(l.devolvidaEm) : '<span style="color:#0d6efd;">Com o cliente</span>'}</td>
                <td>${!l.devolvidaEm ? '-'
      // Sem estado = não houve vistoria: contrato cancelado, ou renovado (a observação diz em qual contrato a balsa seguiu)
      : l.estadoDevolucao || l.contrato.status === 'cancelado'
        ? (l.estadoDevolucao ? (ESTADO_DEVOLUCAO_LABEL[l.estadoDevolucao] || esc(l.estadoDevolucao)) : 'Contrato cancelado')
          + (l.observacoesDevolucao ? ' — ' + esc(l.observacoesDevolucao) : '')
        : esc(l.observacoesDevolucao || 'Sem vistoria')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `
}

// ===== FORMULÁRIO — NOVA BALSA =================================================
window.abrirFormularioBalsa = function (finalidade) {
  documentosBalsaPendentes = []
  const containerId = finalidade === 'locacao' ? 'estoqueLocacao' : 'estoqueVendas'

  document.getElementById(containerId).innerHTML = `
    <div style="margin-top:20px; max-width:700px;">
      <button class="btn btn-secondary" onclick="inicializarEstoqueWrapper('${finalidade}')">← Voltar</button>
      <h3 style="margin:20px 0;">Nova Balsa</h3>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px;">
        <div><label>Fabricante *</label><input type="text" id="balsa-fabricante" class="form-control"></div>
        <div><label>Nº de Série *</label><input type="text" id="balsa-numeroSerie" class="form-control"></div>
        <div><label>Modelo *</label><input type="text" id="balsa-modelo" class="form-control"></div>
        <div><label>Ano de Fabricação *</label><input type="number" id="balsa-anoFabricacao" class="form-control"></div>
        <div><label>Capacidade *</label><input type="number" id="balsa-capacidade" class="form-control"></div>
        <div><label>Tipo *</label><input type="text" id="balsa-tipo" class="form-control" placeholder="Ex: balsa, baleeira..."></div>
        <div><label>Patrimônio * <small style="color:#999;">(número automático)</small></label>${selectSiglaPatrimonio({ selecionada: SIGLA_PADRAO[finalidade] })}</div>
        <div><label>Armazém</label><input type="text" id="balsa-armazem" class="form-control"></div>
        <div><label>Condição</label><select id="balsa-condicao" class="form-control">${opcoesCondicao('a_inspecionar')}</select></div>
        <div style="grid-column:span 2;"><label>Observações</label><textarea id="balsa-observacoes" class="form-control" rows="3"></textarea></div>
      </div>

      ${secaoDocumentosBalsaHtml(null)}

      <input type="hidden" id="balsa-finalidade" value="${finalidade}">

      <button type="button" class="btn btn-success" style="margin-top:20px;" onclick="salvarBalsa('${finalidade}')">Salvar Balsa</button>
    </div>
  `
  patrimonioEmEdicao = null
  atualizarPreviaPatrimonio()
}

window.salvarBalsa = async function (finalidade) {
  const body = {
    fabricante: document.getElementById('balsa-fabricante').value.trim(),
    numeroSerie: document.getElementById('balsa-numeroSerie').value.trim(),
    modelo: document.getElementById('balsa-modelo').value.trim(),
    anoFabricacao: parseInt(document.getElementById('balsa-anoFabricacao').value) || null,
    capacidade: parseInt(document.getElementById('balsa-capacidade').value) || null,
    tipo: document.getElementById('balsa-tipo').value.trim(),
    siglaPatrimonio: document.getElementById('balsa-siglaPatrimonio').value,
    armazem: document.getElementById('balsa-armazem').value.trim(),
    observacoes: document.getElementById('balsa-observacoes').value.trim(),
    condicao: document.getElementById('balsa-condicao').value,
    finalidade,
  }

  if (!body.fabricante || !body.numeroSerie || !body.modelo || !body.anoFabricacao || !body.capacidade || !body.tipo || !body.siglaPatrimonio) {
    alert('Preencha todos os campos obrigatórios!')
    return
  }

  const res = await apiJson(`${API}/estoque`, {
    method: 'POST',
    body: JSON.stringify(body)
  })

  if (res.ok) {
    const balsa = await res.json()
    const documentosOk = await enviarDocumentosBalsaPendentes(balsa.id)
    alert(documentosOk
      ? `Balsa cadastrada com sucesso! Patrimônio: ${balsa.patrimonio}`
      : `Balsa cadastrada (patrimônio ${balsa.patrimonio}), mas algum documento não foi enviado. Confira a lista de documentos.`)
    inicializarEstoqueWrapper(finalidade)
  } else {
    const err = await res.json()
    alert('Erro ao cadastrar balsa: ' + (err.erro || ''))
  }
}

// ===== FORMULÁRIO — EDITAR BALSA ===============================================
window.editarBalsa = async function (id, finalidade) {
  const containerId = finalidade === 'locacao' ? 'estoqueLocacao' : 'estoqueVendas'
  documentosBalsaPendentes = []
  const b = await apiDados(`${API}/estoque/${id}`)

  document.getElementById(containerId).innerHTML = `
    <div style="margin-top:20px; max-width:700px;">
      <button class="btn btn-secondary" onclick="inicializarEstoqueWrapper('${finalidade}')">← Voltar</button>
      <h3 style="margin:20px 0;">Editar Balsa ${badgeStatus(b.status)} ${badgeCondicao(b.condicao)}</h3>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px;">
        <div><label>Fabricante *</label><input type="text" id="balsa-fabricante" class="form-control" value="${esc(b.fabricante)}"></div>
        <div><label>Nº de Série *</label><input type="text" id="balsa-numeroSerie" class="form-control" value="${esc(b.numeroSerie)}"></div>
        <div><label>Modelo *</label><input type="text" id="balsa-modelo" class="form-control" value="${esc(b.modelo)}"></div>
        <div><label>Ano de Fabricação *</label><input type="number" id="balsa-anoFabricacao" class="form-control" value="${esc(b.anoFabricacao)}"></div>
        <div><label>Capacidade *</label><input type="number" id="balsa-capacidade" class="form-control" value="${esc(b.capacidade)}"></div>
        <div><label>Tipo *</label><input type="text" id="balsa-tipo" class="form-control" value="${esc(b.tipo)}"></div>
        <div><label>Patrimônio * <small style="color:#999;">${b.patrimonio ? `atual: <strong>${esc(b.patrimonio)}</strong>` : '(sem patrimônio)'}</small></label>${siglaDoPatrimonio(b.patrimonio)
      ? selectSiglaPatrimonio({ selecionada: siglaDoPatrimonio(b.patrimonio) })
      : selectSiglaPatrimonio({ selecionada: b.patrimonio ? null : SIGLA_PADRAO[b.finalidade], patrimonioAntigo: b.patrimonio })}</div>
        <div><label>Armazém</label><input type="text" id="balsa-armazem" class="form-control" value="${esc(b.armazem || '')}"></div>
        <div>
          <label>Finalidade</label>
          <select id="balsa-finalidade" class="form-control">
            <option value="locacao" ${b.finalidade === 'locacao' ? 'selected' : ''}>Locação</option>
            <option value="venda" ${b.finalidade === 'venda' ? 'selected' : ''}>Venda</option>
          </select>
        </div>
        <div><label>Condição</label><select id="balsa-condicao" class="form-control">${opcoesCondicao(b.condicao)}</select></div>
        <div style="grid-column:span 2;"><label>Observações</label><textarea id="balsa-observacoes" class="form-control" rows="3">${esc(b.observacoes)}</textarea></div>
      </div>

      ${secaoDocumentosBalsaHtml(b.documentos || [])}

      ${secaoHistoricoLocacoesHtml(b.contratosBalsa)}

      <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:20px;">
        <button type="button" class="btn btn-success" onclick="atualizarBalsa(${b.id}, '${finalidade}', ${esc(JSON.stringify(b.patrimonio || ''))})">Salvar Alterações</button>
        ${b.status === 'disponivel' && b.condicao !== 'condenada' && finalidade === 'locacao'
      ? `<button type="button" class="btn btn-warning" onclick="marcarLocadaBalsa(${esc(JSON.stringify({ id: b.id, nome: b.patrimonio || b.numeroSerie, condicao: b.condicao }))}, '${finalidade}')">Marcar locado</button>`
      : ''}
        ${b.status === 'disponivel' && b.condicao !== 'condenada'
      ? `<button type="button" class="btn btn-secondary" onclick="marcarStatusBalsa(${b.id}, 'vendido', '${finalidade}', '${b.condicao}')">Marcar vendido</button>`
      : ''}
        ${b.status !== 'disponivel' && b.status !== 'condenada'
      ? `<button type="button" class="btn btn-success" onclick="marcarStatusBalsa(${b.id}, 'disponivel', '${finalidade}')">Reativar</button>`
      : ''}
      </div>
    </div>
  `
  patrimonioEmEdicao = b.patrimonio || null
  atualizarPreviaPatrimonio()
}

window.atualizarBalsa = async function (id, finalidadeOrigem, patrimonioAtual) {
  const body = {
    fabricante: document.getElementById('balsa-fabricante').value.trim(),
    numeroSerie: document.getElementById('balsa-numeroSerie').value.trim(),
    modelo: document.getElementById('balsa-modelo').value.trim(),
    anoFabricacao: parseInt(document.getElementById('balsa-anoFabricacao').value) || null,
    capacidade: parseInt(document.getElementById('balsa-capacidade').value) || null,
    tipo: document.getElementById('balsa-tipo').value.trim(),
    siglaPatrimonio: document.getElementById('balsa-siglaPatrimonio').value,
    armazem: document.getElementById('balsa-armazem').value.trim(),
    observacoes: document.getElementById('balsa-observacoes').value.trim(),
    condicao: document.getElementById('balsa-condicao').value,
    finalidade: document.getElementById('balsa-finalidade').value,
  }

  if (!body.siglaPatrimonio && !patrimonioAtual) {
    alert('Escolha a sigla do patrimônio!')
    return
  }
  // Trocar de sigla dá número novo — o antigo (plaqueta/etiqueta) deixa de valer
  if (body.siglaPatrimonio && patrimonioAtual && siglaDoPatrimonio(patrimonioAtual) !== body.siglaPatrimonio &&
    !confirm(`O patrimônio ${patrimonioAtual} vai ser trocado por um número novo da sigla ${body.siglaPatrimonio}. Continuar?`)) {
    return
  }

  const res = await apiJson(`${API}/estoque/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body)
  })

  if (res.ok) {
    const balsa = await res.json()
    const documentosOk = await enviarDocumentosBalsaPendentes(id)
    alert(documentosOk
      ? `Balsa atualizada com sucesso!${balsa.patrimonio !== patrimonioAtual ? ` Patrimônio: ${balsa.patrimonio}` : ''}`
      : 'Balsa atualizada, mas algum documento não foi enviado. Confira a lista de documentos.')
    inicializarEstoqueWrapper(finalidadeOrigem)
  } else {
    const err = await res.json()
    alert('Erro ao atualizar balsa: ' + (err.erro || ''))
  }
}

// Wrapper acessível globalmente (usado pelos onclick inline do HTML)
window.inicializarEstoqueWrapper = function (finalidade) {
  inicializarEstoque(finalidade)
}

// ══════════════════════════════════════════════════════════════════════════
// DASHBOARD DE ESTOQUE — Tela Início
// ══════════════════════════════════════════════════════════════════════════

export async function renderizarDashboardEstoque() {
  const container = document.getElementById('inicio')
  if (!container) return

  // Balsas disponíveis não interessa ao Financeiro
  if (perfil === 'financeiro') {
    document.getElementById('painel-estoque-inicio')?.remove()
    return
  }

  let painel = document.getElementById('painel-estoque-inicio')
  if (!painel) {
    painel = document.createElement('div')
    painel.id = 'painel-estoque-inicio'
    painel.style = 'margin-top:20px;'
    container.appendChild(painel)
  }

  painel.innerHTML = `<div style="color:#999; padding:12px;">Carregando estoque de balsas...</div>`

  try {
    const [locacao, venda] = await Promise.all([
      apiDados(`${API}/estoque?finalidade=locacao`, { semAviso: true }),
      apiDados(`${API}/estoque?finalidade=venda`, { semAviso: true })
    ])

    painel.innerHTML = `
      <h5 style="margin-bottom:12px;">Balsas Disponíveis</h5>
      <div style="display:grid; grid-template-columns:repeat(2, 1fr); gap:16px;">
        <div style="background:white; border-radius:6px; padding:16px; box-shadow:0 2px 6px rgba(0,0,0,0.06);">
          <div style="color:#999; font-size:12px;">Para Locação</div>
          <div style="font-size:20px; font-weight:700;">${locacao.length}</div>
        </div>
        <div style="background:white; border-radius:6px; padding:16px; box-shadow:0 2px 6px rgba(0,0,0,0.06);">
          <div style="color:#999; font-size:12px;">Para Venda</div>
          <div style="font-size:20px; font-weight:700;">${venda.length}</div>
        </div>
      </div>
    `
  } catch {
    painel.innerHTML = ''
  }
}