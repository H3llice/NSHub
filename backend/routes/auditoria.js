import { Router } from 'express'
import { prisma } from '../server.js'
import { autenticar, exigirPerfil } from '../middleware/auth.js'
import { descreverLog } from '../auditoria-texto.js'
import { gerarPdf } from '../pdf-browser.js'
import { htmlAuditoria } from '../templates/auditoria.js'

const router = Router()

// Filtros da tela (Cadastros → Auditoria) — os mesmos na lista e na exportação
function montarWhere({ usuarioId, entidade, entidadeId, de, ate }) {
  const where = {}
  if (usuarioId) where.usuarioId = parseInt(usuarioId)
  if (entidade) where.entidade = entidade
  if (entidadeId) where.entidadeId = parseInt(entidadeId)
  if (de || ate) {
    where.criadoEm = {}
    if (de) where.criadoEm.gte = new Date(de)
    if (ate) where.criadoEm.lte = new Date(ate + 'T23:59:59')
  }
  return where
}

// Log + o texto legível (ação, registro, mudanças) — ver auditoria-texto.js
const comDescricao = r => ({ ...r, ...descreverLog(r) })

// ─── Consultar a trilha de auditoria (só admin, paginado) ──────────────────────
// Os registros são gravados por middleware/auditoria.js
router.get('/', autenticar, exigirPerfil('admin'), async (req, res) => {
  const porPagina = 50
  const paginaNum = parseInt(req.query.pagina) || 1
  const where = montarWhere(req.query)

  const [registros, total, entidades] = await Promise.all([
    prisma.logAuditoria.findMany({
      where,
      orderBy: { criadoEm: 'desc' },
      take: porPagina,
      skip: (paginaNum - 1) * porPagina
    }),
    prisma.logAuditoria.count({ where }),
    prisma.logAuditoria.findMany({ distinct: ['entidade'], select: { entidade: true }, orderBy: { entidade: 'asc' } })
  ])

  res.json({
    registros: registros.map(comDescricao),
    total,
    pagina: paginaNum,
    totalPaginas: Math.ceil(total / porPagina),
    entidades: entidades.map(e => e.entidade)
  })
})

// ─── Exportar o que os filtros mostram (link em nova aba, token via ?token=) ───
// GET /auditoria/exportar?formato=pdf|csv[&filtros da tela]
// Sem paginação, mas com teto — um período grande sem filtro geraria um PDF
// de milhares de páginas. Passou do teto, o cabeçalho avisa.
const LIMITE_EXPORTACAO = 5000

const dataHora = d => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
const dataDia = iso => iso.split('-').reverse().join('/')

router.get('/exportar', autenticar, exigirPerfil('admin'), async (req, res) => {
  const formato = req.query.formato === 'csv' ? 'csv' : 'pdf'
  const where = montarWhere(req.query)

  const [registros, total] = await Promise.all([
    prisma.logAuditoria.findMany({ where, orderBy: { criadoEm: 'desc' }, take: LIMITE_EXPORTACAO }),
    prisma.logAuditoria.count({ where })
  ])
  const linhas = registros.map(comDescricao)

  // Textos dos filtros pro cabeçalho do PDF
  const filtros = []
  if (req.query.entidade) filtros.push(`Área: ${req.query.entidade}`)
  if (req.query.entidadeId) filtros.push(`Nº do registro: ${req.query.entidadeId}`)
  if (req.query.usuarioId) {
    const usuario = await prisma.usuario.findUnique({ where: { id: parseInt(req.query.usuarioId) || 0 }, select: { nome: true } })
    filtros.push(`Usuário: ${usuario?.nome || req.query.usuarioId}`)
  }
  if (req.query.de) filtros.push(`De: ${dataDia(req.query.de)}`)
  if (req.query.ate) filtros.push(`Até: ${dataDia(req.query.ate)}`)

  const nomeBase = `Auditoria ${new Date().toLocaleDateString('pt-BR').replaceAll('/', '-')}`

  if (formato === 'csv') {
    // ";" e BOM: o Excel em português abre direto com colunas e acentos certos
    const celula = v => `"${String(v ?? '').replaceAll('"', '""')}"`
    const cabecalho = ['Data/hora', 'Usuário', 'Ação', 'Registro', 'Mudanças', 'Rota']
    const corpo = linhas.map(r => [
      dataHora(r.criadoEm),
      r.usuarioNome || '',
      r.acao,
      r.registro,
      [r.mudancas.titulo && `${r.mudancas.titulo}:`, ...r.mudancas.linhas].filter(Boolean).join('\n'),
      `${r.metodo} ${r.rota}`
    ].map(celula).join(';'))
    const csv = '﻿' + [cabecalho.map(celula).join(';'), ...corpo].join('\r\n')

    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(nomeBase + '.csv')}`)
    return res.send(csv)
  }

  const pdfBytes = await gerarPdf(htmlAuditoria(linhas, { filtros, total, limite: LIMITE_EXPORTACAO, dataHora }), { preferCSSPageSize: true })
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(nomeBase + '.pdf')}`)
  res.send(Buffer.from(pdfBytes))
})

export default router
