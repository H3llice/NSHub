import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

// HTML do PDF da auditoria. Recebe os logs já filtrados e com o texto legível
// (acao, registro, mudancas — ver auditoria-texto.js); `filtros` é a lista de
// textos do cabeçalho dizendo o que foi impresso.

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const LOGO_PATH = path.resolve(__dirname, '..', 'assets', 'Logo-NS.png')

function escapeHtml(valor) {
  if (valor === null || valor === undefined) return ''
  return String(valor)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

// total: quantos logs os filtros acham; limite: teto da exportação (logs vem cortado nele)
export function htmlAuditoria(logs, { filtros, total, limite, dataHora }) {
  const logoBase64 = fs.existsSync(LOGO_PATH)
    ? `data:image/png;base64,${fs.readFileSync(LOGO_PATH).toString('base64')}`
    : ''

  return `
    <!DOCTYPE html>
    <html lang="pt-br">
    <head>
      <meta charset="UTF-8">
      <style>
        @page { size: A4 landscape; margin: 10mm; }
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: Arial, Helvetica, sans-serif; font-size: 8pt; color: #000; }

        .cabecalho { display: flex; align-items: center; justify-content: space-between; border-bottom: 1.5px solid #000; padding-bottom: 6pt; margin-bottom: 4pt; }
        .cabecalho img { height: 30pt; }
        .cabecalho h1 { font-size: 14pt; }
        .cabecalho .info { text-align: right; font-size: 8pt; line-height: 1.4; }

        .filtros { margin: 6pt 0 8pt; font-size: 8pt; }
        .aviso { margin: 0 0 8pt; font-size: 8pt; color: #b00; }

        table { width: 100%; border-collapse: collapse; table-layout: fixed; }
        th, td { border: 1px solid #000; padding: 3pt 4pt; vertical-align: top; word-wrap: break-word; }
        th { background: #e9e9e9; font-size: 7.5pt; text-align: center; vertical-align: middle; }
        thead { display: table-header-group; }
        tr { page-break-inside: avoid; }
        .titulo-mudancas { color: #555; font-style: italic; }
        ul { list-style: none; }

        .vazio { margin-top: 20pt; text-align: center; color: #555; font-size: 10pt; }
      </style>
    </head>
    <body>

      <div class="cabecalho">
        ${logoBase64 ? `<img src="${logoBase64}">` : '<span></span>'}
        <h1>Auditoria</h1>
        <div class="info">
          ${total} registro(s)<br>
          Gerado em ${new Date().toLocaleDateString('pt-BR')}
        </div>
      </div>

      <div class="filtros">
        <strong>Filtros:</strong> ${filtros.length > 0 ? filtros.map(escapeHtml).join(' · ') : 'nenhum'}
      </div>
      ${total > limite ? `<div class="aviso">Mostrando os ${limite} mais recentes de ${total} — use os filtros (período, área, usuário) pra exportar o resto.</div>` : ''}

      ${logs.length === 0
        ? '<div class="vazio">Nenhum registro com estes filtros.</div>'
        : `
          <table>
            <thead>
              <tr>
                <th style="width:11%;">Data / hora</th>
                <th style="width:12%;">Usuário</th>
                <th style="width:15%;">Ação</th>
                <th style="width:14%;">Registro</th>
                <th>Mudanças</th>
              </tr>
            </thead>
            <tbody>
              ${logs.map(r => `
                <tr>
                  <td>${escapeHtml(dataHora(r.criadoEm))}</td>
                  <td>${escapeHtml(r.usuarioNome) || '—'}</td>
                  <td>${escapeHtml(r.acao)}</td>
                  <td>${escapeHtml(r.registro)}</td>
                  <td>
                    ${r.mudancas.linhas.length > 0
                      ? `<span class="titulo-mudancas">${escapeHtml(r.mudancas.titulo)}:</span>
                         <ul>${r.mudancas.linhas.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`
                      : '—'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `}
    </body>
    </html>
  `
}
