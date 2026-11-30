import { Router } from 'express'
import { prisma } from '../server.js'
import { autenticar, exigirPerfil } from '../middleware/auth.js'
import { notificarNovaOC, notificarAprovacao } from '../email.js'

const router = Router()

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'

// Vendedor é digitado como texto na OC, mas gravado como Vendedor do
// fornecedor: reaproveita o de mesmo nome (sem acento/maiúscula/espaços
// extras) ou cadastra um novo. Nome vazio → sem vendedor.
const chaveNomeVendedor = nome => String(nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

async function resolverVendedor(fornecedorId, nome) {
  const chave = chaveNomeVendedor(nome)
  if (!chave || !fornecedorId) return null
  const vendedores = await prisma.vendedor.findMany({ where: { fornecedorId }, orderBy: { id: 'asc' } })
  const existente = vendedores.find(v => chaveNomeVendedor(v.nome) === chave)
  if (existente) return existente.id
  const novo = await prisma.vendedor.create({ data: { nome: String(nome).trim().replace(/\s+/g, ' '), fornecedorId } })
  return novo.id
}

// ─── Listar todas as OCs ──────────────────────────────────────────────────────
router.get('/', autenticar, async (req, res) => {
  const { busca, empresa, status, dataInicio, dataFim, pagina = 1 } = req.query
  const porPagina = 50

  const where = {}

  if (status) {
    where.status = status
  } else {
    where.status = { not: 'cancelada' }
  }

  if (empresa) where.empresaId = parseInt(empresa)

  if (dataInicio || dataFim) {
    where.dataPedido = {}
    if (dataInicio) where.dataPedido.gte = new Date(dataInicio)
    if (dataFim) where.dataPedido.lte = new Date(dataFim + 'T23:59:59')
  }

  if (busca) {
    where.OR = [
      { fornecedor: { nome: { contains: busca, mode: 'insensitive' } } },
      { numero: isNaN(busca) ? undefined : parseInt(busca) },
    ].filter(c => Object.values(c)[0] !== undefined)
  }

  const [ocs, total] = await Promise.all([
    prisma.ordemCompra.findMany({
      where,
      include: { fornecedor: true, empresa: true, itens: true, assinaturas: { include: { usuario: true } } },
      orderBy: { numero: 'desc' },
      take: porPagina,
      skip: (parseInt(pagina) - 1) * porPagina
    }),
    prisma.ordemCompra.count({ where })
  ])

  res.json({
    ocs,
    total,
    pagina: parseInt(pagina),
    totalPaginas: Math.ceil(total / porPagina)
  })
})

// ─── Dashboard de OCs (pendentes de aprovação + contas a pagar) ───────────────
router.get('/dashboard', autenticar, async (req, res) => {
  const [pendentesAprovacao, aPagar, pagas30dias] = await Promise.all([
    prisma.ordemCompra.count({
      where: { status: { in: ['aguardando_aprovacao', 'aguardando_autorizacao'] } }
    }),
    prisma.ordemCompra.findMany({
      where: { status: 'aprovada', pago: false },
      include: { fornecedor: true, empresa: true },
      orderBy: { dataPedido: 'asc' }
    }),
    prisma.ordemCompra.findMany({
      where: {
        status: 'aprovada',
        pago: true,
        dataPagamento: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
      }
    })
  ])

  const totalAPagar = aPagar.reduce((acc, oc) => acc + (oc.valorTotal || 0), 0)
  const totalPago30dias = pagas30dias.reduce((acc, oc) => acc + (oc.valorTotal || 0), 0)

  res.json({
    qtdPendentesAprovacao: pendentesAprovacao,
    qtdContasAPagar: aPagar.length,
    totalAPagar,
    totalPago30dias,
    contasAPagar: aPagar.slice(0, 10)
  })
})

// ─── Contas a pagar (OCs aprovadas) ───────────────────────────────────────────
router.get('/contas-a-pagar', autenticar, exigirPerfil('admin', 'financeiro'), async (req, res) => {
  const ocs = await prisma.ordemCompra.findMany({
    where: { status: 'aprovada' },
    include: { fornecedor: true, empresa: true },
    orderBy: [{ pago: 'asc' }, { dataPedido: 'asc' }]
  })
  res.json(ocs)
})

// ─── Marcar OC como paga (só admin e financeiro) ──────────────────────────────
router.post('/:id/marcar-pago', autenticar, exigirPerfil('admin', 'financeiro'), async (req, res) => {
  const id = Number(req.params.id)
  const { dataPagamento } = req.body

  const oc = await prisma.ordemCompra.findUnique({ where: { id } })
  if (!oc) return res.status(404).json({ erro: 'OC não encontrada' })
  if (oc.status !== 'aprovada') {
    return res.status(400).json({ erro: 'Só OCs aprovadas podem ser marcadas como pagas' })
  }

  const atualizada = await prisma.ordemCompra.update({
    where: { id },
    data: {
      pago: true,
      dataPagamento: dataPagamento ? new Date(dataPagamento).toISOString() : new Date().toISOString()
    }
  })
  res.json(atualizada)
})

// ─── Reverter pagamento de OC (só admin e financeiro) ─────────────────────────
router.post('/:id/reverter-pagamento', autenticar, exigirPerfil('admin', 'financeiro'), async (req, res) => {
  const id = Number(req.params.id)

  const oc = await prisma.ordemCompra.findUnique({ where: { id } })
  if (!oc) return res.status(404).json({ erro: 'OC não encontrada' })

  const atualizada = await prisma.ordemCompra.update({
    where: { id },
    data: { pago: false, dataPagamento: null }
  })
  res.json(atualizada)
})

// ─── Buscar uma OC pelo ID ────────────────────────────────────────────────────
router.get('/:id', autenticar, async (req, res) => {
  const oc = await prisma.ordemCompra.findUnique({
    where: { id: Number(req.params.id) },
    include: {
      fornecedor: true,
      empresa: true,
      vendedor: true,
      itens: true,
      anexos: true,
      assinaturas: { include: { usuario: true }, orderBy: { criadoEm: 'asc' } }
    }
  })
  if (!oc) return res.status(404).json({ erro: 'OC não encontrada' })
  res.json(oc)
})

// Só os campos de ItemOC, com tipos certos, em vez de mandar os itens do corpo
// direto pro create (campo a mais ou número como texto faria o Prisma recusar)
function normalizarItensOC(itens) {
  return (Array.isArray(itens) ? itens : []).map(i => {
    const descontoValor = parseFloat(i.descontoValor) || 0
    return {
      quantidade: parseFloat(i.quantidade) || 0,
      unidade: i.unidade || null,
      descricao: i.descricao || '',
      valorUni: parseFloat(i.valorUni) || 0,
      descontoTipo: descontoValor ? (i.descontoTipo === 'fixo' ? 'fixo' : 'percentual') : null,
      descontoValor: descontoValor || null,
      ipi: parseFloat(i.ipi) || 0,
      valorTotal: parseFloat(i.valorTotal) || 0
    }
  })
}

// ─── Criar nova OC ────────────────────────────────────────────────────────────
// Técnico não mexe com compras.
router.post('/', autenticar, exigirPerfil('usuario', 'gerente', 'financeiro', 'admin'), async (req, res) => {
  const { empresaId, fornecedorId, vendedorId, vendedorNome, itens,
          fornecedorNome, fornecedorDocumento, fornecedorEndereco, fornecedorCidade, fornecedorTelefone,
          ...dados } = req.body

  if (dados.dataPedido) {
    dados.dataPedido = new Date(dados.dataPedido).toISOString()
  }

  // Atualiza dados do fornecedor existente se vieram preenchidos
  if (fornecedorId) {
    await prisma.fornecedor.update({
      where: { id: fornecedorId },
      data: {
        ...(fornecedorNome      && { nome:      fornecedorNome }),
        ...(fornecedorDocumento && { documento: fornecedorDocumento }),
        ...(fornecedorEndereco  && { endereco:  fornecedorEndereco }),
        ...(fornecedorCidade    && { cidade:    fornecedorCidade }),
        ...(fornecedorTelefone  && { telefone:  fornecedorTelefone }),
        ...(dados.formaPagto === 'pix' && dados.chavePix && { chavePix: dados.chavePix }),
        ...(dados.formaPagto === 'transferencia' && dados.tipoConta && dados.agencia && dados.contaNumero && {
          tipoConta: dados.tipoConta, agencia: dados.agencia, contaNumero: dados.contaNumero
        }),
      }
    })
  }

  const ano = new Date().getFullYear()
  const ultima = await prisma.ordemCompra.findFirst({
    where: { ano, status: { not: 'cancelada' } },
    orderBy: { numero: 'desc' }
  })
  const proximoNumero = ultima ? ultima.numero + 1 : 1

  const oc = await prisma.ordemCompra.create({
    data: {
      ...dados,
      numero: proximoNumero,
      ano,
      status: 'aguardando_aprovacao',
      empresaId,
      fornecedorId,
      // vendedorNome (texto da tela) tem prioridade; vendedorId fica por compatibilidade
      vendedorId: vendedorNome !== undefined ? await resolverVendedor(fornecedorId, vendedorNome) : (vendedorId || null),
      criadoPorId: req.usuario.id,
      itens: { create: normalizarItensOC(itens) }
    },
    include: { itens: true, fornecedor: true, empresa: true }
  })

  notificarNovaOC(oc, BASE_URL).catch(err =>
    console.error('⚠️  Falha ao enviar email da OC:', err.message)
  )
  notificarAprovacao(oc, 'nova', BASE_URL).catch(err =>
    console.error('⚠️  Falha ao notificar gerente:', err.message)
  )

  res.json(oc)
})

// ─── Assinar como solicitante ─────────────────────────────────────────────────
router.post('/:id/assinar-solicitante', autenticar, async (req, res) => {
  const id = Number(req.params.id)
  const { assinaturaImg } = req.body

  const oc = await prisma.ordemCompra.findUnique({ where: { id } })

  if (!oc) return res.status(404).json({ erro: 'OC não encontrada' })

  // Verifica se já foi assinada pelo solicitante
  const jaAssinou = await prisma.assinatura.findFirst({
    where: { ocId: id, etapa: 'solicitante' }
  })
  if (jaAssinou) {
    return res.status(400).json({ erro: 'OC já foi assinada pelo solicitante' })
  }

  const assinatura = await prisma.assinatura.create({
    data: {
      ocId: id,
      usuarioId: req.usuario.id,
      etapa: 'solicitante',
      acao: 'aprovada',
      assinaturaImg: assinaturaImg || null
    },
    include: { usuario: true }
  })

  res.json(assinatura)
})

// ─── Editar OC ────────────────────────────────────────────────────────────────
router.put('/:id', autenticar, exigirPerfil('usuario', 'gerente', 'financeiro', 'admin'), async (req, res) => {
  const id = Number(req.params.id)
  const ocAtual = await prisma.ordemCompra.findUnique({ where: { id } })

  const editaveis = ['aberta', 'aguardando_aprovacao', 'recusada']
  if (!editaveis.includes(ocAtual?.status)) {
    return res.status(400).json({ erro: 'OC não pode ser editada neste status' })
  }

  const { itens, empresaId, fornecedorId, vendedorId, vendedorNome, dataPedido, fornecedorNome, fornecedorDocumento, fornecedorEndereco, fornecedorCidade, fornecedorTelefone, ...resto } = req.body

  // Atualiza dados do fornecedor existente se vieram preenchidos
  if (fornecedorId) {
    await prisma.fornecedor.update({
      where: { id: parseInt(fornecedorId) },
      data: {
        ...(fornecedorNome      && { nome:      fornecedorNome }),
        ...(fornecedorDocumento && { documento: fornecedorDocumento }),
        ...(fornecedorEndereco  && { endereco:  fornecedorEndereco }),
        ...(fornecedorCidade    && { cidade:    fornecedorCidade }),
        ...(fornecedorTelefone  && { telefone:  fornecedorTelefone }),
        ...(resto.formaPagto === 'pix' && resto.chavePix && { chavePix: resto.chavePix }),
        ...(resto.formaPagto === 'transferencia' && resto.tipoConta && resto.agencia && resto.contaNumero && {
          tipoConta: resto.tipoConta, agencia: resto.agencia, contaNumero: resto.contaNumero
        }),
      }
    })
  }

  const dadosLimpos = {
    empresaId: parseInt(empresaId),
    fornecedorId: parseInt(fornecedorId),
    vendedorId: vendedorNome !== undefined
      ? await resolverVendedor(parseInt(fornecedorId), vendedorNome)
      : (vendedorId ? parseInt(vendedorId) : null),
    dataPedido: dataPedido ? new Date(dataPedido).toISOString() : undefined,
    condicoesPagto: resto.condicoesPagto,
    formaPagto: resto.formaPagto,
    chavePix: resto.formaPagto === 'pix' ? (resto.chavePix || null) : null,
    codigoBarras: resto.formaPagto === 'boleto' ? (resto.codigoBarras || null) : null,
    tipoConta: resto.formaPagto === 'transferencia' ? (resto.tipoConta || null) : null,
    agencia: resto.formaPagto === 'transferencia' ? (resto.agencia || null) : null,
    contaNumero: resto.formaPagto === 'transferencia' ? (resto.contaNumero || null) : null,
    formaPagtoOutro: resto.formaPagto === 'outro' ? (resto.formaPagtoOutro || null) : null,
    prazoEntrega: resto.prazoEntrega,
    incoterms: resto.incoterms,
    transportadora: resto.transportadora,
    enderecoTransp: resto.enderecoTransp,
    telefoneTransp: resto.telefoneTransp,
    instrucoes: resto.instrucoes,
    solicitante: resto.solicitante,
    status: ocAtual.status === 'recusada' ? 'aguardando_aprovacao' : ocAtual.status,
  }

  await prisma.itemOC.deleteMany({ where: { ocId: id } })

  const oc = await prisma.ordemCompra.update({
    where: { id },
    data: { ...dadosLimpos, itens: { create: normalizarItensOC(itens) } },
    include: { itens: true, anexos: true }
  })
  res.json(oc)
})

// ─── Aprovar OC (gerente) ─────────────────────────────────────────────────────
router.post('/:id/aprovar', autenticar, exigirPerfil('gerente', 'admin'), async (req, res) => {
  const id = Number(req.params.id)
  const { assinaturaImg } = req.body

  const oc = await prisma.ordemCompra.findUnique({
    where: { id },
    include: { fornecedor: true, empresa: true }
  })

  if (!oc) return res.status(404).json({ erro: 'OC não encontrada' })
  if (oc.status !== 'aguardando_aprovacao') {
    return res.status(400).json({ erro: `OC não está aguardando aprovação (status atual: ${oc.status})` })
  }

  await prisma.$transaction([
    prisma.assinatura.create({
      data: {
        ocId: id,
        usuarioId: req.usuario.id,
        etapa: 'aprovacao',
        acao: 'aprovada',
        assinaturaImg: assinaturaImg || null
      }
    }),
    prisma.ordemCompra.update({
      where: { id },
      data: { status: 'aguardando_autorizacao' }
    })
  ])

  const ocAtualizada = await prisma.ordemCompra.findUnique({
    where: { id },
    include: { fornecedor: true, empresa: true, itens: true }
  })

  notificarAprovacao(ocAtualizada, 'aprovada', BASE_URL).catch(err =>
    console.error('⚠️  Falha ao notificar financeiro:', err.message)
  )

  res.json(ocAtualizada)
})

// ─── Autorizar OC (financeiro) ────────────────────────────────────────────────
router.post('/:id/autorizar', autenticar, exigirPerfil('financeiro', 'admin'), async (req, res) => {
  const id = Number(req.params.id)
  const { assinaturaImg } = req.body

  const oc = await prisma.ordemCompra.findUnique({
    where: { id },
    include: { fornecedor: true, empresa: true, itens: true }
  })

  if (!oc) return res.status(404).json({ erro: 'OC não encontrada' })
  if (oc.status !== 'aguardando_autorizacao') {
    return res.status(400).json({ erro: `OC não está aguardando autorização (status atual: ${oc.status})` })
  }

  // Congela o valor total da OC no momento da aprovação final, para uso em estatísticas.
  // Usa o valorTotal já salvo em cada item (calculado no frontend, já incluindo desconto),
  // em vez de recalcular do zero — assim não depende de persistir os campos de desconto no banco.
  const valorTotal = oc.itens.reduce((acc, item) => acc + (item.valorTotal || 0), 0)

  await prisma.$transaction([
    prisma.assinatura.create({
      data: {
        ocId: id,
        usuarioId: req.usuario.id,
        etapa: 'autorizacao',
        acao: 'aprovada',
        assinaturaImg: assinaturaImg || null
      }
    }),
    prisma.ordemCompra.update({
      where: { id },
      data: { status: 'aprovada', valorTotal }
    })
  ])

  const ocAtualizada = await prisma.ordemCompra.findUnique({
    where: { id },
    include: { fornecedor: true, empresa: true, itens: true }
  })

  notificarAprovacao(ocAtualizada, 'autorizada', BASE_URL).catch(err =>
    console.error('⚠️  Falha ao notificar criador:', err.message)
  )

  res.json(ocAtualizada)
})

// ─── Recusar OC ───────────────────────────────────────────────────────────────
router.post('/:id/recusar', autenticar, exigirPerfil('gerente', 'financeiro', 'admin'), async (req, res) => {
  const id = Number(req.params.id)
  const { motivo, assinaturaImg } = req.body

  if (!motivo?.trim()) {
    return res.status(400).json({ erro: 'Motivo é obrigatório ao recusar uma OC' })
  }

  const oc = await prisma.ordemCompra.findUnique({
    where: { id },
    include: { fornecedor: true, empresa: true }
  })

  if (!oc) return res.status(404).json({ erro: 'OC não encontrada' })

  const statusPermitidos = ['aguardando_aprovacao', 'aguardando_autorizacao']
  if (!statusPermitidos.includes(oc.status)) {
    return res.status(400).json({ erro: `OC não pode ser recusada neste status (${oc.status})` })
  }

  if (oc.status === 'aguardando_aprovacao' && req.usuario.perfil === 'financeiro') {
    return res.status(403).json({ erro: 'Aguardando aprovação do gerente, não do financeiro' })
  }
  if (oc.status === 'aguardando_autorizacao' && req.usuario.perfil === 'gerente') {
    return res.status(403).json({ erro: 'Aguardando autorização do financeiro, não do gerente' })
  }

  const etapa = oc.status === 'aguardando_aprovacao' ? 'aprovacao' : 'autorizacao'

  await prisma.$transaction([
    prisma.assinatura.create({
      data: {
        ocId: id,
        usuarioId: req.usuario.id,
        etapa,
        acao: 'recusada',
        motivo,
        assinaturaImg: assinaturaImg || null
      }
    }),
    prisma.ordemCompra.update({
      where: { id },
      data: { status: 'recusada' }
    })
  ])

  const ocAtualizada = await prisma.ordemCompra.findUnique({
    where: { id },
    include: { fornecedor: true, empresa: true, itens: true }
  })

  notificarAprovacao(ocAtualizada, 'recusada', BASE_URL, motivo).catch(err =>
    console.error('⚠️  Falha ao notificar recusa:', err.message)
  )

  res.json(ocAtualizada)
})

// ─── Cancelar OC ─────────────────────────────────────────────────────────────
// Só quem criou a OC ou um admin pode cancelar
router.delete('/:id', autenticar, async (req, res) => {
  const id = Number(req.params.id)

  const oc = await prisma.ordemCompra.findUnique({ where: { id } })
  if (!oc) return res.status(404).json({ erro: 'OC não encontrada' })

  if (oc.criadoPorId !== req.usuario.id && req.usuario.perfil !== 'admin') {
    return res.status(403).json({ erro: 'Só quem criou a OC ou um administrador pode cancelá-la' })
  }

  await prisma.ordemCompra.update({
    where: { id },
    data: { status: 'cancelada', canceladoEm: new Date() }
  })
  res.json({ ok: true })
})

// ─── Reabrir OC aprovada/autorizada (TEMPORÁRIO, só admin) ───────────────────
// Ferramenta provisória pra corrigir OC que já passou pelas assinaturas: volta
// pra 'aguardando_aprovacao' (status editável) e apaga as assinaturas de
// aprovação/autorização, que vão ser refeitas. A do solicitante fica.
// valorTotal é zerado porque a autorização recalcula. Remover depois.
router.post('/:id/reabrir', autenticar, exigirPerfil('admin'), async (req, res) => {
  const id = Number(req.params.id)

  const oc = await prisma.ordemCompra.findUnique({ where: { id } })
  if (!oc) return res.status(404).json({ erro: 'OC não encontrada' })
  if (!['aprovada', 'aguardando_autorizacao'].includes(oc.status)) {
    return res.status(400).json({ erro: `OC não pode ser reaberta neste status (${oc.status})` })
  }

  const [, reaberta] = await prisma.$transaction([
    prisma.assinatura.deleteMany({ where: { ocId: id, etapa: { in: ['aprovacao', 'autorizacao'] } } }),
    prisma.ordemCompra.update({
      where: { id },
      data: { status: 'aguardando_aprovacao', valorTotal: null }
    })
  ])
  res.json(reaberta)
})

// ─── Restaurar OC cancelada ───────────────────────────────────────────────────
// Mesma regra do cancelamento: só quem criou a OC ou um admin pode restaurar
router.post('/:id/restaurar', autenticar, async (req, res) => {
  const id = Number(req.params.id)

  const ocAtual = await prisma.ordemCompra.findUnique({ where: { id } })
  if (!ocAtual) return res.status(404).json({ erro: 'OC não encontrada' })

  if (ocAtual.criadoPorId !== req.usuario.id && req.usuario.perfil !== 'admin') {
    return res.status(403).json({ erro: 'Só quem criou a OC ou um administrador pode restaurá-la' })
  }

  const ano = new Date().getFullYear()
  const ultima = await prisma.ordemCompra.findFirst({
    where: { ano, status: { not: 'cancelada' } },
    orderBy: { numero: 'desc' }
  })
  const proximoNumero = ultima ? ultima.numero + 1 : 1

  const restaurada = await prisma.ordemCompra.update({
    where: { id },
    data: { status: 'aguardando_aprovacao', numero: proximoNumero, canceladoEm: null }
  })
  res.json(restaurada)
})

export default router