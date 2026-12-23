import jwt from 'jsonwebtoken'
import { prisma } from '../server.js'

// Trilha de auditoria: grava quem fez cada requisição que ALTERA dados
// (POST/PUT/PATCH/DELETE) e terminou com sucesso. Fica num middleware global, e
// não espalhado pelas rotas, pra que rota nova já nasça auditada.

const METODOS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

// Nunca vão pro log: senhas, tokens e assinaturas (imagem em base64, enorme)
const CAMPOS_OMITIDOS = new Set(['senha', 'senhaAtual', 'novaSenha', 'token', 'resetToken', 'assinaturaImg', 'assinaturaCliente'])
const TAMANHO_MAXIMO_TEXTO = 500

function limpar(valor) {
  if (Array.isArray(valor)) return valor.map(limpar)
  if (valor && typeof valor === 'object') {
    const saida = {}
    for (const [chave, v] of Object.entries(valor)) {
      saida[chave] = CAMPOS_OMITIDOS.has(chave) ? '[omitido]' : limpar(v)
    }
    return saida
  }
  if (typeof valor === 'string' && valor.length > TAMANHO_MAXIMO_TEXTO) {
    return valor.slice(0, TAMANHO_MAXIMO_TEXTO) + '…'
  }
  return valor
}

// Pra registrar O QUE mudou (e não só o que foi enviado), o registro é lido
// antes e depois da requisição e os campos diferentes vão pra `alteracoes`.
// Chave = trecho(s) da rota antes do id → model do Prisma daquele id. Rota que
// não está aqui (ou cujo id não é do próprio registro, como POST /anexos/:ocId)
// fica só com os dados enviados.
const MODELOS = {
  auth: 'usuario',
  empresas: 'empresa',
  fornecedores: 'fornecedor',
  ocs: 'ordemCompra',
  solicitacoes: 'solicitacaoCompra',
  estoque: 'balsa',
  clientes: 'cliente',
  embarcacoes: 'embarcacao',
  relatorios: 'relatorio',
  certificados: 'certificado',
  'ordens-servico': 'ordemServico',
  contratos: 'contrato',
  vendas: 'venda',
  orcamentos: 'orcamento',
  'vendas-orcamento': 'vendaOrcamento',
  pagamentos: 'pagamento',
  'contas-pagar': 'contaPagar',
  servicos: 'servico',
  colaboradores: 'colaborador',
  embarques: 'embarque',
  'folha-pagamento': 'folhaPagamento',
  'almoxarifado/produtos': 'produto',
  'almoxarifado/pedidos': 'pedidoAlmoxarifado'
}

// Mudam a cada gravação ou não dizem nada pra quem lê
const CAMPOS_IGNORADOS_DIFF = new Set(['id', 'criadoEm', 'atualizadoEm'])

const ehId = t => /^\d+$/.test(t) && Number(t) > 0

// { modelo, id } do registro que a rota altera; id null = criação na raiz (POST /contratos)
function alvoDaRota(trechos) {
  if (MODELOS[trechos[0]] && ehId(trechos[1] || '')) return { modelo: MODELOS[trechos[0]], id: Number(trechos[1]) }
  const chave = `${trechos[0]}/${trechos[1]}`
  if (MODELOS[chave] && ehId(trechos[2] || '')) return { modelo: MODELOS[chave], id: Number(trechos[2]) }
  if (trechos.length === 1 && MODELOS[trechos[0]]) return { modelo: MODELOS[trechos[0]], id: null }
  if (trechos.length === 2 && MODELOS[chave]) return { modelo: MODELOS[chave], id: null }
  return null
}

// Date vira texto ISO (o JSON do log não guarda Date) antes de comparar/limpar
const plano = registro => registro ? JSON.parse(JSON.stringify(registro)) : null

async function lerRegistro(modelo, id) {
  try {
    return plano(await prisma[modelo].findUnique({ where: { id } }))
  } catch {
    return null
  }
}

function camposPreenchidos(registro) {
  const saida = {}
  for (const [campo, valor] of Object.entries(registro)) {
    if (CAMPOS_IGNORADOS_DIFF.has(campo) || valor === null || valor === '') continue
    saida[campo] = CAMPOS_OMITIDOS.has(campo) ? '[omitido]' : limpar(valor)
  }
  return saida
}

// criado | removido → foto do registro; alterado → só os campos que mudaram
function compararRegistros(antes, depois) {
  if (!antes && depois) return { tipo: 'criado', registro: camposPreenchidos(depois) }
  if (antes && !depois) return { tipo: 'removido', registro: camposPreenchidos(antes) }
  if (!antes || !depois) return null

  const campos = []
  for (const campo of new Set([...Object.keys(antes), ...Object.keys(depois)])) {
    if (CAMPOS_IGNORADOS_DIFF.has(campo)) continue
    if (JSON.stringify(antes[campo]) === JSON.stringify(depois[campo])) continue
    // Senha/token: diz que mudou sem gravar o valor
    if (CAMPOS_OMITIDOS.has(campo)) campos.push({ campo, antes: '[omitido]', depois: '[omitido]' })
    else campos.push({ campo, antes: limpar(antes[campo] ?? null), depois: limpar(depois[campo] ?? null) })
  }
  return campos.length > 0 ? { tipo: 'alterado', campos } : null
}

// Quem fez: normalmente o `autenticar` da rota já preencheu req.usuario; o
// fallback lê o token direto pra cobrir rota que altera dado sem passar por ele.
function usuarioDaRequisicao(req) {
  if (req.usuario) return req.usuario
  const token = req.headers.authorization?.replace('Bearer ', '') || req.query.token
  try {
    return token ? jwt.verify(token, process.env.JWT_SECRET) : null
  } catch {
    return null
  }
}

export async function auditoria(req, res, next) {
  if (!METODOS.has(req.method)) return next()

  // originalUrl é capturado agora porque dentro dos routers o req.url é relativo
  const rota = req.originalUrl.split('?')[0]
  const trechos = rota.split('/').filter(Boolean)

  // Foto de antes — tem que ser lida antes da rota rodar
  const alvo = alvoDaRota(trechos)
  const antes = alvo?.id ? await lerRegistro(alvo.modelo, alvo.id) : null

  // Numa criação (POST /contratos) o id não está na rota — só na resposta.
  // Guarda pra que o log do "criou" fique ligado ao mesmo registro dos "alterou".
  let idCriado = null
  const jsonOriginal = res.json.bind(res)
  res.json = corpo => {
    if (Number.isInteger(corpo?.id)) idCriado = corpo.id
    return jsonOriginal(corpo)
  }

  res.on('finish', async () => {
    if (res.statusCode >= 400) return

    const entidade = trechos[0] || ''
    // Login, reset de senha e webhook não são alteração de dado feita por usuário logado
    if (entidade === 'webhook' || (entidade === 'auth' && ['login', 'esqueci-senha', 'reset_senha'].includes(trechos[1]))) return

    const usuario = usuarioDaRequisicao(req)
    const id = trechos.map(Number).find(n => Number.isInteger(n) && n > 0) ?? idCriado
    const temCorpo = req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0

    // Foto de depois: do mesmo id, ou do recém-criado (POST na raiz)
    let alteracoes = null
    const idAlvo = alvo ? (alvo.id ?? (req.method === 'POST' ? idCriado : null)) : null
    if (idAlvo) alteracoes = compararRegistros(antes, await lerRegistro(alvo.modelo, idAlvo))

    prisma.logAuditoria.create({
      data: {
        usuarioId: usuario?.id ?? null,
        usuarioNome: usuario?.nome ?? null,
        metodo: req.method,
        rota,
        entidade,
        entidadeId: id ?? null,
        dados: temCorpo ? limpar(req.body) : undefined,
        alteracoes: alteracoes ?? undefined
      }
    }).catch(err => console.error('⚠️  Falha ao gravar auditoria:', err.message))
  })

  next()
}
