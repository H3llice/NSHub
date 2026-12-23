// Transforma um registro do log de auditoria (método + rota + dados/alteracoes,
// gravados por middleware/auditoria.js) em texto pra gente ler: a ação
// ("Aprovou"), o registro ("OC nº 12") e as mudanças ("Status: aguardando
// aprovação → aprovada"). Usado na tela (GET /auditoria) e nas exportações
// PDF/CSV, pra todos mostrarem o mesmo texto.

const AREAS = {
  auth: 'Usuário',
  empresas: 'Empresa',
  fornecedores: 'Fornecedor',
  anexos: 'Anexo',
  ocs: 'OC',
  solicitacoes: 'Solicitação de compra',
  estoque: 'Balsa',
  clientes: 'Cliente',
  embarcacoes: 'Embarcação',
  relatorios: 'Relatório técnico',
  certificados: 'Certificado',
  'ordens-servico': 'Ordem de serviço',
  contratos: 'Contrato',
  vendas: 'Venda',
  orcamentos: 'Orçamento',
  'vendas-orcamento': 'Venda de orçamento',
  pagamentos: 'Pagamento',
  'contas-pagar': 'Conta a pagar',
  almoxarifado: 'Almoxarifado',
  servicos: 'Serviço',
  colaboradores: 'Colaborador',
  embarques: 'Embarque',
  'folha-pagamento': 'Folha de pagamento',
  'controle-imc': 'Controle de IMC',
  auditoria: 'Auditoria',
  indicadores: 'Indicadores',
  pdf: 'PDF'
}

// Sub-recurso com id próprio na rota (/contratos/documentos/:docId, /contratos/5/balsas/:id...)
const SUBRECURSOS = {
  documentos: 'Documento',
  produtos: 'Produto',
  pedidos: 'Pedido',
  portos: 'Porto',
  balsas: 'Balsa do contrato',
  itens: 'Item'
}

// Último trecho da rota que diz a ação. Texto fixo ou por método.
const ACOES = {
  'marcar-pago': 'Marcou como pago',
  reverter: 'Reverteu o pagamento',
  'reverter-pagamento': 'Reverteu o pagamento',
  aprovar: 'Aprovou',
  autorizar: 'Autorizou',
  recusar: 'Recusou',
  cancelar: 'Cancelou',
  concluir: 'Concluiu',
  emitir: 'Emitiu',
  reabrir: 'Reabriu',
  restaurar: 'Restaurou',
  renovar: 'Renovou',
  fechar: 'Fechou',
  atualizar: 'Atualizou',
  automatico: 'Recalculou automaticamente',
  devolucao: 'Registrou devolução de balsa',
  'assinar-solicitante': 'Assinou como solicitante',
  'condicao-lote': 'Trocou a condição de balsas em lote',
  'disponivel-lote': 'Marcou balsas como disponíveis em lote',
  lote: 'Cadastrou em lote',
  mesclar: 'Mesclou fornecedores',
  perfil: 'Alterou o próprio perfil',
  'trocar-senha': 'Trocou a própria senha',
  fotos: 'Adicionou fotos',
  anexos: 'Adicionou anexos',
  itens: 'Alterou os itens',
  balsas: 'Incluiu balsas',
  documentos: { POST: 'Anexou documento', DELETE: 'Removeu documento' },
  portos: { POST: 'Adicionou porto', DELETE: 'Removeu porto' },
  produtos: { POST: 'Cadastrou produto', PUT: 'Alterou produto', DELETE: 'Removeu produto' },
  pedidos: { POST: 'Registrou pedido', DELETE: 'Removeu pedido' },
  ativo: dados => dados?.ativo === false ? 'Desativou' : dados?.ativo === true ? 'Ativou' : 'Ativou/desativou'
}

const ACAO_POR_METODO = { POST: 'Criou', PUT: 'Alterou', PATCH: 'Alterou', DELETE: 'Removeu' }

// Nomes de campo e valores vêm sem acento do código (dataInicio, a_inspecionar)
const ACENTOS = {
  inicio: 'início', numero: 'número', observacao: 'observação', observacoes: 'observações',
  descricao: 'descrição', razao: 'razão', endereco: 'endereço', condicao: 'condição',
  condicoes: 'condições', situacao: 'situação', patrimonio: 'patrimônio', armazem: 'armazém',
  fabricacao: 'fabricação', emissao: 'emissão', previsao: 'previsão', ate: 'até',
  codigo: 'código', funcao: 'função', funcoes: 'funções', salario: 'salário',
  usuario: 'usuário', responsavel: 'responsável', periodo: 'período', proximo: 'próximo',
  ultimo: 'último', servico: 'serviço', servicos: 'serviços', orcamento: 'orçamento',
  embarcacao: 'embarcação', solicitacao: 'solicitação', aprovacao: 'aprovação',
  autorizacao: 'autorização', devolucao: 'devolução', renovacao: 'renovação',
  vigencia: 'vigência', mes: 'mês', disponivel: 'disponível', locacao: 'locação',
  inspecao: 'inspeção', validade: 'validade', telefone: 'telefone', email: 'e-mail',
  cnpj: 'CNPJ', cpf: 'CPF', cep: 'CEP', ie: 'IE', oc: 'OC', os: 'OS', imc: 'IMC',
  pagto: 'pagto.', comissao: 'comissão', referencia: 'referência', saida: 'saída',
  conclusao: 'conclusão', cancelamento: 'cancelamento', serie: 'série', unitario: 'unitário',
  preco: 'preço', minimo: 'mínimo', maximo: 'máximo', admissao: 'admissão', demissao: 'demissão',
  horario: 'horário', horas: 'horas', pais: 'país', porto: 'porto', recusa: 'recusa',
  motivo: 'motivo', critico: 'crítico', tecnico: 'técnico', relatorio: 'relatório',
  aguardando: 'aguardando', autorizada: 'autorizada', concluido: 'concluído',
  concluida: 'concluída', inspecionar: 'inspecionar', ativo: 'ativo', classico: 'clássico'
}

const comAcento = palavra => ACENTOS[palavra.toLowerCase()] ?? palavra.toLowerCase()

// "dataInicio" → "Data início"; "clienteId" → "Cliente (nº)"
export function nomeCampo(campo) {
  if (campo === 'ids') return 'Registros (nº)'
  const ehReferencia = /[a-z]Id$/.test(campo)
  const base = ehReferencia ? campo.slice(0, -2) : campo
  const palavras = base.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').split(' ').filter(Boolean).map(comAcento)
  const texto = palavras.join(' ')
  return (texto.charAt(0).toUpperCase() + texto.slice(1)) + (ehReferencia ? ' (nº)' : '')
}

const DATA_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/

export function formatarValor(valor) {
  if (valor === null || valor === undefined || valor === '') return '(vazio)'
  if (valor === '[omitido]') return '(não registrado)'
  if (typeof valor === 'boolean') return valor ? 'Sim' : 'Não'
  // Inteiro sem separador de milhar (ano 2026, nº 1500); fração com vírgula (valores em R$)
  if (typeof valor === 'number') return Number.isInteger(valor) ? String(valor) : valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  if (Array.isArray(valor)) {
    if (valor.length === 0) return '(nenhum)'
    if (valor.every(v => v === null || typeof v !== 'object')) {
      const lista = valor.slice(0, 15).map(formatarValor).join(', ')
      return valor.length > 15 ? `${lista} e mais ${valor.length - 15}` : lista
    }
    return `${valor.length} item(ns)`
  }
  if (typeof valor === 'object') {
    return Object.entries(valor).map(([c, v]) => `${nomeCampo(c)}: ${typeof v === 'object' && v !== null ? '…' : formatarValor(v)}`).join('; ')
  }
  const texto = String(valor)
  if (DATA_ISO.test(texto)) {
    // Data "só dia" é gravada como meia-noite UTC — mostrar em UTC, senão sai um dia antes
    return texto.includes('T00:00:00.000Z')
      ? new Date(texto).toLocaleDateString('pt-BR', { timeZone: 'UTC' })
      : new Date(texto).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
  }
  // Valor de código (a_inspecionar, aguardando_aprovacao) vira texto
  if (/^[a-z]+(_[a-z]+)+$/.test(texto) || ACENTOS[texto]) return texto.split('_').map(comAcento).join(' ')
  return texto
}

const ehId = t => /^\d+$/.test(t) && Number(t) > 0

function acaoDoLog(log, trechos) {
  const ultimo = trechos[trechos.length - 1]
  const slug = trechos.length > 1 ? [...trechos].reverse().find(t => !ehId(t)) : null
  // Ação específica só quando o trecho não é a própria área (POST /contratos → "Criou")
  if (log.entidade === 'anexos' && log.metodo === 'POST') return 'Anexou arquivo'
  const regra = slug && slug !== trechos[0] ? ACOES[slug] : null
  if (typeof regra === 'function') return regra(log.dados)
  if (regra && typeof regra === 'object') return regra[log.metodo] || ACAO_POR_METODO[log.metodo] || log.metodo
  if (regra) return regra
  if (slug && slug !== trechos[0] && !ehId(ultimo) && !SUBRECURSOS[slug]) {
    const texto = slug.split('-').map(comAcento).join(' ')
    return `${ACAO_POR_METODO[log.metodo] || log.metodo} (${texto})`
  }
  return ACAO_POR_METODO[log.metodo] || log.metodo
}

function registroDoLog(log, trechos) {
  const area = AREAS[log.entidade] || nomeCampo(log.entidade || '')
  if (log.entidade === 'auth' && trechos[1] === 'perfil') return 'Próprio perfil'
  if (log.entidade === 'auth' && trechos[1] === 'trocar-senha') return 'Própria senha'
  // POST /anexos/:ocId — o número é da OC, não do anexo
  if (log.entidade === 'anexos' && log.metodo === 'POST' && ehId(trechos[1] || '')) return `OC nº ${trechos[1]}`
  if (ehId(trechos[1] || '')) {
    // /contratos/5/balsas/9/devolucao → Contrato nº 5
    return `${area} nº ${trechos[1]}`
  }
  if (trechos[1] && ehId(trechos[2] || '')) {
    const sub = SUBRECURSOS[trechos[1]] || nomeCampo(trechos[1])
    return `${sub} nº ${trechos[2]} (${area})`
  }
  if (log.entidadeId) return `${area} nº ${log.entidadeId}`
  return area
}

// Linhas "Campo: valor", sem os vazios
function linhasDeCampos(objeto) {
  if (!objeto || typeof objeto !== 'object') return []
  return Object.entries(objeto)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([campo, valor]) => `${nomeCampo(campo)}: ${formatarValor(valor)}`)
}

// { titulo, linhas } — o que mudou, quando o log tem a comparação antes/depois;
// senão (log antigo ou ação sem registro único) o que foi informado na tela
function mudancasDoLog(log) {
  const alt = log.alteracoes
  if (alt?.tipo === 'alterado') {
    return {
      titulo: 'Alterações',
      linhas: alt.campos.map(({ campo, antes, depois }) =>
        antes === '[omitido]' && depois === '[omitido]'
          ? `${nomeCampo(campo)}: alterado(a)`
          : `${nomeCampo(campo)}: ${formatarValor(antes)} → ${formatarValor(depois)}`)
    }
  }
  if (alt?.tipo === 'criado') return { titulo: 'Registro criado com', linhas: linhasDeCampos(alt.registro) }
  if (alt?.tipo === 'removido') return { titulo: 'Registro removido', linhas: linhasDeCampos(alt.registro) }
  const linhas = linhasDeCampos(log.dados)
  return { titulo: linhas.length > 0 ? 'Dados informados' : '', linhas }
}

export function descreverLog(log) {
  const trechos = (log.rota || '').split('/').filter(Boolean)
  return {
    acao: acaoDoLog(log, trechos),
    registro: registroDoLog(log, trechos),
    mudancas: mudancasDoLog(log)
  }
}
