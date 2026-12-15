// Balsa condenada não fica "disponível" (regra do usuário, 2026-12-15): o status
// dela vira 'condenada'. O status segue a condição só quando a balsa está no
// estoque — locada ou vendida continua locada/vendida (está com o cliente) e
// vira 'condenada' quando volta (devolução, encerrar/cancelar contrato, cancelar
// venda). Sair de condenada (nova inspeção) volta pra 'disponivel'.
// Não dá pra pôr 'condenada' no status à mão: quem manda é a condição.

// Status que a balsa deve ter, dado o status pretendido e a condição que fica gravada
export function statusPelaCondicao(status, condicao) {
  if (condicao === 'condenada' && status === 'disponivel') return 'condenada'
  if (condicao !== 'condenada' && status === 'condenada') return 'disponivel'
  return status
}

// Mesma regra em lote, depois de um updateMany que mexeu em status/condição.
// `where` limita as balsas (ex.: { id: { in: ids } }); sem where acerta todas —
// é o que o job de server.js faz (pega dado antigo e qualquer caminho esquecido).
export async function acertarStatusCondenadas(db, where = {}) {
  await db.balsa.updateMany({ where: { ...where, condicao: 'condenada', status: 'disponivel' }, data: { status: 'condenada' } })
  await db.balsa.updateMany({ where: { ...where, condicao: { not: 'condenada' }, status: 'condenada' }, data: { status: 'disponivel' } })
}
