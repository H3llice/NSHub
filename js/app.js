import { inicializarOCs, renderizarDashboardOCs, inicializarContasAPagar } from './modules/ocs.js'
import { inicializarEstoque, renderizarDashboardEstoque } from './modules/estoque.js'
import { inicializarClientes, inicializarContratos, renderizarDashboardContratos } from './modules/contratos.js'
import { inicializarVendas } from './modules/vendas.js'
import { inicializarOrcamentos } from './modules/orcamentos.js'
import { inicializarVendasOrcamento } from './modules/vendas-orcamento.js'
import { inicializarContasReceber, renderizarDashboardInicio } from './modules/pagamentos.js'
import { inicializarFornecedores } from './modules/fornecedores.js'
import { inicializarColaboradores, renderizarDashboardColaboradores } from './modules/colaboradores.js'
import { inicializarEmbarques } from './modules/embarques.js'
import { inicializarFolhaPagamento } from './modules/folha-pagamento.js'
import { inicializarSolicitacoes } from './modules/solicitacoes.js'
import { inicializarAlmoxarifado, renderizarDashboardAlmoxarifado } from './modules/almoxarifado.js'
import { inicializarProdutosServicos } from './modules/produtos-servicos.js'
import { inicializarEmbarcacoes } from './modules/embarcacoes.js'
import { inicializarRelatorios } from './modules/relatorios.js'
import { inicializarOrdensServico } from './modules/ordens-servico.js'
import { listarCertificados, urlPdfCertificado, badgeStatusCertificado, nomeTipoCertificado } from './modules/certificados.js'
import { inicializarPerfil } from './modules/perfil.js'
import { inicializarAuditoria } from './modules/auditoria.js'
import { inicializarEmpresas } from './modules/empresas.js'
import { inicializarControleImc } from './modules/controle-imc.js'
import { inicializarIndicadores, renderizarDashboardIndicadores } from './modules/indicadores.js'
import { esc } from './modules/html.js'


let favoritos = JSON.parse(localStorage.getItem('favoritos')) || [];
let certificados = JSON.parse(localStorage.getItem('certificados')) || [];
let formularioAtualCarregado = null;


// ===== AUTENTICAÇÃO =====
const usuarioLogado = JSON.parse(localStorage.getItem('ns_usuario') || 'null')
const perfilLogado = usuarioLogado?.perfil || 'usuario'

// ===== PERMISSÕES DE TELA POR PERFIL =====
// Elementos da sidebar/topbar marcados com data-perm="admin,gerente,..." só
// aparecem pro perfil logado. Restrições de edição por página (o que cada
// perfil pode ALTERAR, não só ver) ficam dentro de cada módulo (js/modules/*),
// perto da lógica que elas afetam.
function aplicarPermissoesInterface() {
    document.querySelectorAll('[data-perm]').forEach(el => {
        // vendedor herda tudo do usuario (mesma regra de temPerfil no backend)
        const perfis = el.dataset.perm.split(',')
        const permitido = perfis.includes(perfilLogado) || (perfilLogado === 'vendedor' && perfis.includes('usuario'))
        el.style.display = permitido ? '' : 'none'
    })
}

window.addEventListener('load', () => {
    // Mostra nome na topbar (desktop) e na sidebar (celular — ver .sidebar-user no CSS)
    if (usuarioLogado) {
        document.querySelectorAll('.usuario-nome-el').forEach(span => {
            span.textContent = `👤 ${usuarioLogado.nome} (${usuarioLogado.perfil})`
        })
    }

    aplicarPermissoesInterface()
    inicializarPerfil()

    // ... resto do load que já existe
})

window.logout = function () {
    localStorage.removeItem('ns_token')
    localStorage.removeItem('ns_usuario')
    window.location.href = './login.html'
}

// ===== RECOLHER A SIDEBAR (COMPUTADOR) =====
// Botão ☰ da topbar. A escolha fica salva neste navegador e é reaplicada pelo
// script do <head> do index.html antes da página aparecer.
window.alternarSidebarDesktop = function () {
    const recolhida = document.documentElement.classList.toggle('sidebar-recolhida')
    try { localStorage.setItem('ns_sidebar_recolhida', recolhida ? '1' : '0') } catch { }
}

// ===== CONTROLE DA SIDEBAR (MOBILE) =====
window.toggleSidebar = function () {
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    sidebar.classList.toggle('show');
    sidebar.classList.toggle('hidden');
    overlay.classList.toggle('show');
}

window.closeSidebar = function () {
    if (window.innerWidth <= 768) {
        const sidebar = document.querySelector('.sidebar');
        const overlay = document.getElementById('sidebar-overlay');
        sidebar.classList.remove('show');
        sidebar.classList.add('hidden');
        overlay.classList.remove('show');
    }
}

window.abrirPagina = function (event, id) {
    console.log('abrirPagina chamado com id:', id)

    event.preventDefault()

    document.querySelectorAll(".page").forEach(p => {
        p.classList.remove("active")
    })

    document.getElementById(id).classList.add("active")

    closeSidebar();

    if (id === 'certificados') {
        voltarParaListaCertificados(event);
        atualizarTabelaCertificados();
    }

    if (id === 'ocs') {
        inicializarOCs();
    }

    if (id === 'estoqueLocacao') {
        inicializarEstoque('locacao')
    }

    if (id === 'estoqueVendas') {
        inicializarEstoque('venda')
    }
    if (id === 'pessoas') {
        inicializarClientes()
    }

    if (id === 'contratos') {
        inicializarContratos()
    }

    if (id === 'vendas') {
        inicializarVendas()
    }

    if (id === 'orcamentos') {
        inicializarOrcamentos()
    }

    if (id === 'vendasOrcamento') {
        inicializarVendasOrcamento()
    }

    if (id === 'contasReceber') {
        inicializarContasReceber()
    }

    if (id === 'contasPagar') {
        inicializarContasAPagar()
    }

    if (id === 'fornecedores') {
        inicializarFornecedores()
    }

    if (id === 'colaboradores') {
        inicializarColaboradores()
    }

    if (id === 'embarques') {
        inicializarEmbarques()
    }

    if (id === 'folhaPagamento') {
        inicializarFolhaPagamento()
    }

    if (id === 'solicitacoes') {
        inicializarSolicitacoes()
    }

    if (id === 'almoxarifado') {
        inicializarAlmoxarifado()
    }

    if (id === 'produtosServicos') {
        inicializarProdutosServicos()
    }

    if (id === 'auditoria') {
        inicializarAuditoria()
    }

    if (id === 'empresas') {
        inicializarEmpresas()
    }

    if (id === 'controleImc') {
        inicializarControleImc()
    }

    if (id === 'indicadores') {
        inicializarIndicadores()
    }

    if (id === 'embarcacoes') {
        inicializarEmbarcacoes()
    }

    if (id === 'relatorios') {
        inicializarRelatorios()
    }

    if (id === 'os') {
        inicializarOrdensServico()
    }
}

// Resetar sidebar quando redimensionar
window.addEventListener('resize', () => {
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.getElementById('sidebar-overlay');

    if (window.innerWidth > 768) {
        sidebar.classList.remove('show');
        sidebar.classList.remove('hidden');
        overlay.classList.remove('show');
        sidebar.style.transform = '';
    }
});

window.toggleMenu = function (event, id) {
    event.preventDefault()

    document.querySelectorAll(".submenu").forEach(menu => {
        if (menu.id !== id) menu.style.display = "none"
    })

    let menu = document.getElementById(id)
    menu.style.display = menu.style.display === "block" ? "none" : "block"
}

window.toggleFavorito = function (event, id, nome) {
    event.preventDefault();
    event.stopPropagation();

    const btn = event.target;
    const index = favoritos.findIndex(f => f.id === id);

    if (index > -1) {
        favoritos.splice(index, 1);
        btn.classList.remove("favorited");
        btn.textContent = "☆";
    } else {
        favoritos.push({ id: id, nome: nome });
        btn.classList.add("favorited");
        btn.textContent = "★";
    }

    localStorage.setItem('favoritos', JSON.stringify(favoritos));
    atualizarFavoritos();
}

function atualizarFavoritos() {
    const lista = document.getElementById('favoritos-list');

    if (favoritos.length === 0) {
        lista.innerHTML = '<li style="text-align: center; color: #999; padding: 20px;">Nenhum favorito adicionado ainda</li>';
    } else {
        lista.innerHTML = favoritos.map(fav => `
            <li>
                <a href="#" onclick="abrirPagina(event, '${fav.id}')" style="color: var(--acento); text-decoration: none; flex: 1;">
                    ${esc(fav.nome)}
                </a>
                <button class="remove-favorito" onclick="removerFavorito(event, '${fav.id}')">✕</button>
            </li>
        `).join('');
    }
}

window.removerFavorito = function (event, id) {
    event.preventDefault();
    event.stopPropagation();

    favoritos = favoritos.filter(f => f.id !== id);
    localStorage.setItem('favoritos', JSON.stringify(favoritos));

    const btn = document.querySelector(`button[onclick*="toggleFavorito(event, '${id}'"]`);
    if (btn) {
        btn.classList.remove("favorited");
        btn.textContent = "☆";
    }

    atualizarFavoritos();
}

window.addEventListener('load', () => {
    favoritos.forEach(fav => {
        const btn = document.querySelector(`button[onclick*="toggleFavorito(event, '${fav.id}'"]`);
        if (btn) {
            btn.classList.add("favorited");
            btn.textContent = "★";
        }
    });
    atualizarFavoritos();
    atualizarTabelaCertificados();
    renderizarDashboardIndicadores();
    renderizarDashboardInicio();
    renderizarDashboardOCs();
    renderizarDashboardContratos();
    renderizarDashboardEstoque();
    renderizarDashboardAlmoxarifado();
    renderizarDashboardColaboradores();

    // ── Abre OC direto se vier do link do email ──────────────
    const hash = window.location.hash // ex: #oc-42
    if (hash.startsWith('#oc-')) {
        const id = parseInt(hash.replace('#oc-', ''))
        if (!isNaN(id)) {
            inicializarOCs()  // monta a página de OCs
            setTimeout(() => {
                editarOC(id)  // abre o formulário da OC
                history.replaceState(null, '', window.location.pathname)
            }, 800)
        }
    }
});

window.toggleNovoRegistroMenu = function (event) {
    event.preventDefault();
    const dropdown = document.getElementById('novo-registro-dropdown');
    dropdown.classList.toggle('show');
}

window.novoRegistroOC = function (event) {
    event.preventDefault()
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'))
    document.getElementById('ocs').classList.add('active')
    abrirFormularioOC()
    document.getElementById('novo-registro-dropdown').classList.remove('show')
}

window.novoRegistroSC = function (event) {
    event.preventDefault()
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'))
    document.getElementById('solicitacoes').classList.add('active')
    abrirFormularioSolicitacao()
    document.getElementById('novo-registro-dropdown').classList.remove('show')
}

window.novoRegistroPedidoAlmox = function (event) {
    event.preventDefault()
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'))
    document.getElementById('almoxarifado').classList.add('active')
    abrirFormularioPedidoAlmox()
    document.getElementById('novo-registro-dropdown').classList.remove('show')
}

window.novoRegistroProdutoAlmox = function (event) {
    event.preventDefault()
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'))
    document.getElementById('almoxarifado').classList.add('active')
    abrirFormularioProdutoAlmox()
    document.getElementById('novo-registro-dropdown').classList.remove('show')
}

window.novoRegistroContrato = function (event) {
    event.preventDefault()
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'))
    document.getElementById('contratos').classList.add('active')
    abrirFormularioContrato()
    document.getElementById('novo-registro-dropdown').classList.remove('show')
}

window.novoRegistroVenda = function (event) {
    event.preventDefault()
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'))
    document.getElementById('vendas').classList.add('active')
    abrirFormularioVenda()
    document.getElementById('novo-registro-dropdown').classList.remove('show')
}

document.addEventListener('click', (event) => {
    const dropdown = document.getElementById('novo-registro-dropdown');
    const menu = document.querySelector('.novo-registro-menu');
    if (!menu.contains(event.target)) {
        dropdown.classList.remove('show');
    }
});

// ===== FUNÇÕES DE CERTIFICADOS =====

// Cada tipo de certificado tem sua própria tabela — o select de tipo ao lado
// do "Novo certificado" escolhe qual, e o botão já cria o certificado do tipo
// selecionado direto, sem menu. Baleeira/Turco ainda são o formulário avulso
// antigo (localStorage); os demais vivem no backend.
const TIPOS_CERTIFICADO_LEGADO = ['baleeira', 'turco'];

window.trocarTipoCertificado = function () {
    const tipo = document.getElementById('cert-tipo-ativo')?.value || 'balsa';
    // Filtros de Ano/Armador/Técnico só existem nos tipos do backend — o
    // formulário avulso antigo não tem esses dados pra filtrar.
    document.querySelectorAll('.cert-filtro-balsa').forEach(el => {
        el.style.display = TIPOS_CERTIFICADO_LEGADO.includes(tipo) ? 'none' : '';
    });
    atualizarTabelaCertificados(1);
}

window.novoCertificadoTipoAtivo = function () {
    const tipo = document.getElementById('cert-tipo-ativo')?.value || 'balsa';
    if (tipo === 'balsa') {
        window.abrirNovoCertificadoAvulso();
    } else if (TIPOS_CERTIFICADO_LEGADO.includes(tipo)) {
        window.carregarFormulario({ preventDefault() { } }, tipo);
    } else {
        window.abrirNovoCertificadoLista(tipo);
    }
}

// Carregar formulário dinamicamente via AJAX
window.carregarFormulario = function (event, tipo) {
    event.preventDefault();

    // Esconder lista
    document.getElementById('certificado-lista-container').style.display = 'none';

    // Carregar formulário
    const container = document.getElementById('formulario-container');

    fetch(`../html/certificados/${tipo}.html`)
        .then(response => {
            if (!response.ok) throw new Error('Arquivo não encontrado');
            return response.text();
        })
        .then(html => {
            container.innerHTML = html;
            container.classList.add('show');
            document.querySelector('.content').style.maxHeight = 'none';
            formularioAtualCarregado = tipo;

            // Se for balsa, preencher data
            if (tipo === 'balsa') {
                const dataEmissao = document.getElementById('data-emissao');
                if (dataEmissao) {
                    setarDataEmissaoHoje();
                }
            }
        })
        .catch(error => {
            console.error('Erro ao carregar formulário:', error);
            container.innerHTML = '<p style="color: red; padding: 20px;">Erro ao carregar formulário</p>';
        });
}

window.voltarParaListaCertificados = function (event) {
    if (event) event.preventDefault();

    document.getElementById('certificado-lista-container').style.display = 'block';
    document.getElementById('formulario-container').innerHTML = '';
    document.getElementById('formulario-container').classList.remove('show');
    document.querySelector('.content').style.maxHeight = 'calc(100vh - 65px)';
    formularioAtualCarregado = null;
}

function setarDataEmissaoHoje() {
    const hoje = new Date().toISOString().split('T')[0];
    const campo = document.getElementById('data-emissao');
    if (campo) {
        campo.value = hoje;
    }
}

window.salvarCertificado = function (event, tipo) {
    event.preventDefault();

    const formId = `form-certificado-${tipo}`;
    const form = document.getElementById(formId);

    if (!form) {
        alert('Formulário não encontrado');
        return;
    }

    const formData = new FormData(form);

    const novoCertificado = {
        id: Date.now(),
        tipo: tipo,
        numero: document.getElementById('numero')?.value || '',
        navio: document.getElementById('navio')?.value || '',
        armador: document.getElementById('armador')?.value || '',
        email: document.getElementById('email')?.value || '',
        modelo: document.getElementById('modelo')?.value || '',
        fabricante: document.getElementById('fabricante')?.value || '',
        portoRegistro: document.getElementById('porto-registro')?.value || '',
        telefone: document.getElementById('telefone')?.value || '',
        numeroSerie: document.getElementById('numero-serie')?.value || '',
        capacidade: document.getElementById('capacidade')?.value || '',
        classe: document.getElementById('classe')?.value || '',
        dataFabricacao: document.getElementById('data-fabricacao')?.value || '',
        dataEmissao: document.getElementById('data-emissao')?.value || '',
        formData: Object.fromEntries(formData)
    };

    certificados.push(novoCertificado);
    localStorage.setItem('certificados', JSON.stringify(certificados));

    voltarParaListaCertificados();
    atualizarTabelaCertificados();

    alert('Certificado salvo com sucesso!');
}

// Balsa (fluxo OS → Relatório → Certificado ou avulso) e os certificados de
// lista (respiração, cilindros, coletes — ver js/modules/certificados.js) vêm
// do backend; baleeira/turco ainda são o formulário avulso antigo salvo em
// localStorage — cada tipo tem sua própria tabela (troca no select
// #cert-tipo-ativo), em vez de aparecerem todos juntos numa lista só.
let paginaAtualCertificados = 1;

async function atualizarTabelaCertificados(pagina = 1) {
    paginaAtualCertificados = pagina;
    const tipo = document.getElementById('cert-tipo-ativo')?.value || 'balsa';
    if (TIPOS_CERTIFICADO_LEGADO.includes(tipo)) {
        renderizarTabelaCertificadosLegado(tipo);
    } else {
        await renderizarTabelaCertificadosBackend(tipo, pagina);
    }
}
// Exposta em window — os inputs de filtro (Navio/Armador/Técnico) chamam via
// oninput inline no HTML, que roda no escopo global, não no do módulo.
window.atualizarTabelaCertificados = atualizarTabelaCertificados;

async function renderizarTabelaCertificadosBackend(tipo, pagina) {
    const tabela = document.getElementById('tabela-certificados');
    const nomeTipo = tipo === 'balsa' ? 'balsa' : (await nomeTipoCertificado(tipo)).toLowerCase();
    const filtros = {
        tipo,
        numero: document.getElementById('filtro-cert-numero')?.value.trim() || '',
        ano: document.getElementById('filtro-cert-ano')?.value.trim() || '',
        navio: document.getElementById('filtro-cert-navio')?.value.trim() || '',
        armador: document.getElementById('filtro-cert-armador')?.value.trim() || '',
        tecnico: document.getElementById('filtro-cert-tecnico')?.value.trim() || '',
        pagina,
    };
    const { certificados: reais, total, totalPaginas } = await listarCertificados(filtros);

    const contador = document.getElementById('contador-certificados');
    if (contador) {
        contador.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <span>${total} certificado(s) de ${nomeTipo} encontrado(s)</span>
                <div style="display:flex; gap:8px; align-items:center;">
                    <button class="btn btn-sm btn-secondary" onclick="atualizarTabelaCertificados(${pagina - 1})" ${pagina <= 1 ? 'disabled' : ''}>← Anterior</button>
                    <span>Página ${pagina} de ${totalPaginas || 1}</span>
                    <button class="btn btn-sm btn-secondary" onclick="atualizarTabelaCertificados(${pagina + 1})" ${pagina >= (totalPaginas || 1) ? 'disabled' : ''}>Próxima →</button>
                </div>
            </div>
        `;
    }

    if (reais.length === 0) {
        tabela.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #999; padding: 30px;">Nenhum certificado de ${nomeTipo} encontrado</td></tr>`;
        return;
    }

    tabela.innerHTML = reais.map(cert => {
        const dataEmissao = cert.dataEmissao ? new Date(cert.dataEmissao).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'
        const armador = cert.armador || cert.embarcacao?.armador?.nome || cert.embarcacao?.armadorNome || '-'
        const tecnico = (cert.relatorio && cert.tipo === 'balsa' ? cert.relatorio.tecnicoNome : cert.dadosTecnicos?.tecnicoNome)
            || (cert.relatorio?.criadoPor?.nome || cert.criadoPor?.nome) || '-'
        return `
            <tr>
                <td style="cursor:pointer;" onclick="abrirCertificado(${cert.id})">${esc(cert.numero)}</td>
                <td style="cursor:pointer;" onclick="abrirCertificado(${cert.id})">${esc(cert.navio || cert.embarcacao?.nome || '-')}</td>
                <td>${esc(armador)}</td>
                <td>${esc(tecnico)}</td>
                <td>${badgeStatusCertificado(cert.status)}</td>
                <td>${dataEmissao}</td>
                <td class="col-acoes">
                    <div style="display:flex; flex-wrap:wrap; gap:6px;">
                        <button class="btn btn-sm btn-info" onclick="abrirCertificado(${cert.id})">Editar</button>
                        <a class="btn btn-sm btn-secondary" href="${urlPdfCertificado(cert.id)}" target="_blank">PDF</a>
                        ${(perfilLogado === 'admin' || perfilLogado === 'gerente') ? `
                            ${cert.status !== 'cancelado' ? `<button class="btn btn-sm btn-warning" onclick="cancelarCertificado(${cert.id})">Cancelar</button>` : ''}
                            <button class="btn btn-sm btn-danger" onclick="excluirCertificado(${cert.id})">Excluir</button>
                        ` : ''}
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

const LABEL_TIPO_CERTIFICADO_LEGADO = { baleeira: 'baleeira', turco: 'turco' };

// Baleeira/Turco: sem contador nem paginação (lista pequena, local no
// navegador), com filtro simples client-side por número/navio.
function renderizarTabelaCertificadosLegado(tipo) {
    const tabela = document.getElementById('tabela-certificados');
    const contador = document.getElementById('contador-certificados');
    if (contador) contador.innerHTML = '';

    const numero = (document.getElementById('filtro-cert-numero')?.value || '').trim().toLowerCase();
    const navio = (document.getElementById('filtro-cert-navio')?.value || '').trim().toLowerCase();

    let lista = certificados.filter(c => c.tipo === tipo);
    if (numero) lista = lista.filter(c => (c.numero || '').toLowerCase().includes(numero));
    if (navio) lista = lista.filter(c => (c.navio || '').toLowerCase().includes(navio));

    if (lista.length === 0) {
        tabela.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #999; padding: 30px;">Nenhum certificado de ${LABEL_TIPO_CERTIFICADO_LEGADO[tipo] || tipo} encontrado</td></tr>`;
        return;
    }

    tabela.innerHTML = lista.map(cert => {
        const dataEmissao = new Date(cert.dataEmissao).toLocaleDateString('pt-BR');
        return `
            <tr>
                <td style="cursor:pointer;" onclick="editarCertificado(${cert.id})">${esc(cert.numero)}</td>
                <td style="cursor:pointer;" onclick="editarCertificado(${cert.id})">${esc(cert.navio)}</td>
                <td>-</td>
                <td>-</td>
                <td>-</td>
                <td>${dataEmissao}</td>
                <td class="col-acoes">
                    <div style="display:flex; flex-wrap:wrap; gap:6px;">
                        <button class="btn btn-sm btn-info" onclick="editarCertificado(${cert.id})">Editar</button>
                        <button class="btn btn-sm btn-danger" onclick="deletarCertificado(${cert.id})">Deletar</button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

window.editarCertificado = function (id) {
    alert('Função de edição em desenvolvimento');
}

window.deletarCertificado = function (id) {
    if (confirm('Tem certeza que deseja deletar este certificado?')) {
        certificados = certificados.filter(c => c.id !== id);
        localStorage.setItem('certificados', JSON.stringify(certificados));
        atualizarTabelaCertificados();
    }
}