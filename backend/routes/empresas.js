import { Router } from 'express'
import { prisma } from '../server.js'
import { autenticar, exigirPerfil } from '../middleware/auth.js'

const router = Router()

router.get('/', autenticar, async (req, res) => {
  const empresas = await prisma.empresa.findMany({ orderBy: { id: 'asc' } })
  res.json(empresas)
})

// Dados que saem no cabeçalho do PDF da OC (e de relatórios/certificados). A sigla só é escolhida no
// cadastro: ela vai no número das OCs/SCs já emitidas (OC 12.2026-SS), então trocar depois mudaria o
// número de documento antigo.
const CAMPOS_OBRIGATORIOS = ['nome', 'endereco', 'cidade', 'cep', 'cnpj']
const CAMPOS_OPCIONAIS = ['inscEstadual', 'telefone', 'email']

// Devolve { dados } ou { erro }
function lerDados(body) {
  const dados = {}
  for (const campo of CAMPOS_OBRIGATORIOS) {
    const valor = String(body[campo] ?? '').trim()
    if (!valor) return { erro: 'Razão social, endereço, cidade, CEP e CNPJ são obrigatórios' }
    dados[campo] = valor
  }
  // Opcional vazio vira null (igual às empresas cadastradas sem esses dados)
  for (const campo of CAMPOS_OPCIONAIS) dados[campo] = String(body[campo] ?? '').trim() || null
  return { dados }
}

router.post('/', autenticar, exigirPerfil('admin'), async (req, res) => {
  const { dados, erro } = lerDados(req.body)
  if (erro) return res.status(400).json({ erro })

  const sigla = String(req.body.sigla ?? '').trim().toUpperCase()
  if (!/^[A-Z0-9]{1,6}$/.test(sigla)) {
    return res.status(400).json({ erro: 'Sigla obrigatória: até 6 letras ou números, sem espaço (ex: SS)' })
  }
  const repetida = await prisma.empresa.findUnique({ where: { sigla }, select: { nome: true } })
  if (repetida) return res.status(409).json({ erro: `A sigla ${sigla} já é da empresa ${repetida.nome}` })

  const empresa = await prisma.empresa.create({ data: { ...dados, sigla } })
  res.status(201).json(empresa)
})

router.put('/:id', autenticar, exigirPerfil('admin'), async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) return res.status(400).json({ erro: 'Empresa inválida' })

  const { dados, erro } = lerDados(req.body)
  if (erro) return res.status(400).json({ erro })

  const existe = await prisma.empresa.findUnique({ where: { id }, select: { id: true } })
  if (!existe) return res.status(404).json({ erro: 'Empresa não encontrada' })

  const empresa = await prisma.empresa.update({ where: { id }, data: dados })
  res.json(empresa)
})

export default router
