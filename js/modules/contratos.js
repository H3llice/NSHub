import { esc } from './html.js'
import { API, apiFetch, apiJson, apiDados } from './api.js'

const usuarioAtual = JSON.parse(localStorage.getItem('ns_usuario') || 'null')
const perfil = usuarioAtual?.perfil || 'usuario'
const podeGerenciarContratos = ['admin', 'gerente', 'vendedor'].includes(perfil)

// Datas puras (início, fim, devolução) são gravadas à meia-noite UTC — formatar
// em UTC evita mostrar o dia anterior no fuso do Brasil
function dataPura(data) {
  return data ? new Date(data).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'
}

const ESTADO_DEVOLUCAO_LABEL = { bom: 'Bom estado', avariado: 'Avariada' }

// Selo "Vence em X dias" / "Vencido" ao lado da data de fim de contrato ativo
function avisoVencimentoContrato(c) {
  if (c.status !== 'ativo' || !c.dataFim) return ''
  const agora = new Date()
  const hoje = Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate())
  const dias = Math.round((new Date(c.dataFim).getTime() - hoje) / 86400000)
  if (dias > 7) return ''

  const texto = dias < 0 ? `Vencido há ${-dias} dia(s)` : dias === 0 ? 'Vence hoje' : `Vence em ${dias} dia(s)`
  const cor = dias < 0 ? '#dc3545' : '#fd7e14'
  return `<span style="background:${cor}; color:white; padding:2px 8px; border-radius:12px; font-size:11px; white-space:nowrap;">${texto}</span>`
}

// Link do PDF abre em nova aba — sem header Authorization, o token vai na query
function urlPdfContrato(id) {
  return `${API}/contratos/${id}/pdf?token=${encodeURIComponent(localStorage.getItem('ns_token') || '')}`
}

// ══════════════════════════════════════════════════════════════════════════
// CLIENTES (aba Cadastros → Pessoas)
// ══════════════════════════════════════════════════════════════════════════

export function inicializarClientes() {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'))
  document.getElementById('pessoas').classList.add('active')

  const container = document.getElementById('pessoas')
  container.innerHTML = `
    <div class="tab">Cadastro de Clientes</div>
    <button class="btn btn-success" onclick="abrirFormularioCliente()">+ Novo Cliente</button>

    <div style="margin: 16px 0;">
      <input type="text" id="filtro-cliente" class="form-control" placeholder="Buscar por nome ou CPF/CNPJ..." oninput="carregarClientes(1)">
    </div>

    <div class="table-scroll">
      <table class="table-certificados">
        <thead>
          <tr>
            <th>Nome</th>
            <th>CPF/CNPJ</th>
            <th>Tipo</th>
            <th>Telefone</th>
            <th>Cidade</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody id="tabela-clientes">
          <tr><td colspan="6" style="text-align:center; color:#999; padding:30px;">Carregando...</td></tr>
        </tbody>
      </table>
    </div>
    <div id="contador-clientes" style="margin-top:12px;"></div>
  `

  carregarClientes()
}

let paginaAtualClientes = 1

window.carregarClientes = async function (pagina = 1) {
  paginaAtualClientes = pagina
  const busca = document.getElementById('filtro-cliente')?.value || ''

  const params = new URLSearchParams()
  if (busca) params.append('busca', busca)
  params.append('pagina', pagina)

  try {
    const dados = await apiDados(`${API}/clientes?${params}`)
    renderizarTabelaClientes(dados.clientes || [])

    const contador = document.getElementById('contador-clientes')
    if (contador) {
      contador.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span>${dados.total || 0} clientes encontrados</span>
          <div style="display:flex; gap:8px; align-items:center;">
            <button class="btn btn-sm btn-secondary" onclick="carregarClientes(${pagina - 1})" ${pagina <= 1 ? 'disabled' : ''}>← Anterior</button>
            <span>Página ${pagina} de ${dados.totalPaginas || 1}</span>
            <button class="btn btn-sm btn-secondary" onclick="carregarClientes(${pagina + 1})" ${pagina >= (dados.totalPaginas || 1) ? 'disabled' : ''}>Próxima →</button>
          </div>
        </div>
      `
    }
  } catch {
    document.getElementById('tabela-clientes').innerHTML = `
      <tr><td colspan="6" style="text-align:center; color:red; padding:30px;">Erro ao conectar com o servidor</td></tr>
    `
  }
}

function renderizarTabelaClientes(clientes) {
  const tabela = document.getElementById('tabela-clientes')

  if (clientes.length === 0) {
    tabela.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#999; padding:30px;">Nenhuma pessoa cadastrada ainda</td></tr>`
    return
  }

  tabela.innerHTML = clientes.map(c => `
    <tr>
      <td style="cursor:pointer;" onclick="editarCliente(${c.id})">${esc(c.nome)}</td>
      <td>${esc(formatarDocumento(c.cpfCnpj))}</td>
      <td>${c.tipoPessoa === 'fisica' ? 'Física' : 'Jurídica'}</td>
      <td>${esc(c.telefone || '-')}</td>
      <td>${esc(c.cidade || '-')}</td>
      <td><button class="btn btn-sm btn-info" onclick="editarCliente(${c.id})">Editar</button></td>
    </tr>
  `).join('')
}

function formatarDocumento(doc) {
  if (!doc) return '-'
  if (doc.length === 11) return doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  if (doc.length === 14) return doc.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
  return doc
}

window.abrirFormularioCliente = function () {
  document.getElementById('pessoas').innerHTML = `
    <div style="margin-top:20px; max-width:600px;">
      <button class="btn btn-secondary" onclick="inicializarClientes()">← Voltar</button>
      <h3 style="margin:20px 0;">Nova Pessoa</h3>
      ${formularioClienteHtml()}
      <button type="button" class="btn btn-success" style="margin-top:20px;" onclick="salvarCliente()">Salvar</button>
    </div>
  `
}

function formularioClienteHtml(c = {}) {
  return `
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px;">
      <div>
        <label>Tipo *</label>
        <select id="cliente-tipoPessoa" class="form-control">
          <option value="fisica" ${c.tipoPessoa === 'fisica' ? 'selected' : ''}>Pessoa Física</option>
          <option value="juridica" ${c.tipoPessoa === 'juridica' ? 'selected' : ''}>Pessoa Jurídica</option>
        </select>
      </div>
      <div><label>CPF/CNPJ *</label><input type="text" id="cliente-cpfCnpj" class="form-control" value="${esc(c.cpfCnpj || '')}" placeholder="Somente números"></div>
      <div style="grid-column: span 2;"><label>Nome / Razão Social *</label><input type="text" id="cliente-nome" class="form-control" value="${esc(c.nome || '')}"></div>
      <div><label>Telefone</label><input type="text" id="cliente-telefone" class="form-control" value="${esc(c.telefone || '')}"></div>
      <div><label>Email</label><input type="text" id="cliente-email" class="form-control" value="${esc(c.email || '')}"></div>
      <div><label>Endereço</label><input type="text" id="cliente-endereco" class="form-control" value="${esc(c.endereco || '')}"></div>
      <div><label>Cidade</label><input type="text" id="cliente-cidade" class="form-control" value="${esc(c.cidade || '')}"></div>
    </div>
  `
}

function lerFormularioCliente() {
  return {
    tipoPessoa: document.getElementById('cliente-tipoPessoa').value,
    cpfCnpj: document.getElementById('cliente-cpfCnpj').value.trim(),
    nome: document.getElementById('cliente-nome').value.trim(),
    telefone: document.getElementById('cliente-telefone').value.trim(),
    email: document.getElementById('cliente-email').value.trim(),
    endereco: document.getElementById('cliente-endereco').value.trim(),
    cidade: document.getElementById('cliente-cidade').value.trim(),
  }
}

window.salvarCliente = async function () {
  const body = lerFormularioCliente()
  if (!body.cpfCnpj || !body.nome) {
    alert('CPF/CNPJ e nome são obrigatórios!')
    return
  }

  const res = await apiJson(`${API}/clientes`, { method: 'POST', body: JSON.stringify(body) })
  if (res.ok) {
    alert('Pessoa cadastrada com sucesso!')
    inicializarClientes()
  } else {
    const err = await res.json()
    alert('Erro: ' + (err.erro || 'Falha ao cadastrar'))
  }
}

window.editarCliente = async function (id) {
  const c = await apiDados(`${API}/clientes/${id}`)

  document.getElementById('pessoas').innerHTML = `
    <div style="margin-top:20px; max-width:600px;">
      <button class="btn btn-secondary" onclick="inicializarClientes()">← Voltar</button>
      <h3 style="margin:20px 0;">Editar Pessoa</h3>
      ${formularioClienteHtml(c)}
      <button type="button" class="btn btn-success" style="margin-top:20px;" onclick="atualizarCliente(${c.id})">Salvar Alterações</button>
    </div>
  `
}

window.atualizarCliente = async function (id) {
  const body = lerFormularioCliente()
  const res = await apiJson(`${API}/clientes/${id}`, { method: 'PUT', body: JSON.stringify(body) })
  if (res.ok) {
    alert('Pessoa atualizada com sucesso!')
    inicializarClientes()
  } else {
    const err = await res.json()
    alert('Erro: ' + (err.erro || 'Falha ao atualizar'))
  }
}

// ══════════════════════════════════════════════════════════════════════════
// CONTRATOS DE LOCAÇÃO (aba Produtos → Contratos)
// ══════════════════════════════════════════════════════════════════════════

const STATUS_CONTRATO_LABEL = {
  ativo: { texto: 'Ativo', cor: '#198754' },
  encerrado: { texto: 'Encerrado', cor: '#6c757d' },
  cancelado: { texto: 'Cancelado', cor: '#dc3545' },
}

function badgeStatusContrato(status) {
  const s = STATUS_CONTRATO_LABEL[status] || { texto: status, cor: '#6c757d' }
  return `<span style="background:${s.cor}; color:white; padding:2px 8px; border-radius:12px; font-size:12px;">${esc(s.texto)}</span>`
}

export function inicializarContratos() {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'))
  document.getElementById('contratos').classList.add('active')

  const container = document.getElementById('contratos')
  container.innerHTML = `
    <div class="tab">Contratos</div>
    ${podeGerenciarContratos ? `<button class="btn btn-success" onclick="abrirFormularioContrato()">+ Novo Contrato</button>` : ''}

    <div style="display:flex; gap:16px; margin: 16px 0; max-width:280px;">
      <div style="flex:1;">
        <label style="font-size:12px;">Status</label>
        <select id="filtro-status-contrato" class="form-control" onchange="carregarContratos(1)">
          <option value="">Todos</option>
          <option value="ativo">Ativo</option>
          <option value="encerrado">Encerrado</option>
          <option value="cancelado">Cancelado</option>
        </select>
      </div>
    </div>

    <div class="table-scroll">
      <table class="table-certificados">
        <thead>
          <tr>
            <th>Nº Contrato</th>
            <th>Cliente</th>
            <th>Balsas</th>
            <th>Início</th>
            <th>Fim</th>
            <th>Valor</th>
            <th>Status</th>
            <th class="col-acoes">Ações</th>
          </tr>
        </thead>
        <tbody id="tabela-contratos">
          <tr><td colspan="8" style="text-align:center; color:#999; padding:30px;">Carregando...</td></tr>
        </tbody>
      </table>
    </div>
    <div id="contador-contratos" style="margin-top:12px;"></div>
  `

  carregarContratos()
}

let paginaAtualContratos = 1

window.carregarContratos = async function (pagina = 1) {
  paginaAtualContratos = pagina
  const status = document.getElementById('filtro-status-contrato')?.value || ''
  const params = new URLSearchParams()
  if (status) params.append('status', status)
  params.append('pagina', pagina)

  try {
    const dados = await apiDados(`${API}/contratos?${params}`)
    renderizarTabelaContratos(dados.contratos || [])

    const contador = document.getElementById('contador-contratos')
    if (contador) {
      contador.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span>${dados.total || 0} contratos encontrados</span>
          <div style="display:flex; gap:8px; align-items:center;">
            <button class="btn btn-sm btn-secondary" onclick="carregarContratos(${pagina - 1})" ${pagina <= 1 ? 'disabled' : ''}>← Anterior</button>
            <span>Página ${pagina} de ${dados.totalPaginas || 1}</span>
            <button class="btn btn-sm btn-secondary" onclick="carregarContratos(${pagina + 1})" ${pagina >= (dados.totalPaginas || 1) ? 'disabled' : ''}>Próxima →</button>
          </div>
        </div>
      `
    }
  } catch {
    document.getElementById('tabela-contratos').innerHTML = `
      <tr><td colspan="8" style="text-align:center; color:red; padding:30px;">Erro ao conectar com o servidor</td></tr>
    `
  }
}

function renderizarTabelaContratos(contratos) {
  const tabela = document.getElementById('tabela-contratos')
  const colspan = 8

  if (contratos.length === 0) {
    tabela.innerHTML = `<tr><td colspan="${colspan}" style="text-align:center; color:#999; padding:30px;">Nenhum contrato encontrado</td></tr>`
    return
  }

  tabela.innerHTML = contratos.map(c => {
    // Balsas que estão no contrato agora; contrato finalizado mostra todas as que passaram por ele
    const noContrato = c.balsas.filter(cb => !cb.devolvidaEm)
    const balsasTxt = (noContrato.length > 0 ? noContrato : c.balsas).map(cb => cb.balsa.patrimonio || cb.balsa.numeroSerie).join(', ')
    const inicio = dataPura(c.dataInicio)
    const fim = dataPura(c.dataFim)
    const valor = c.valor ? 'R$ ' + c.valor.toFixed(2) : '-'

    const acoes = `
      <a class="btn btn-sm btn-secondary" href="${urlPdfContrato(c.id)}" target="_blank">PDF</a>
      ${podeGerenciarContratos && c.status === 'ativo' ? `
        <button class="btn btn-sm btn-secondary" onclick="encerrarContrato(${c.id})">Encerrar</button>
        <button class="btn btn-sm btn-danger" onclick="cancelarContrato(${c.id})">Cancelar</button>
      ` : ''}
    `

    return `
      <tr>
        <td><a href="#" onclick="verContrato(${c.id}); return false;" style="color:var(--acento); font-weight:600; text-decoration:none;">${c.numero}.${c.ano}</a></td>
        <td>${esc(c.cliente.nome)}</td>
        <td>${esc(balsasTxt)}</td>
        <td>${inicio}</td>
        <td>${fim} ${avisoVencimentoContrato(c)}</td>
        <td>${valor}</td>
        <td>${badgeStatusContrato(c.status)}</td>
        <td class="col-acoes" style="white-space:nowrap;">${acoes}</td>
      </tr>
    `
  }).join('')
}

// Encerrar/cancelar/devolver são chamados tanto da lista quanto de dentro do
// contrato aberto — atualiza a tela em que o usuário está
function atualizarTelaContrato(id) {
  if (document.getElementById('inicio')?.classList.contains('active')) renderizarContratosVencidos()
  else if (document.getElementById('tabela-contratos')) carregarContratos(paginaAtualContratos)
  else verContrato(id)
}

// Modal de devolução/vistoria: data, estado e observações. Usado na devolução de
// uma balsa só e ao encerrar o contrato (devolução de todas as que restam).
function abrirModalDevolucao({ titulo, texto, botao, onConfirmar }) {
  const modal = document.createElement('div')
  modal.style = `
    position:fixed; inset:0; background:rgba(0,0,0,0.5);
    display:flex; align-items:center; justify-content:center; z-index:9999;
  `
  modal.innerHTML = `
    <div style="background:white; border-radius:8px; padding:24px; width:420px; max-width:92vw;">
      <h5 style="margin-bottom:8px;">${titulo}</h5>
      <p style="font-size:13px; color:#666;">${texto}</p>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div><label>Data da devolução *</label><input type="date" class="form-control" data-campo="data" value="${new Date().toISOString().split('T')[0]}"></div>
        <div>
          <label>Estado *</label>
          <select class="form-control" data-campo="estado">
            <option value="bom">Bom estado</option>
            <option value="avariado">Avariada</option>
          </select>
        </div>
        <div style="grid-column:span 2;"><label>Observações da vistoria</label><textarea class="form-control" rows="3" data-campo="observacoes"></textarea></div>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button class="btn btn-secondary" data-acao="fechar">Voltar</button>
        <button class="btn btn-success" data-acao="confirmar">${botao}</button>
      </div>
    </div>
  `
  const campo = nome => modal.querySelector(`[data-campo="${nome}"]`).value
  modal.querySelector('[data-acao="fechar"]').onclick = () => modal.remove()
  modal.querySelector('[data-acao="confirmar"]').onclick = async () => {
    if (!campo('data')) { alert('Informe a data da devolução!'); return }
    const ok = await onConfirmar({ data: campo('data'), estado: campo('estado'), observacoes: campo('observacoes').trim() })
    if (ok) modal.remove()
  }
  document.body.appendChild(modal)
}

window.encerrarContrato = function (id) {
  abrirModalDevolucao({
    titulo: 'Encerrar contrato',
    texto: 'Encerrar registra a devolução das balsas que ainda estão com o cliente — elas voltam a ficar disponíveis no estoque.',
    botao: 'Encerrar contrato',
    onConfirmar: async devolucao => {
      const res = await apiJson(`${API}/contratos/${id}`, { method: 'PUT', body: JSON.stringify({ status: 'encerrado', devolucao }) })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        alert('Erro ao encerrar contrato: ' + (err.erro || ''))
        return false
      }
      atualizarTelaContrato(id)
      return true
    }
  })
}

window.cancelarContrato = async function (id) {
  if (!confirm('Cancelar este contrato? As balsas vinculadas voltarão a ficar disponíveis.')) return
  const res = await apiJson(`${API}/contratos/${id}`, { method: 'PUT', body: JSON.stringify({ status: 'cancelado' }) })
  if (res.ok) atualizarTelaContrato(id)
  else alert('Erro ao cancelar contrato')
}

// Devolução de uma balsa com o contrato ainda ativo (a última sai pelo "Encerrar")
window.devolverBalsaContrato = function (contratoId, contratoBalsaId) {
  abrirModalDevolucao({
    titulo: 'Registrar devolução da balsa',
    texto: 'A balsa volta a ficar disponível no estoque e o valor dela sai do valor do contrato. Parcelas já geradas não mudam.',
    botao: 'Registrar devolução',
    onConfirmar: async devolucao => {
      const res = await apiJson(`${API}/contratos/${contratoId}/balsas/${contratoBalsaId}/devolucao`, { method: 'POST', body: JSON.stringify(devolucao) })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        alert('Erro ao registrar devolução: ' + (err.erro || ''))
        return false
      }
      verContrato(contratoId)
      return true
    }
  })
}

// Aditivo: inclui uma balsa disponível no contrato ativo
window.incluirBalsaContrato = async function (contratoId) {
  const balsaId = document.getElementById(`aditivo-balsa-${contratoId}`).value
  const valor = document.getElementById(`aditivo-valor-${contratoId}`).value
  if (!balsaId) { alert('Selecione a balsa!'); return }

  const res = await apiJson(`${API}/contratos/${contratoId}/balsas`, {
    method: 'POST',
    body: JSON.stringify({ balsas: [{ balsaId: Number(balsaId), valor: valor || null }] })
  })
  if (res.ok) verContrato(contratoId)
  else {
    const err = await res.json().catch(() => ({}))
    alert('Erro ao incluir balsa: ' + (err.erro || ''))
  }
}

// Documentos do contrato (contrato assinado etc.) — sobem na hora, sem "salvar"
window.anexarDocumentoContrato = async function (contratoId) {
  const titulo = document.getElementById('documento-contrato-titulo').value.trim()
  const arquivo = document.getElementById('documento-contrato-arquivo').files[0]

  if (!titulo) { alert('Informe um título para o documento!'); return }
  if (!arquivo) { alert('Selecione um arquivo!'); return }
  if (arquivo.type !== 'application/pdf' && !arquivo.type.startsWith('image/')) { alert('Só são aceitos arquivos PDF ou imagem.'); return }

  const formData = new FormData()
  formData.append('titulo', titulo)
  formData.append('arquivo', arquivo)
  const res = await apiFetch(`${API}/contratos/${contratoId}/documentos`, { method: 'POST', body: formData })
  if (res.ok) verContrato(contratoId)
  else {
    const err = await res.json().catch(() => ({}))
    alert('Erro ao anexar documento: ' + (err.erro || ''))
  }
}

window.removerDocumentoContrato = async function (id, btn) {
  if (!confirm('Remover este documento? O arquivo será apagado.')) return
  const res = await apiFetch(`${API}/contratos/documentos/${id}`, { method: 'DELETE' })
  if (res.ok) btn.closest('li').remove()
  else alert('Erro ao remover documento')
}

// ===== VISUALIZAÇÃO DO CONTRATO ==============================================
window.verContrato = async function (id) {
  const c = await apiDados(`${API}/contratos/${id}`)

  const podeAlterar = podeGerenciarContratos && c.status === 'ativo'
  const noContrato = c.balsas.filter(cb => !cb.devolvidaEm)
  // Balsas disponíveis pra entrar por aditivo — só busca quando dá pra incluir
  const disponiveis = podeAlterar
    ? await apiDados(`${API}/estoque?finalidade=locacao`, { semAviso: true }).catch(() => [])
    : []
  const tokenLink = encodeURIComponent(localStorage.getItem('ns_token') || '')

  const inicio = dataPura(c.dataInicio)
  const fim = dataPura(c.dataFim)
  const valor = c.valor ? 'R$ ' + c.valor.toFixed(2) : '-'
  const frete = c.frete ? 'R$ ' + c.frete.toFixed(2) : '-'
  const desconto = c.descontoValor
    ? (c.descontoTipo === 'fixo' ? 'R$ ' + c.descontoValor.toFixed(2) : c.descontoValor + '%')
    : '-'

  document.getElementById('contratos').innerHTML = `
    <div style="margin-top:20px; max-width:800px;">
      <button class="btn btn-secondary" onclick="inicializarContratos()">← Voltar</button>

      <div style="display:flex; align-items:center; gap:12px; margin:20px 0;">
        <h3 style="margin:0;">Contrato ${c.numero}.${c.ano}</h3>
        ${badgeStatusContrato(c.status)}
        <a class="btn btn-secondary" style="margin-left:auto;" href="${urlPdfContrato(c.id)}" target="_blank">📄 PDF</a>
      </div>
      ${c.renovadoDe ? `<div style="margin:-10px 0 16px; font-size:13px; color:#666;">Renovação do contrato <a href="#" onclick="verContrato(${c.renovadoDe.id}); return false;">${c.renovadoDe.numero}.${c.renovadoDe.ano}</a></div>` : ''}
      ${(c.renovacoes || []).map(r => `<div style="margin:-10px 0 16px; font-size:13px; color:#666;">Renovado no contrato <a href="#" onclick="verContrato(${r.id}); return false;">${r.numero}.${r.ano}</a></div>`).join('')}

      <div style="background:white; border-radius:6px; padding:16px; box-shadow:0 2px 6px rgba(0,0,0,0.06); margin-bottom:16px;">
        <div style="font-weight:700; color:var(--acento); margin-bottom:10px;">Cliente</div>
        <div><strong>${esc(c.cliente.nome)}</strong></div>
        <div style="color:#666; font-size:13px;">${esc(formatarDocumento(c.cliente.cpfCnpj))}</div>
        ${c.cliente.telefone ? `<div style="color:#666; font-size:13px;">Tel: ${esc(c.cliente.telefone)}</div>` : ''}
        ${c.cliente.email ? `<div style="color:#666; font-size:13px;">${esc(c.cliente.email)}</div>` : ''}
      </div>

      <div style="background:white; border-radius:6px; padding:16px; box-shadow:0 2px 6px rgba(0,0,0,0.06); margin-bottom:16px;">
        <div style="font-weight:700; color:var(--acento); margin-bottom:10px;">Balsas Locadas</div>
        <ul style="list-style:none; padding:0; margin:0;">
          ${c.balsas.map(cb => `
            <li style="padding:6px 0; border-bottom:1px solid #eee; font-size:13px; display:flex; justify-content:space-between; align-items:center; gap:12px; ${cb.devolvidaEm ? 'color:#888;' : ''}">
              <span>
                <strong>${cb.balsa.patrimonio ? esc(cb.balsa.patrimonio) + ' · ' : ''}${esc(cb.balsa.numeroSerie)}</strong> — ${esc(cb.balsa.fabricante)} ${esc(cb.balsa.modelo)}, capacidade ${esc(cb.balsa.capacidade)}
                ${cb.aditivo ? `<span style="background:#e7f1ff; color:#0d6efd; padding:1px 6px; border-radius:10px; font-size:11px;">Aditivo ${cb.aditivo}</span>` : ''}
                ${cb.devolvidaEm ? `<br><small>${cb.estadoDevolucao
                  ? `Devolvida em ${dataPura(cb.devolvidaEm)} — ${ESTADO_DEVOLUCAO_LABEL[cb.estadoDevolucao] || esc(cb.estadoDevolucao)}`
                  : c.status === 'cancelado'
                    ? `Liberada em ${dataPura(cb.devolvidaEm)} (contrato cancelado, sem vistoria)`
                    : `Saiu em ${dataPura(cb.devolvidaEm)} sem vistoria`}${cb.observacoesDevolucao ? ' — ' + esc(cb.observacoesDevolucao) : ''}</small>` : ''}
              </span>
              <span style="display:flex; align-items:center; gap:8px; white-space:nowrap;">
                <strong>${cb.valor ? 'R$ ' + cb.valor.toFixed(2) : '-'}</strong>
                ${podeAlterar && !cb.devolvidaEm && noContrato.length > 1
                  ? `<button class="btn btn-sm btn-outline-secondary" onclick="devolverBalsaContrato(${c.id}, ${cb.id})">Registrar devolução</button>`
                  : ''}
              </span>
            </li>
          `).join('')}
        </ul>

        ${podeAlterar ? `
          <div style="margin-top:14px; padding-top:12px; border-top:1px dashed #ddd;">
            <div style="font-size:13px; font-weight:600; margin-bottom:6px;">Incluir balsa (aditivo)</div>
            <div style="display:flex; gap:8px; align-items:end; flex-wrap:wrap;">
              <div style="flex:1; min-width:240px;">
                <label style="font-size:12px;">Balsa disponível</label>
                <select id="aditivo-balsa-${c.id}" class="form-control form-control-sm">
                  <option value="">Selecione...</option>
                  ${disponiveis.map(b => `<option value="${b.id}">${b.patrimonio ? esc(b.patrimonio) + ' · ' : ''}${esc(b.numeroSerie)} — ${esc(b.fabricante)} ${esc(b.modelo)}, capacidade ${esc(b.capacidade)}${b.condicao === 'a_inspecionar' ? ' (a inspecionar)' : ''}</option>`).join('')}
                </select>
              </div>
              <div>
                <label style="font-size:12px;">Valor</label>
                <input type="number" step="0.01" min="0" id="aditivo-valor-${c.id}" class="form-control form-control-sm" style="width:130px;">
              </div>
              <button class="btn btn-sm btn-primary" onclick="incluirBalsaContrato(${c.id})">Incluir</button>
            </div>
            <small style="color:#999;">Entra como um novo aditivo e soma no valor do contrato. Parcelas já geradas não mudam.</small>
          </div>
        ` : ''}
      </div>

      <div style="background:white; border-radius:6px; padding:16px; box-shadow:0 2px 6px rgba(0,0,0,0.06); margin-bottom:16px;">
        <div style="font-weight:700; color:var(--acento); margin-bottom:10px;">Condições</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:13px;">
          <div><span style="color:#999;">Início</span><br><strong>${inicio}</strong></div>
          <div><span style="color:#999;">Fim</span><br><strong>${fim}</strong> ${avisoVencimentoContrato(c)}</div>
          <div><span style="color:#999;">Frete</span><br><strong>${frete}</strong></div>
          <div><span style="color:#999;">Desconto</span><br><strong>${desconto}</strong></div>
          <div><span style="color:#999;">Valor</span><br><strong>${valor}</strong></div>
          <div><span style="color:#999;">Forma Pagto</span><br><strong>${esc(c.formaPagamento || '-')}</strong></div>
          <div style="grid-column:span 2;"><span style="color:#999;">Condições Pagto</span><br><strong>${esc(c.condicoesPagto || '-')}</strong></div>
        </div>
      </div>

      ${c.observacoes ? `
        <div style="background:white; border-radius:6px; padding:16px; box-shadow:0 2px 6px rgba(0,0,0,0.06); margin-bottom:16px;">
          <div style="font-weight:700; color:var(--acento); margin-bottom:8px;">Observações</div>
          <div style="font-size:13px; color:#444;">${esc(c.observacoes)}</div>
        </div>
      ` : ''}

      <div style="background:white; border-radius:6px; padding:16px; box-shadow:0 2px 6px rgba(0,0,0,0.06); margin-bottom:16px;">
        <div style="font-weight:700; color:var(--acento); margin-bottom:10px;">Documentos <small style="color:#999; font-weight:400;">(contrato assinado, aditivos, comprovantes)</small></div>
        <ul style="padding:0; list-style:none; margin-bottom:12px;">
          ${(c.documentos || []).length > 0
            ? c.documentos.map(d => `
                <li style="padding:6px 0; border-bottom:1px solid #eee; display:flex; justify-content:space-between; align-items:center; font-size:13px;">
                  <a href="${API}/contratos/documentos/${d.id}/arquivo?token=${tokenLink}" target="_blank">📄 ${esc(d.titulo)}</a>
                  ${podeGerenciarContratos ? `<button class="btn btn-sm btn-danger" onclick="removerDocumentoContrato(${d.id}, this)">✕</button>` : ''}
                </li>
              `).join('')
            : '<li style="color:#999; padding:6px 0; font-size:13px;">Nenhum documento</li>'}
        </ul>
        ${podeGerenciarContratos ? `
          <div style="display:grid; grid-template-columns: 1fr 1fr auto; gap:12px; align-items:end;">
            <div>
              <label style="font-size:12px;">Título</label>
              <input type="text" id="documento-contrato-titulo" class="form-control form-control-sm" placeholder="Ex.: Contrato assinado">
            </div>
            <div>
              <label style="font-size:12px;">Arquivo (PDF ou imagem)</label>
              <input type="file" id="documento-contrato-arquivo" class="form-control form-control-sm" accept="application/pdf,image/*">
            </div>
            <button type="button" class="btn btn-sm btn-secondary" onclick="anexarDocumentoContrato(${c.id})">Anexar</button>
          </div>
        ` : ''}
      </div>

      ${podeGerenciarContratos && c.status === 'ativo' ? `
        <div style="background:white; border-radius:6px; padding:16px; box-shadow:0 2px 6px rgba(0,0,0,0.06); margin-bottom:16px;">
          <div style="font-weight:700; color:var(--acento); margin-bottom:10px;">Renovar Contrato</div>
          <div style="font-size:13px; color:#666; margin-bottom:10px;">Cria um contrato novo idêntico (mesmo cliente, balsas e condições) com novas datas; este fica encerrado e as balsas seguem com o cliente.</div>
          <button class="btn btn-sm btn-primary" onclick="abrirRenovacaoContrato(${esc(JSON.stringify(dadosRenovacao(c)))})">Renovar (novo contrato)</button>

          <div style="margin-top:14px; padding-top:12px; border-top:1px dashed #ddd;">
            <div style="font-size:13px; font-weight:600; margin-bottom:6px;">Prorrogar / corrigir a data de fim deste contrato</div>
            <div style="display:flex; gap:8px; align-items:end;">
              <div>
                <label style="font-size:12px;">Data de fim</label>
                <input type="date" id="renovar-dataFim-${c.id}" class="form-control form-control-sm" value="${c.dataFim ? c.dataFim.split('T')[0] : ''}">
              </div>
              <button class="btn btn-sm btn-outline-secondary" onclick="renovarContrato(${c.id})">Salvar data</button>
            </div>
          </div>
        </div>
      ` : ''}

      ${podeGerenciarContratos && c.status === 'ativo' ? `
        <div style="display:flex; gap:8px;">
          <button class="btn btn-secondary" onclick="encerrarContrato(${c.id})">Encerrar Contrato</button>
          <button class="btn btn-danger" onclick="cancelarContrato(${c.id})">Cancelar Contrato</button>
        </div>
      ` : ''}
    </div>
  `
}

// Prorroga/corrige a dataFim do próprio contrato (a renovação de verdade, que cria
// contrato novo, é abrirRenovacaoContrato)
window.renovarContrato = async function (id) {
  const novaData = document.getElementById(`renovar-dataFim-${id}`).value
  if (!novaData) {
    alert('Escolha a nova data de fim!')
    return
  }

  const res = await apiJson(`${API}/contratos/${id}`, { method: 'PUT', body: JSON.stringify({ dataFim: novaData }) })

  if (res.ok) {
    alert('Data de fim atualizada!')
    verContrato(id)
  } else {
    const err = await res.json()
    alert('Erro ao renovar contrato: ' + (err.erro || ''))
  }
}

// ===== RENOVAÇÃO (contrato novo idêntico) ======================================
// Só o que o modal precisa — vai no onclick como JSON
function dadosRenovacao(c) {
  return {
    id: c.id, numero: c.numero, ano: c.ano, cliente: c.cliente?.nome,
    dataFim: c.dataFim, frete: c.frete, valor: c.valor
  }
}

// 'YYYY-MM-DD' de uma data pura somando `dias`
function isoDataMais(data, dias) {
  const d = data ? new Date(data) : new Date()
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + dias)).toISOString().split('T')[0]
}

window.abrirRenovacaoContrato = function (c) {
  // Sugere o novo começando no dia seguinte ao fim do antigo; o fim o usuário escolhe
  const inicioSugerido = c.dataFim ? isoDataMais(c.dataFim, 1) : isoDataMais(null, 0)
  const modal = document.createElement('div')
  modal.style = `
    position:fixed; inset:0; background:rgba(0,0,0,0.5);
    display:flex; align-items:center; justify-content:center; z-index:9999;
  `
  modal.innerHTML = `
    <div style="background:white; border-radius:8px; padding:24px; width:460px; max-width:92vw;">
      <h5 style="margin-bottom:8px;">Renovar contrato ${c.numero}.${c.ano}</h5>
      <p style="font-size:13px; color:#666;">${esc(c.cliente || '')} — cria um contrato novo com o mesmo cliente, balsas, valores e condições. Este fica encerrado; as balsas continuam locadas.</p>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div><label>Início *</label><input type="date" class="form-control" data-campo="dataInicio" value="${inicioSugerido}"></div>
        <div><label>Fim *</label><input type="date" class="form-control" data-campo="dataFim"></div>
        <div><label>Frete <small style="color:#999;">(as balsas já estão no cliente)</small></label><input type="number" step="0.01" min="0" class="form-control" data-campo="frete" value="${c.frete || ''}"></div>
        <div><label>Vencimento da 1ª parcela${c.valor ? ' *' : ''}</label><input type="date" class="form-control" data-campo="dataVencimento" value="${c.valor ? inicioSugerido : ''}"></div>
      </div>
      <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
        <button class="btn btn-secondary" data-acao="fechar">Voltar</button>
        <button class="btn btn-primary" data-acao="confirmar">Renovar</button>
      </div>
    </div>
  `
  const campo = nome => modal.querySelector(`[data-campo="${nome}"]`).value
  modal.querySelector('[data-acao="fechar"]').onclick = () => modal.remove()
  modal.querySelector('[data-acao="confirmar"]').onclick = async (e) => {
    const body = { dataInicio: campo('dataInicio'), dataFim: campo('dataFim'), frete: campo('frete') || null, dataVencimento: campo('dataVencimento') || null }
    if (!body.dataInicio || !body.dataFim) { alert('Informe as datas de início e de fim do novo contrato!'); return }
    if (body.dataFim < body.dataInicio) { alert('A data de fim não pode ser anterior à data de início!'); return }
    if (c.valor && !body.dataVencimento) { alert('Informe o vencimento da 1ª parcela!'); return }

    e.target.disabled = true
    const res = await apiJson(`${API}/contratos/${c.id}/renovar`, { method: 'POST', body: JSON.stringify(body) })
    e.target.disabled = false
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      alert('Erro ao renovar contrato: ' + (err.erro || ''))
      return
    }
    const novo = await res.json()
    modal.remove()
    alert(`Contrato renovado — novo contrato ${novo.numero}.${novo.ano}`)
    if (document.getElementById('inicio')?.classList.contains('active')) renderizarContratosVencidos()
    else verContrato(novo.id)
  }
  document.body.appendChild(modal)
}

// ===== FORMULÁRIO — NOVO CONTRATO =============================================
let balsasDisponiveisCache = []
let clienteSelecionadoId = null
let balsaValoresSelecionados = new Map() // balsaId -> valor individual (string)

function renderizarListaBalsasContrato(lista) {
  const container = document.getElementById('lista-balsas-contrato')
  if (!container) return

  if (lista.length === 0) {
    container.innerHTML = '<div style="color:#999; padding:8px;">Nenhuma balsa encontrada</div>'
    return
  }

  container.innerHTML = lista.map(b => {
    const marcado = balsaValoresSelecionados.has(b.id)
    return `
      <div style="display:flex; align-items:center; gap:8px; padding:6px 0;">
        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; flex:1;">
          <input type="checkbox" value="${b.id}" class="checkbox-balsa-contrato"
            ${marcado ? 'checked' : ''}
            onchange="toggleBalsaSelecionada(${b.id}, this.checked)">
          <span>${b.patrimonio ? esc(b.patrimonio) + ' · ' : ''}${esc(b.numeroSerie)} — ${esc(b.fabricante)} ${esc(b.modelo)}, capacidade ${esc(b.capacidade)}${b.condicao === 'a_inspecionar' ? ' <small style="color:#fd7e14;">(a inspecionar)</small>' : ''}</span>
        </label>
        <input type="number" step="0.01" min="0" placeholder="Valor" class="form-control form-control-sm"
          style="width:130px;" value="${balsaValoresSelecionados.get(b.id) || ''}" ${marcado ? '' : 'disabled'}
          oninput="atualizarValorBalsaContrato(${b.id}, this.value)">
      </div>
    `
  }).join('')
}

window.toggleBalsaSelecionada = function (id, marcado) {
  if (marcado) balsaValoresSelecionados.set(id, balsaValoresSelecionados.get(id) || '')
  else balsaValoresSelecionados.delete(id)
  filtrarBalsasContrato()
  recalcularValorContrato()
}

window.atualizarValorBalsaContrato = function (id, valor) {
  balsaValoresSelecionados.set(id, valor)
  recalcularValorContrato()
}

// Soma os valores das balsas selecionadas + frete - desconto. O campo "Valor" continua
// editável manualmente — ele só é sobrescrito quando algum desses componentes muda.
window.recalcularValorContrato = function () {
  const campoValor = document.getElementById('contrato-valor')
  if (!campoValor) return

  const somaBalsas = Array.from(balsaValoresSelecionados.values())
    .reduce((acc, v) => acc + (parseFloat(v) || 0), 0)
  const frete = parseFloat(document.getElementById('contrato-frete')?.value) || 0
  const descTipo = document.getElementById('contrato-descontoTipo')?.value
  const descValor = parseFloat(document.getElementById('contrato-descontoValor')?.value) || 0

  // Desconto incide só sobre as balsas — o frete entra por fora, sem desconto
  const descontoBruto = descTipo === 'fixo' ? descValor : somaBalsas * (descValor / 100)
  const descontoAplicado = Math.min(descontoBruto, somaBalsas)

  campoValor.value = (somaBalsas - descontoAplicado + frete).toFixed(2)
}

window.filtrarBalsasContrato = function () {
  const serie = (document.getElementById('filtro-balsa-contrato-serie')?.value || '').trim().toLowerCase()
  const fabricante = (document.getElementById('filtro-balsa-contrato-fabricante')?.value || '').trim().toLowerCase()
  const capacidadeStr = document.getElementById('filtro-balsa-contrato-capacidade')?.value
  const capacidade = capacidadeStr ? Number(capacidadeStr) : null

  let filtradas = [...balsasDisponiveisCache]
  if (serie) filtradas = filtradas.filter(b => b.numeroSerie.toLowerCase().includes(serie))
  if (fabricante) filtradas = filtradas.filter(b => b.fabricante.toLowerCase().includes(fabricante))
  if (capacidade !== null) filtradas = filtradas.filter(b => b.capacidade === capacidade)

  renderizarListaBalsasContrato(filtradas)
}

window.abrirFormularioContrato = async function () {
  clienteSelecionadoId = null
  balsaValoresSelecionados = new Map()
  balsasDisponiveisCache = await apiDados(`${API}/estoque?finalidade=locacao`)

  document.getElementById('contratos').innerHTML = `
    <div style="margin-top:20px;">
      <button class="btn btn-secondary" onclick="inicializarContratos()">← Voltar</button>
      <h3 style="margin:20px 0;">Novo Contrato de Locação</h3>

      <div style="position:relative; margin-bottom:16px;">
        <label>Cliente * <small style="color:#999;">(busca por nome ou CPF/CNPJ — se não achar, preencha os dados abaixo para cadastrar um novo)</small></label>
        <input type="text" id="contrato-cliente-busca" class="form-control"
          placeholder="Digite nome ou CPF/CNPJ..."
          oninput="buscarClienteContrato(this.value)" autocomplete="off">
        <div id="sugestoes-cliente" style="position:absolute; background:white; border:1px solid #ccc; border-radius:4px; width:100%; z-index:999; display:none; top:100%;"></div>
      </div>

      <div id="dados-cliente-novo" style="display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:16px;">
        <div>
          <label>Tipo</label>
          <select id="contrato-cliente-tipoPessoa" class="form-control">
            <option value="fisica">Pessoa Física</option>
            <option value="juridica">Pessoa Jurídica</option>
          </select>
        </div>
        <div><label>CPF/CNPJ</label><input type="text" id="contrato-cliente-cpfCnpj" class="form-control" placeholder="Somente números"></div>
        <div style="grid-column:span 2;"><label>Nome / Razão Social</label><input type="text" id="contrato-cliente-nome" class="form-control"></div>
        <div><label>Telefone</label><input type="text" id="contrato-cliente-telefone" class="form-control"></div>
        <div><label>Email</label><input type="text" id="contrato-cliente-email" class="form-control"></div>
      </div>

      <h5 style="margin: 20px 0 10px;">Balsas Disponíveis <small style="color:#999; font-weight:400;">(marque as balsas e informe o valor individual de cada uma)</small></h5>

      <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 8px;">
        <div>
          <label style="font-size:12px;">Nº Série</label>
          <input type="text" id="filtro-balsa-contrato-serie" class="form-control form-control-sm" oninput="filtrarBalsasContrato()">
        </div>
        <div>
          <label style="font-size:12px;">Fabricante</label>
          <input type="text" id="filtro-balsa-contrato-fabricante" class="form-control form-control-sm" oninput="filtrarBalsasContrato()">
        </div>
        <div>
          <label style="font-size:12px;">Capacidade</label>
          <input type="number" id="filtro-balsa-contrato-capacidade" class="form-control form-control-sm" oninput="filtrarBalsasContrato()">
        </div>
      </div>

      <div id="lista-balsas-contrato" style="max-height:200px; overflow-y:auto; border:1px solid #ddd; border-radius:4px; padding:8px; margin-bottom:16px;">
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px;">
        <div><label>Data Início *</label><input type="date" id="contrato-dataInicio" class="form-control" value="${new Date().toISOString().split('T')[0]}"></div>
        <div><label>Data Fim *</label><input type="date" id="contrato-dataFim" class="form-control"></div>
        <div><label>Frete</label><input type="number" id="contrato-frete" class="form-control" step="0.01" min="0" oninput="recalcularValorContrato()"></div>
        <div>
          <label>Desconto</label>
          <div style="display:flex; gap:8px;">
            <select id="contrato-descontoTipo" class="form-control" style="max-width:90px;" onchange="recalcularValorContrato()">
              <option value="percentual">%</option>
              <option value="fixo">R$</option>
            </select>
            <input type="number" id="contrato-descontoValor" class="form-control" step="0.01" min="0" oninput="recalcularValorContrato()">
          </div>
        </div>
        <div><label>Valor <small style="color:#999;">(soma das balsas + frete - desconto — pode ser ajustado manualmente)</small></label><input type="number" id="contrato-valor" class="form-control" step="0.01"></div>
        <div><label>Periodicidade</label>
          <select id="contrato-periodicidade" class="form-control">
            <option value="unico">Pagamento único</option>
            <option value="mensal">Mensal</option>
          </select>
        </div>
        <div><label>Data de Vencimento <small style="color:#999;">(obrigatório se houver valor)</small></label><input type="date" id="contrato-dataVencimento" class="form-control"></div>
        <div><label>Forma de Pagamento</label><input type="text" id="contrato-formaPagamento" class="form-control"></div>
        <div style="grid-column:span 2;"><label>Condições de Pagamento</label><input type="text" id="contrato-condicoesPagto" class="form-control"></div>
      </div>

      <div style="margin-top:16px;">
        <label>Observações</label>
        <textarea id="contrato-observacoes" class="form-control" rows="3"></textarea>
      </div>

      <button type="button" class="btn btn-success" style="margin-top:20px;" onclick="salvarContrato()">Salvar Contrato</button>
    </div>
  `

  renderizarListaBalsasContrato(balsasDisponiveisCache)
}

window.buscarClienteContrato = async function (q) {
  const div = document.getElementById('sugestoes-cliente')
  clienteSelecionadoId = null

  if (q.length < 2) {
    div.style.display = 'none'
    return
  }

  const results = await apiDados(`${API}/clientes/buscar?q=${encodeURIComponent(q)}`)

  if (results.length === 0) {
    div.style.display = 'none'
    return
  }

  div.style.display = 'block'
  div.innerHTML = results.map(c => `
    <div onclick="selecionarClienteContrato(${esc(JSON.stringify(c))})"
      style="padding: 8px 12px; cursor:pointer; border-bottom: 1px solid #eee;"
      onmouseover="this.style.background='#f5f5f5'"
      onmouseout="this.style.background='white'">
      <strong>${esc(c.nome)}</strong>
      <span style="color:#999; font-size:12px; margin-left:8px;">${esc(formatarDocumento(c.cpfCnpj))}</span>
    </div>
  `).join('')
}

window.selecionarClienteContrato = function (c) {
  clienteSelecionadoId = c.id
  document.getElementById('contrato-cliente-busca').value = c.nome
  document.getElementById('contrato-cliente-tipoPessoa').value = c.tipoPessoa
  document.getElementById('contrato-cliente-cpfCnpj').value = c.cpfCnpj
  document.getElementById('contrato-cliente-nome').value = c.nome
  document.getElementById('contrato-cliente-telefone').value = c.telefone || ''
  document.getElementById('contrato-cliente-email').value = c.email || ''
  document.getElementById('sugestoes-cliente').style.display = 'none'
}

document.addEventListener('click', (e) => {
  const div = document.getElementById('sugestoes-cliente')
  if (div && !div.contains(e.target) && e.target.id !== 'contrato-cliente-busca') {
    div.style.display = 'none'
  }
})

window.salvarContrato = async function () {
  const balsas = Array.from(balsaValoresSelecionados, ([balsaId, valor]) => ({ balsaId, valor: valor || null }))

  if (balsas.length === 0) {
    alert('Selecione ao menos uma balsa!')
    return
  }

  const dataInicio = document.getElementById('contrato-dataInicio').value
  if (!dataInicio) {
    alert('Data de início é obrigatória!')
    return
  }

  const dataFimInformada = document.getElementById('contrato-dataFim').value
  if (!dataFimInformada) {
    alert('Data de fim do contrato é obrigatória!')
    return
  }
  if (dataFimInformada < dataInicio) {
    alert('A data de fim não pode ser anterior à data de início!')
    return
  }

  let clienteId = clienteSelecionadoId

  if (!clienteId) {
    const cpfCnpj = document.getElementById('contrato-cliente-cpfCnpj').value.trim()
    const nome = document.getElementById('contrato-cliente-nome').value.trim()

    if (!cpfCnpj || !nome) {
      alert('Selecione um cliente existente ou preencha CPF/CNPJ e nome para cadastrar um novo.')
      return
    }

    const novoCliente = await apiJson(`${API}/clientes`, {
      method: 'POST',
      body: JSON.stringify({
        tipoPessoa: document.getElementById('contrato-cliente-tipoPessoa').value,
        cpfCnpj,
        nome,
        telefone: document.getElementById('contrato-cliente-telefone').value.trim(),
        email: document.getElementById('contrato-cliente-email').value.trim(),
      })
    }).then(r => r.json())

    if (!novoCliente.id) {
      alert('Erro ao cadastrar cliente: ' + (novoCliente.erro || ''))
      return
    }
    clienteId = novoCliente.id
  }

  const valorPreenchido = document.getElementById('contrato-valor').value
  const dataVencimentoPreenchida = document.getElementById('contrato-dataVencimento').value

  if (valorPreenchido && !dataVencimentoPreenchida) {
    alert('Data de vencimento é obrigatória quando há valor definido!')
    return
  }

  const body = {
    clienteId,
    balsas,
    dataInicio,
    dataFim: dataFimInformada,
    valor: valorPreenchido || null,
    frete: document.getElementById('contrato-frete').value || null,
    descontoTipo: document.getElementById('contrato-descontoTipo').value,
    descontoValor: document.getElementById('contrato-descontoValor').value || null,
    periodicidadePagamento: document.getElementById('contrato-periodicidade').value,
    dataVencimento: dataVencimentoPreenchida || null,
    formaPagamento: document.getElementById('contrato-formaPagamento').value,
    condicoesPagto: document.getElementById('contrato-condicoesPagto').value,
    observacoes: document.getElementById('contrato-observacoes').value,
  }

  const res = await apiJson(`${API}/contratos`, { method: 'POST', body: JSON.stringify(body) })

  if (res.ok) {
    alert('Contrato criado com sucesso!')
    inicializarContratos()
  } else {
    const err = await res.json()
    alert('Erro ao criar contrato: ' + (err.erro || ''))
  }
}

// ══════════════════════════════════════════════════════════════════════════
// DASHBOARD DE CONTRATOS — Tela Início
// ══════════════════════════════════════════════════════════════════════════

export async function renderizarDashboardContratos() {
  const container = document.getElementById('inicio')
  if (!container) return

  renderizarContratosVencidos()

  // Contratos de balsa só aparecem pro admin (Financeiro fica de fora explicitamente;
  // Usuário/Gerente/Técnico nem têm acesso à tela de Contratos)
  if (perfil !== 'admin') {
    document.getElementById('painel-contratos-inicio')?.remove()
    return
  }

  let painel = document.getElementById('painel-contratos-inicio')
  if (!painel) {
    painel = document.createElement('div')
    painel.id = 'painel-contratos-inicio'
    painel.style = 'margin-top:20px;'
    container.appendChild(painel)
  }

  painel.innerHTML = `<div style="color:#999; padding:12px;">Carregando resumo de contratos...</div>`

  try {
    const d = await apiDados(`${API}/contratos/dashboard`, { semAviso: true })

    painel.innerHTML = `
      <h5 style="margin-bottom:12px;">Contratos</h5>
      <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:16px;">
        <div style="background:white; border-radius:6px; padding:16px; box-shadow:0 2px 6px rgba(0,0,0,0.06);">
          <div style="color:#999; font-size:12px;">Ativos</div>
          <div style="font-size:20px; font-weight:700;">${d.total}</div>
        </div>
        <div style="background:white; border-radius:6px; padding:16px; box-shadow:0 2px 6px rgba(0,0,0,0.06);">
          <div style="color:#999; font-size:12px;">Em Dia</div>
          <div style="font-size:20px; font-weight:700; color:#198754;">${d.emDia}</div>
        </div>
        <div style="background:white; border-radius:6px; padding:16px; box-shadow:0 2px 6px rgba(0,0,0,0.06);">
          <div style="color:#999; font-size:12px;">Atrasados</div>
          <div style="font-size:20px; font-weight:700; color:#dc3545;">${d.atrasados}</div>
        </div>
        <div style="background:white; border-radius:6px; padding:16px; box-shadow:0 2px 6px rgba(0,0,0,0.06);">
          <div style="color:#999; font-size:12px;">Vencendo em Breve <small>(30 dias)</small></div>
          <div style="font-size:20px; font-weight:700; color:#fd7e14;">${d.vencendoEmBreve}</div>
        </div>
      </div>
    `
  } catch {
    painel.innerHTML = ''
  }
}

// ── Aviso de contratos vencidos (tela Início, admin e gerente) ─────────────────
// Contrato ativo com fim já passado: encerrar (devolução com vistoria) ou renovar
// (contrato novo) direto daqui. Some sozinho quando não há nenhum vencido.
async function renderizarContratosVencidos() {
  const container = document.getElementById('inicio')
  if (!container) return
  if (!['admin', 'gerente'].includes(perfil)) {
    document.getElementById('painel-contratos-vencidos')?.remove()
    return
  }

  let vencidos
  try {
    vencidos = await apiDados(`${API}/contratos/vencidos`, { semAviso: true })
  } catch {
    return
  }

  let painel = document.getElementById('painel-contratos-vencidos')
  if (vencidos.length === 0) {
    painel?.remove()
    return
  }
  if (!painel) {
    painel = document.createElement('div')
    painel.id = 'painel-contratos-vencidos'
    painel.style = 'margin-top:20px;'
    // Logo abaixo do título da tela, antes dos outros painéis — é o que pede ação
    const intro = container.querySelector('p')
    if (intro) intro.after(painel)
    else container.prepend(painel)
  }

  const agora = new Date()
  const hoje = Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate())

  painel.innerHTML = `
    <div style="background:#fff5f5; border:1px solid #f1aeb5; border-left:4px solid #dc3545; border-radius:6px; padding:16px;">
      <h5 style="margin:0 0 4px; color:#b02a37;">⚠️ ${vencidos.length === 1 ? '1 contrato de locação vencido' : `${vencidos.length} contratos de locação vencidos`}</h5>
      <div style="font-size:13px; color:#666; margin-bottom:12px;">Encerre (registra a devolução das balsas) ou renove (cria um contrato novo idêntico com nova data de fim).</div>
      ${vencidos.map(c => {
        const dias = Math.round((hoje - new Date(c.dataFim).getTime()) / 86400000)
        const balsas = c.balsas.map(cb => cb.balsa.patrimonio || cb.balsa.numeroSerie).join(', ')
        return `
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; padding:8px 0; border-top:1px solid #f5c2c7;">
            <div style="font-size:13px;">
              <strong>Contrato ${c.numero}.${c.ano}</strong> — ${esc(c.cliente.nome)}<br>
              <span style="color:#b02a37;">Venceu em ${dataPura(c.dataFim)} (há ${dias} dia${dias === 1 ? '' : 's'})</span>
              ${balsas ? `<span style="color:#888;"> · Balsas: ${esc(balsas)}</span>` : ''}
            </div>
            <div style="display:flex; gap:6px;">
              <button class="btn btn-sm btn-secondary" onclick="encerrarContrato(${c.id})">Encerrar</button>
              <button class="btn btn-sm btn-primary" onclick="abrirRenovacaoContrato(${esc(JSON.stringify(dadosRenovacao(c)))})">Renovar</button>
            </div>
          </div>
        `
      }).join('')}
    </div>
  `
}

// Expostas em window para funcionar em onclick inline (ex: botões "Voltar")
window.inicializarContratos = inicializarContratos
window.inicializarClientes = inicializarClientes