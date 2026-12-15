import { esc } from './html.js'
import { API, apiJson, apiDados } from './api.js'

// ══════════════════════════════════════════════════════════════════════════
// EMPRESAS DO GRUPO (aba Cadastros → Empresas, só admin)
// Os dados daqui saem no cabeçalho do PDF da OC — empresa sem endereço/CNPJ
// gera OC com o cabeçalho em branco.
// ══════════════════════════════════════════════════════════════════════════

const CAMPOS = [
  { campo: 'nome', rotulo: 'Razão social', obrigatorio: true, largo: true },
  { campo: 'endereco', rotulo: 'Endereço', obrigatorio: true, largo: true, dica: 'Rua, número, bairro' },
  { campo: 'cidade', rotulo: 'Cidade', obrigatorio: true, dica: 'Ex: SALVADOR-BA' },
  { campo: 'cep', rotulo: 'CEP', obrigatorio: true },
  { campo: 'cnpj', rotulo: 'CNPJ', obrigatorio: true },
  { campo: 'inscEstadual', rotulo: 'Inscrição estadual' },
  { campo: 'telefone', rotulo: 'Telefone' },
  { campo: 'email', rotulo: 'E-mail' }
]

const incompleta = e => CAMPOS.some(c => c.obrigatorio && !e[c.campo])

export async function inicializarEmpresas() {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'))
  const container = document.getElementById('empresas')
  container.classList.add('active')
  container.innerHTML = `
    <div class="tab">Empresas</div>
    <p style="color:#666; margin:8px 0 16px;">Dados que aparecem no cabeçalho das ordens de compra.</p>
    <button class="btn btn-success" onclick="novaEmpresa()">+ Nova empresa</button>
    <div class="table-scroll">
      <table class="table-certificados">
        <thead>
          <tr><th>Sigla</th><th>Razão social</th><th>Cidade</th><th>CNPJ</th><th>Cadastro</th><th class="col-acoes">Ações</th></tr>
        </thead>
        <tbody id="tabela-empresas">
          <tr><td colspan="6" style="text-align:center; color:#999; padding:30px;">Carregando...</td></tr>
        </tbody>
      </table>
    </div>
  `

  const empresas = await apiDados(`${API}/empresas`)
  document.getElementById('tabela-empresas').innerHTML = empresas.map(e => `
    <tr>
      <td>${esc(e.sigla)}</td>
      <td style="cursor:pointer;" onclick="editarEmpresa(${e.id})">${esc(e.nome)}</td>
      <td>${esc(e.cidade || '-')}</td>
      <td>${esc(e.cnpj || '-')}</td>
      <td>${incompleta(e)
        ? '<span style="color:#dc3545; font-weight:600;">Incompleto — sai em branco na OC</span>'
        : '<span style="color:#28a745;">Completo</span>'}</td>
      <td class="col-acoes"><button class="btn btn-sm btn-info" onclick="editarEmpresa(${e.id})">Editar</button></td>
    </tr>
  `).join('')
}

window.inicializarEmpresas = inicializarEmpresas

// Empresa nova (sem id) escolhe a sigla; depois ela fica fixa, porque vai no número das OCs/SCs
function formularioEmpresa(e) {
  const nova = !e.id
  document.getElementById('empresas').innerHTML = `
    <div style="margin-top:20px; max-width:600px;">
      <button class="btn btn-secondary" onclick="inicializarEmpresas()">← Voltar</button>
      <h3 style="margin:20px 0 4px;">${nova ? 'Nova empresa' : esc(e.nome)}</h3>
      ${nova ? `
        <div style="margin:16px 0 20px; max-width:284px;">
          <label>Sigla *</label>
          <input type="text" id="empresa-sigla" class="form-control" maxlength="6" placeholder="Ex: SS" style="text-transform:uppercase;">
          <small style="color:#666;">Vai no número da OC (OC 12.2026-<b>SS</b>) e não muda depois.</small>
        </div>`
      : `<p style="color:#666; margin-bottom:20px;">Sigla ${esc(e.sigla)}</p>`}
      <div id="form-empresa" style="display:grid; grid-template-columns:1fr 1fr; gap:16px;">
        ${CAMPOS.map(c => `
          <div ${c.largo ? 'style="grid-column: span 2;"' : ''}>
            <label>${c.rotulo}${c.obrigatorio ? ' *' : ''}</label>
            <input type="${c.campo === 'email' ? 'email' : 'text'}" data-campo="${c.campo}" class="form-control"
              ${c.dica ? `placeholder="${esc(c.dica)}"` : ''} value="${esc(e[c.campo] || '')}">
          </div>`).join('')}
      </div>
      <button type="button" class="btn btn-success" style="margin-top:20px;" onclick="salvarEmpresa(${nova ? 'null' : e.id})">Salvar</button>
    </div>
  `
}

window.novaEmpresa = function () {
  formularioEmpresa({})
}

window.editarEmpresa = async function (id) {
  const empresas = await apiDados(`${API}/empresas`)
  const e = empresas.find(x => x.id === id)
  if (!e) {
    alert('Empresa não encontrada')
    return inicializarEmpresas()
  }
  formularioEmpresa(e)
}

window.salvarEmpresa = async function (id) {
  const body = {}
  document.querySelectorAll('#form-empresa [data-campo]').forEach(input => { body[input.dataset.campo] = input.value.trim() })
  const faltando = CAMPOS.filter(c => c.obrigatorio && !body[c.campo]).map(c => c.rotulo)
  if (!id) {
    body.sigla = document.getElementById('empresa-sigla').value.trim().toUpperCase()
    if (!body.sigla) faltando.unshift('Sigla')
  }
  if (faltando.length) {
    alert('Preencha: ' + faltando.join(', '))
    return
  }

  const res = id
    ? await apiJson(`${API}/empresas/${id}`, { method: 'PUT', body: JSON.stringify(body) })
    : await apiJson(`${API}/empresas`, { method: 'POST', body: JSON.stringify(body) })
  if (res.ok) {
    alert(id ? 'Empresa atualizada!' : 'Empresa cadastrada!')
    inicializarEmpresas()
  } else {
    const err = await res.json().catch(() => ({}))
    alert('Erro: ' + (err.erro || 'Falha ao salvar'))
  }
}
