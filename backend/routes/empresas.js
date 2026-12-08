import { Router } from 'express'
import { prisma } from '../server.js'
import { autenticar, exigirPerfil } from '../middleware/auth.js'

const router = Router()

router.get('/', autenticar, async (req, res) => {
  const empresas = await prisma.empresa.findMany({ orderBy: { id: 'asc' } })
  res.json(empresas)
})

// Dados que saem no cabeçalho do PDF da OC (e de relatórios/certificados). A sigla não é editável:
// ela identifica a empresa no resto do sistema, só o cadastro em si muda.
const CAMPOS_OBRIGATORIOS = ['nome', 'endereco', 'cidade', 'cep', 'cnpj']
const CAMPOS_OPCIONAIS = ['inscEstadual', 'telefone', 'email']

router.put('/:id', autenticar, exigirPerfil('admin'), async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) return res.status(400).json({ erro: 'Empresa inválida' })

  const dados = {}
  for (const campo of CAMPOS_OBRIGATORIOS) {
    const valor = String(req.body[campo] ?? '').trim()
    if (!valor) return res.status(400).json({ erro: 'Razão social, endereço, cidade, CEP e CNPJ são obrigatórios' })
    dados[campo] = valor
  }
  // Opcional vazio vira null (igual às empresas cadastradas sem esses dados)
  for (const campo of CAMPOS_OPCIONAIS) dados[campo] = String(req.body[campo] ?? '').trim() || null

  const existe = await prisma.empresa.findUnique({ where: { id }, select: { id: true } })
  if (!existe) return res.status(404).json({ erro: 'Empresa não encontrada' })

  const empresa = await prisma.empresa.update({ where: { id }, data: dados })
  res.json(empresa)
})

export default router
