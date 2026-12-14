import { MARCAS } from './marcas.js';
import { validar, gerarJs, instante, FREQUENCIAS, CORES_BOTAO } from './gerador.js';
import { CONFIG } from './config.js';
import { Google } from './google.js';
import { Gtm } from './gtm.js';
import { GtmDemo } from './gtm-demo.js';
import { Servico } from './servico.js';
import { enviarImagem as subirImagem, esperarNoAr, verImagem, temChave, guardarChave } from './imagens.js';
import { ErroPainel } from './erro.js';

const demo = !CONFIG.clienteGoogle;
const google_ = demo ? null : new Google(CONFIG.clienteGoogle);
const servico = new Servico(demo ? new GtmDemo({ atraso: 150 }) : new Gtm(google_));

const $ = (s, r = document) => r.querySelector(s);
const app = $('#app'); const caixa = $('#caixa');
const SITES = Object.keys(MARCAS);

/** Cria elementos. Texto sempre entra como texto, nunca como HTML. */
function h(tag, atr = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(atr ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false));
  return e;
}
const bola = (k, cls = '') => h('span', { class: `bola ${cls}`, style: `--cor:${MARCAS[k].cor}`, title: MARCAS[k].nome, role: 'img', 'aria-label': MARCAS[k].nome }, h('span', { 'aria-hidden': 'true' }, MARCAS[k].sigla));
const botao = (txt, fn, cls = 'bt') => h('button', { type: 'button', class: cls, onclick: fn }, txt);

/** Mensagem para a pessoa; o detalhe técnico vai para o console. */
function explicar(e) {
  console.error(e.detalhe ?? e);
  return e.campos ? Object.values(e.campos)[0] : e instanceof ErroPainel ? e.message : 'Algo deu errado. Tente de novo.';
}

let tempoAviso;
function avisar(t) { const a = $('#aviso'); a.textContent = t; clearTimeout(tempoAviso); tempoAviso = setTimeout(() => { a.textContent = ''; }, 5000); }

// ---------------------------------------------------------------- datas (sempre no horário de Brasília)
const fmt = (o) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...o });
const diaLocal = (mais = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(Date.now() + mais * 864e5);
const horaLocal = () => fmt({ hour: '2-digit', minute: '2-digit', hour12: false }).format(Date.now());
const porExtenso = (l) => { const d = instante(l); return `${fmt({ weekday: 'short', day: '2-digit', month: '2-digit' }).format(d).replace('.', '')} às ${l.slice(11)}`; };
function duracao(ini, fim) {
  const m = Math.round((instante(fim) - instante(ini)) / 6e4);
  if (m < 60) return `${m} minutos`;
  const hs = Math.round(m / 60);
  if (hs < 24) return hs === 1 ? '1 hora' : `${hs} horas`;
  const d = Math.round(hs / 24);
  return d === 1 ? '1 dia' : `${d} dias`;
}

let popups = [];
let saindo = null; // função que pergunta antes de abandonar um formulário alterado

function moldura(...conteudo) {
  app.replaceChildren(
    h('header', { class: 'topo' }, h('strong', {}, 'Painel de Popups'), demo ? null : botao('Sair', async () => { if (saindo?.() && !await perguntarSaida()) return; google_.sair(); telaLogin(); }, '')),
    demo ? h('div', { class: 'demo' }, 'Demonstração: pode testar à vontade, nada vai para os sites.') : '',
    h('main', {}, ...conteudo));
  scrollTo(0, 0);
}

function telaLogin(aviso = '') {
  saindo = null;
  const msg = h('p', { class: 'msg', role: 'alert' }, aviso);
  const b = botao('Entrar com o Google', async () => {
    msg.textContent = ''; b.disabled = true;
    try { await google_.entrar(); telaLista(true); } catch (e) { msg.textContent = explicar(e); b.disabled = false; }
  });
  app.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'bolas' }, SITES.map((k) => bola(k))), h('h1', {}, 'Painel de Popups'),
    h('p', { class: 'dica' }, 'Use a conta Google que tem acesso ao Tag Manager dos sites. Na janela do Google, marque todas as permissões.'), b, msg));
  google_.carregar().catch((e) => { msg.textContent = explicar(e); });
}

// ---------------------------------------------------------------- lista
function situacao(p) {
  const agora = Date.now(); const l = Object.values(p.sites);
  if (agora > instante(p.fim)) return ['Encerrado', ''];
  if (l.every((s) => s.pausado)) return ['Pausado', 'pa'];
  return agora < instante(p.inicio) ? ['Agendado', 'ag'] : ['No ar', 'ar'];
}

async function telaLista(novo = false) {
  saindo = null;
  const corpo = h('div', {}, h('p', {}, 'Buscando os popups…'));
  moldura(h('div', { class: 'cabeca' }, h('h1', {}, 'Seus popups'),
    h('div', { class: 'bolas' }, botao('Atualizar lista', () => telaLista(true), 'bt leve'), botao('Criar popup', () => telaEditor()))), corpo);
  let r;
  r = await servico.listar({ novo });
  if (r.falhas.some((f) => f.sessao)) { telaLogin('Sua entrada venceu. Entre de novo.'); return; }
  popups = r.popups;
  corpo.replaceChildren(
    ...r.falhas.map((f) => h('p', { class: 'alerta' }, `${MARCAS[f.marca].nome}: ${f.mensagem}`)),
    popups.length ? h('ul', { class: 'lista' }, popups.map(linha))
      : r.falhas.length ? '' : h('div', { class: 'vazio' }, h('h2', {}, 'Nenhum popup por aqui ainda'), h('p', {}, 'Crie o primeiro: escolha os sites, envie a imagem, escreva o texto e diga o dia em que começa e termina.'), botao('Criar popup', () => telaEditor())));
}

function linha(p) {
  const [st, cls] = situacao(p); const sites = Object.entries(p.sites);
  const arte = sites.find(([, s]) => s.arte)?.[1].arte;
  const acabou = Date.now() > instante(p.fim); const pausado = sites.every(([, s]) => s.pausado);
  const mini = h('div', { class: 'mini' }, p.titulo || p.botao);
  return h('li', {},
    arte ? h('img', { class: 'mini', src: verImagem(arte), alt: '', onerror: (e) => e.target.replaceWith(mini) }) : mini,
    h('div', {}, h('span', { class: `st ${cls}` }, st), h('h2', {}, p.nome),
      h('p', { class: 'quando' }, `De ${porExtenso(p.inicio)} até ${porExtenso(p.fim)}`),
      h('div', { class: 'bolas' }, sites.map(([k, s]) => bola(k, `p ${s.pausado ? 'off' : ''}`)))),
    h('div', { class: 'acoes' },
      botao('Editar', () => telaEditor(p), 'lk'), botao('Usar de novo', () => telaEditor(p, true), 'lk'),
      acabou ? null : pausado ? botao('Colocar no ar', () => confirmarAcao(p, 'ativar'), 'lk') : botao('Tirar do ar', () => confirmarAcao(p, 'pausar'), 'lk'),
      botao('Excluir', () => confirmarAcao(p, 'excluir'), 'lk perigo')));
}

function confirmarAcao(p, acao) {
  const t = {
    pausar: ['Tirar do ar?', 'Os jogadores param de ver este popup. Ele fica guardado e pode voltar quando você quiser.', 'Tirar do ar', 'Fora do ar.'],
    ativar: ['Colocar no ar?', 'Ele volta a aparecer dentro das datas marcadas.', 'Colocar no ar', 'De volta ao ar.'],
    excluir: ['Excluir este popup?', 'Ele sai dos sites e some desta lista. Para só parar de mostrar, use "Tirar do ar".', 'Excluir', 'Popup excluído.'],
  }[acao];
  abrirCaixa(h('h2', {}, t[0]), h('p', {}, h('b', {}, p.nome)), h('p', {}, t[1]),
    h('div', { class: 'pe' }, botao('Cancelar', () => caixa.close(), 'bt leve'),
      botao(t[2], () => executar(t[2], Object.keys(p.sites).map((k) => ({ k, fazer: () => servico.acao(k, p.id, acao) })), t[3]), `bt ${acao === 'excluir' ? 'perigo' : ''}`)));
}

// ---------------------------------------------------------------- execução site por site
function abrirCaixa(...c) { caixa.replaceChildren(...c.filter(Boolean)); caixa.oncancel = null; if (!caixa.open) caixa.showModal(); }
const segurar = (e) => { e.preventDefault(); e.returnValue = ''; };

async function executar(titulo, tarefas, fim) {
  if (!demo) try { await google_.garantir(); } catch (e) { avisar(explicar(e)); return; }
  const linhas = tarefas.map(({ k }) => { const p = h('p', {}, 'Na fila'); return { li: h('li', { class: 'espera' }, bola(k), h('div', {}, h('b', {}, MARCAS[k].nome), p)), p }; });
  const pe = h('div', { class: 'pe' });
  const dica = h('p', { role: 'status' }, 'Pode levar até 2 minutos. Não feche esta página.');
  abrirCaixa(h('h2', {}, titulo), dica, h('ul', { class: 'passos' }, linhas.map((l) => l.li)), pe);
  caixa.oncancel = (e) => e.preventDefault();
  addEventListener('beforeunload', segurar);
  const falhas = [];
  for (const [i, t] of tarefas.entries()) {
    const { li, p } = linhas[i];
    li.className = 'indo'; p.textContent = 'Fazendo…';
    try { await t.fazer(); li.className = 'ok'; p.textContent = 'Pronto'; }
    catch (e) { li.className = 'falhou'; p.textContent = explicar(e); falhas.push(t); }
  }
  removeEventListener('beforeunload', segurar);
  if (falhas.length) {
    dica.textContent = falhas.length === tarefas.length ? 'Não deu certo. Nada mudou nos sites abaixo.' : 'Deu certo em parte dos sites. Tente de novo nos que faltaram.';
    pe.append(botao('Fechar', () => { caixa.close(); if (falhas.length < tarefas.length) telaLista(true); }, 'bt leve'), botao('Tentar de novo', () => executar(titulo, falhas, fim)));
  } else {
    dica.textContent = demo ? `${fim} (demonstração)` : `${fim} Os sites podem levar alguns minutos para mostrar a mudança.`;
    const b = botao('Ver meus popups', () => { caixa.close(); telaLista(true); }); pe.append(b); b.focus();
    caixa.oncancel = () => telaLista(true);
  }
}

// ---------------------------------------------------------------- editor
const novoId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => 'abcdefghijklmnopqrstuvwxyz234567'[b % 32]).join('');

function estadoInicial(p, copia) {
  const vazio = { id: novoId(), rev: 1, nome: '', titulo: '', corpo: '', botao: '', cor: 'verde', rodape: '', inicio: `${diaLocal()}T00:00`, fim: `${diaLocal()}T23:59`, freq: 'dia', contador: false, pararPix: false, primeiro: false, marcados: [], artes: {}, links: {}, arteUnica: true, linkUnico: true, antes: [], rever: false };
  if (!p) return vazio;
  const ks = Object.keys(p.sites); const pega = (c) => Object.fromEntries(ks.map((k) => [k, p.sites[k][c]]));
  const artes = pega('arte'); const links = pega('link');
  const igual = (o) => new Set(Object.values(o)).size <= 1;
  const e = { ...vazio, ...p, marcados: ks, artes: { ...artes, todos: artes[ks[0]] }, links: { ...links, todos: links[ks[0]] }, arteUnica: igual(artes), linkUnico: igual(links), antes: ks };
  delete e.sites;
  return copia ? { ...e, id: vazio.id, rev: 1, nome: `${p.nome} (cópia)`.slice(0, 60), inicio: vazio.inicio, fim: vazio.fim, antes: [] } : e;
}

function montar(e) {
  const sites = Object.fromEntries(e.marcados.map((k) => [k, { arte: (e.arteUnica ? e.artes.todos : e.artes[k]) || '', link: (e.linkUnico ? e.links.todos : e.links[k]) ?? '/creditos' }]));
  return { ...e, rev: e.rev + (e.antes.length && e.rever ? 1 : 0), sites };
}

/** Reduz a foto para 1200 px. GIF passa direto para não perder a animação. */
async function prepararImagem(arq) {
  if (!/^image\/(jpeg|png|webp|gif)$/.test(arq.type)) throw new ErroPainel('Use uma imagem JPG, PNG, WEBP ou GIF.');
  if (arq.size > 25e6) throw new ErroPainel('A imagem é grande demais. Use uma de até 25 MB.');
  let blob = arq;
  if (arq.type !== 'image/gif') {
    const bmp = await createImageBitmap(arq).catch(() => { throw new ErroPainel('Não deu para abrir essa imagem. Tente outra.'); });
    const f = Math.min(1, 1200 / bmp.width);
    const c = h('canvas'); c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    const x = c.getContext('2d'); x.fillStyle = '#0E1017'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  }
  return new Promise((ok, no) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = no; l.readAsDataURL(blob); });
}

function telaEditor(p, copia = false) {
  const e = estadoInicial(p, copia); const editando = !!p && !copia;
  let mudou = false; let enviando = 0; let tentou = false; let visto = e.marcados[0];
  const caixas = new Map(); // campo → elemento que recebe a mensagem de erro

  const tocar = () => { mudou = true; redesenhar(); };
  /** Um campo com rótulo, dica e lugar para o erro. */
  function campo(chave, rotulo, controle, dica, id) {
    const msg = h('p', { class: 'msg', hidden: true, id: `m-${chave}` });
    const c = h('div', { class: 'campo' }, rotulo ? h(id ? 'label' : 'span', { class: 'rot', for: id }, rotulo) : null, controle, dica ? h('p', { class: 'dica' }, dica) : null, msg);
    caixas.set(chave, { c, msg });
    return c;
  }
  const txt = (chave, rotulo, dica, max, tag = 'input', exemplo = '') => campo(chave, rotulo,
    h(tag, { id: `c-${chave}`, type: tag === 'input' ? 'text' : null, maxlength: max, placeholder: exemplo, value: e[chave], oninput: (x) => { e[chave] = x.target.value; tocar(); } }), dica, `c-${chave}`);
  const marcar = (chave, rotulo, dica) => h('label', { class: 'opc' }, h('input', { type: 'checkbox', checked: e[chave], onchange: (x) => { e[chave] = x.target.checked; tocar(); } }), h('span', {}, rotulo, dica ? h('small', {}, dica) : null));

  // Sites
  const sites = h('div', { class: 'sites' }, SITES.map((k) => h('label', { class: 'site' },
    h('input', { type: 'checkbox', checked: e.marcados.includes(k), onchange: (x) => {
      e.marcados = SITES.filter((s) => (s === k ? x.target.checked : e.marcados.includes(s)));
      if (x.target.checked || !e.marcados.includes(visto)) visto = x.target.checked ? k : e.marcados[0];
      desenharImagens(); desenharLinks(); tocar();
    } }), bola(k), MARCAS[k].nome)));

  // Imagem
  const zonaImg = h('div');
  function enviarImagem(k) {
    const z = h('div', { class: 'solta' });
    const pintar = (estado) => {
      const arte = e.artes[k];
      z.replaceChildren(...(estado ? [estado] : arte ? [h('img', { src: verImagem(arte), alt: 'Imagem enviada' }), h('span', {}, 'Clique para trocar')] : [h('span', {}, h('b', {}, 'Clique para escolher a imagem'), h('br'), 'ou arraste até aqui')]),
        h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif', 'aria-label': k === 'todos' ? 'Imagem do popup' : `Imagem do ${MARCAS[k].nome}`, disabled: !!estado, onchange: (x) => receber(x.target.files[0]) }));
    };
    async function receber(arq) {
      if (!arq) return;
      if (!demo && !temChave() && !await pedirChave()) { pintar(); return; }
      enviando++; pintar('Enviando a imagem…'); redesenhar();
      try { e.artes[k] = await subirImagem(await prepararImagem(arq), demo); mudou = true; } catch (x) { avisar(explicar(x)); }
      enviando--; desenharImagens(); redesenhar();
    }
    for (const ev of ['dragover', 'dragleave', 'drop']) z.addEventListener(ev, (x) => { x.preventDefault(); z.classList.toggle('sobre', ev === 'dragover'); if (ev === 'drop') receber(x.dataTransfer.files[0]); });
    pintar();
    const colado = h('input', { type: 'text', inputmode: 'url', placeholder: 'https://', 'aria-label': 'Link da imagem', hidden: true, oninput: (x) => { e.artes[k] = x.target.value.trim(); pintar(); tocar(); } });
    return h('div', {}, z, botao('Colar o link de uma imagem', (x) => { x.target.hidden = true; colado.hidden = false; colado.style.marginTop = '8px'; colado.focus(); }, 'lk'), colado);
  }
  function limparErros(prefixo) { for (const c of [...caixas.keys()]) if (c.startsWith(prefixo)) caixas.delete(c); }
  const porSite = (prefixo, fazer) => e.marcados.map((k) => h('div', { class: 'porsite' }, bola(k), campo(`${prefixo}.${k}`, null, fazer(k))));
  function desenharImagens() {
    limparErros('arte');
    zonaImg.replaceChildren(...(e.arteUnica || !e.marcados.length ? [campo('arte', null, enviarImagem('todos'), 'Deitada fica melhor, por exemplo 1200 × 800.')] : porSite('arte', enviarImagem)),
      e.arteUnica && e.artes.todos ? botao('Remover imagem', () => { e.artes.todos = ''; desenharImagens(); tocar(); }, 'lk') : '');
  }

  // Link
  const zonaLink = h('div');
  function escolherLink(k) {
    e.links[k] ??= '/creditos';
    const outro = h('input', { type: 'text', inputmode: 'url', placeholder: 'https://', 'aria-label': 'Endereço do link', value: e.links[k] === '/creditos' ? '' : e.links[k], hidden: e.links[k] === '/creditos', oninput: (x) => { e.links[k] = x.target.value; tocar(); } });
    const sel = h('select', { 'aria-label': k === 'todos' ? 'Para onde o botão leva' : `Para onde o botão leva no ${MARCAS[k].nome}`, onchange: () => { const dep = sel.value === 'dep'; outro.hidden = dep; e.links[k] = dep ? '/creditos' : outro.value; if (!dep) outro.focus(); tocar(); } },
      h('option', { value: 'dep' }, 'Tela de depósito do site'), h('option', { value: 'outro' }, 'Outro endereço (WhatsApp, página…)'));
    sel.value = e.links[k] === '/creditos' ? 'dep' : 'outro';
    outro.style.marginTop = '8px';
    return h('div', {}, sel, outro);
  }
  function desenharLinks() {
    limparErros('link');
    zonaLink.replaceChildren(...(e.linkUnico || !e.marcados.length ? [campo('link', null, escolherLink('todos'))] : porSite('link', escolherLink)));
  }
  const separar = (chave, lista, redes, rotulo) => h('label', { class: 'opc' }, h('input', { type: 'checkbox', checked: !e[chave], onchange: (x) => {
    e[chave] = !x.target.checked;
    for (const k of SITES) if (x.target.checked) e[lista][k] ||= e[lista].todos ?? (lista === 'links' ? '/creditos' : '');
    redes(); tocar();
  } }), h('span', {}, rotulo));

  // Datas
  const periodo = h('p', { class: 'periodo', role: 'status' });
  const entradas = {};
  function data(chave, rotulo) {
    const mudar = () => { e[chave] = `${entradas[chave].d.value}T${entradas[chave].t.value}`; tocar(); };
    entradas[chave] = { d: h('input', { type: 'date', id: `c-${chave}`, oninput: mudar }), t: h('input', { type: 'time', 'aria-label': `${rotulo}: hora`, oninput: mudar }) };
    return campo(chave, rotulo, h('div', { class: 'par' }, entradas[chave].d, entradas[chave].t), null, `c-${chave}`);
  }
  const porDatas = (i, f) => { e.inicio = i; e.fim = f; for (const c of ['inicio', 'fim']) [entradas[c].d.value, entradas[c].t.value] = e[c].split('T'); };
  const atalho = (r, i, f) => botao(r, () => { porDatas(i(), f()); tocar(); }, '');
  const datas = h('div', { class: 'datas' }, data('inicio', 'Começa no dia'), data('fim', 'Termina no dia'));
  porDatas(e.inicio, e.fim);

  // Prévia
  const quadro = h('iframe', { src: 'previa.html', sandbox: 'allow-scripts', title: 'Prévia do popup no celular', tabindex: '-1' });
  let previaPronta = false; let espera;
  if (telaEditor.ouvir) removeEventListener('message', telaEditor.ouvir);
  addEventListener('message', telaEditor.ouvir = (x) => { if (x.source === quadro.contentWindow && x.data === 'pronta') { previaPronta = true; redesenhar(); } });
  const abas = h('div', { class: 'abas' });

  const resumoErro = h('p', { class: 'msg', role: 'alert' });
  const publicar = botao(editando ? 'Publicar mudanças' : 'Publicar', tentarPublicar);

  function mostrarErros(erros) {
    for (const { c, msg } of caixas.values()) { c.classList.remove('ruim'); msg.hidden = true; }
    for (const [k, m] of Object.entries(erros)) {
      const alvo = caixas.get(k) ?? caixas.get(k.split('.')[0]);
      if (alvo) { alvo.c.classList.add('ruim'); alvo.msg.textContent = m; alvo.msg.hidden = false; }
    }
  }

  function redesenhar() {
    publicar.disabled = enviando > 0;
    const { campanha, erros } = validar(montar(e));
    if (tentou) { mostrarErros(erros); if (!Object.keys(erros).length) resumoErro.textContent = ''; }
    periodo.textContent = erros.inicio || erros.fim || `Aparece de ${porExtenso(e.inicio)} até ${porExtenso(e.fim)}, horário de Brasília. No total: ${duracao(e.inicio, e.fim)}. Entra e sai sozinho.`;
    abas.replaceChildren(...(e.marcados.length > 1 ? e.marcados.map((k) => h('button', { type: 'button', 'aria-pressed': String(k === visto), 'aria-label': `Ver no ${MARCAS[k].nome}`, onclick: () => { visto = k; redesenhar(); } }, bola(k, 'p'))) : []));
    clearTimeout(espera);
    espera = setTimeout(() => {
      if (!previaPronta) return;
      const k = visto ?? 'bo';
      const site = { arte: (e.arteUnica ? e.artes.todos : e.artes[k]) || '', link: '/creditos' };
      const c = { ...campanha, id: 'previa00', sites: { [k]: site }, botao: campanha.botao || 'Texto do botão', titulo: campanha.titulo || (site.arte || campanha.corpo ? '' : 'Seu popup aparece aqui') };
      if (erros.fim || erros.inicio) c.contador = false;
      quadro.contentWindow.postMessage(gerarJs(c, k, { previa: true, arte: verImagem(site.arte) }), '*');
    }, 150);
  }

  function tentarPublicar() {
    tentou = true;
    const dados = montar(e); const { erros } = validar(dados); const n = Object.keys(erros).length;
    mostrarErros(erros);
    resumoErro.textContent = n ? (n === 1 ? 'Falta acertar 1 campo.' : `Falta acertar ${n} campos.`) : '';
    if (n) { const r = $('.ruim', app); r?.scrollIntoView({ block: 'center', behavior: 'smooth' }); r?.querySelector('input,textarea,select')?.focus({ preventScroll: true }); return; }
    const tirar = e.antes.filter((k) => !e.marcados.includes(k));
    const nomes = (l) => new Intl.ListFormat('pt-BR').format(l.map((k) => MARCAS[k].nome));
    abrirCaixa(h('h2', {}, 'Tudo certo para publicar?'),
      h('p', {}, h('b', {}, e.nome)),
      h('p', {}, `Vai para ${nomes(e.marcados)}.`),
      tirar.length ? h('p', {}, `Sai de ${nomes(tirar)}.`) : null,
      h('p', {}, `De ${porExtenso(e.inicio)} até ${porExtenso(e.fim)}.`),
      h('div', { class: 'pe' }, botao('Voltar e revisar', () => caixa.close(), 'bt leve'), botao('Publicar', () => {
        executar('Publicando', [
          ...e.marcados.map((k) => ({ k, fazer: async () => { await esperarNoAr(dados.sites[k].arte); return servico.publicar(k, dados); } })),
          ...tirar.map((k) => ({ k, fazer: () => servico.acao(k, e.id, 'excluir') }))], 'Publicado.');
      })));
  }

  async function voltar() { if (!mudou || await perguntarSaida()) telaLista(); }
  saindo = () => mudou;

  desenharImagens(); desenharLinks();
  moldura(
    h('div', { class: 'cabeca' }, h('h1', {}, editando ? 'Editar popup' : 'Criar popup'), botao('Voltar para a lista', voltar, 'bt leve')),
    h('div', { class: 'editor' },
      h('form', { onsubmit: (x) => x.preventDefault() },
        h('section', { class: 'secao' }, h('h2', {}, 'Em quais sites vai aparecer?'), campo('sites', null, sites),
          txt('nome', 'Nome do popup', 'Só para você achar na lista. Os jogadores não veem.', 60, 'input', 'Ex.: Natal R$ 10')),
        h('section', { class: 'secao' }, h('h2', {}, 'Imagem'), zonaImg, separar('arteUnica', 'artes', desenharImagens, 'Usar uma imagem diferente em cada site')),
        h('section', { class: 'secao' }, h('h2', {}, 'O que está escrito'),
          txt('titulo', 'Título', 'Se a imagem já diz tudo, pode deixar vazio.', 90),
          txt('corpo', 'Texto', 'Para deixar em negrito, coloque entre asteriscos: *R$ 10*', 600, 'textarea'),
          txt('botao', 'Texto do botão', null, 40, 'input', 'Ex.: Depositar agora'),
          campo('cor', 'Cor do botão', h('div', { class: 'cores' }, Object.entries(CORES_BOTAO).map(([k, [a, b]]) => h('label', { style: `background:linear-gradient(${a},${b})`, title: k }, h('input', { type: 'radio', name: 'cor', 'aria-label': k, checked: e.cor === k, onchange: () => { e.cor = k; tocar(); } })))))),
        h('section', { class: 'secao' }, h('h2', {}, 'Para onde o botão leva?'), zonaLink, separar('linkUnico', 'links', desenharLinks, 'Usar um link diferente em cada site')),
        h('section', { class: 'secao' }, h('h2', {}, 'Quando aparece?'), datas,
          h('div', { class: 'atalhos' },
            atalho('Só hoje', () => `${diaLocal()}T00:00`, () => `${diaLocal()}T23:59`),
            atalho('De agora até meia-noite', () => `${diaLocal()}T${horaLocal()}`, () => `${diaLocal()}T23:59`),
            atalho('Amanhã o dia todo', () => `${diaLocal(1)}T00:00`, () => `${diaLocal(1)}T23:59`),
            atalho('7 dias', () => `${diaLocal()}T00:00`, () => `${diaLocal(6)}T23:59`)),
          periodo,
          campo('freq', 'Quantas vezes cada jogador vê', h('select', { id: 'c-freq', onchange: (x) => { e.freq = x.target.value; tocar(); } }, Object.entries(FREQUENCIAS).map(([k, r]) => { const o = h('option', { value: k }, r); o.selected = e.freq === k; return o; })), 'Só aparece para quem está logado. Nunca aparece nas telas de depósito, saque e cadastro.', 'c-freq')),
        h('section', { class: 'secao' }, h('details', { open: e.contador || e.pararPix || e.primeiro || !!e.rodape || editando }, h('summary', {}, 'Mais opções'),
          editando ? marcar('rever', 'Mostrar de novo para quem já viu', 'Marque se a mudança for importante.') : null,
          marcar('contador', 'Mostrar quanto tempo falta', 'Escreve "Termina em 5h20" embaixo do botão.'),
          marcar('pararPix', 'Parar de mostrar para quem já gerou um PIX de depósito', 'Conta a partir da data de começo, no aparelho do jogador.'),
          marcar('primeiro', 'Mostrar antes dos outros popups', 'Os outros esperam este fechar.'),
          txt('rodape', 'Regras em letra pequena', 'O aviso "18+ Jogue com responsabilidade" já aparece sempre.', 300, 'textarea'))),
        h('div', { class: 'barra' }, resumoErro, publicar)),
      h('aside', { class: 'lado' }, abas, h('div', { class: 'cel' }, quadro), h('p', { class: 'dica' }, 'É assim que o jogador vê no celular.'))));
  redesenhar();
}

function perguntarSaida() {
  return new Promise((ok) => {
    const fim = (v) => { caixa.close(); ok(v); };
    abrirCaixa(h('h2', {}, 'Sair sem publicar?'), h('p', {}, 'O que você preencheu será perdido.'), h('div', { class: 'pe' }, botao('Continuar editando', () => fim(false), 'bt leve'), botao('Sair sem publicar', () => fim(true), 'bt perigo')));
    caixa.oncancel = () => ok(false);
  });
}
addEventListener('beforeunload', (e) => { if (saindo?.()) segurar(e); });

/** Uma vez por computador: libera o envio de imagens. Devolve true se deu certo. */
function pedirChave() {
  return new Promise((ok) => {
    const campo = h('input', { type: 'password', id: 'chave', autocomplete: 'off', placeholder: 'github_pat_…' });
    const msg = h('p', { class: 'msg', role: 'alert' });
    const fim = (v) => { caixa.close(); ok(v); };
    abrirCaixa(h('h2', {}, 'Liberar o envio de imagens'), h('p', {}, 'Só precisa fazer uma vez neste computador. Peça a chave ao responsável técnico e cole aqui.'),
      h('div', { class: 'campo' }, h('label', { for: 'chave' }, 'Chave das imagens'), campo), msg,
      h('div', { class: 'pe' }, botao('Cancelar', () => fim(false), 'bt leve'), botao('Salvar chave', async (x) => {
        x.target.disabled = true; msg.textContent = '';
        try { if (!campo.value.trim()) throw new ErroPainel('Cole a chave no campo acima antes de salvar.'); await guardarChave(campo.value.trim()); fim(true); } catch (e) { msg.textContent = explicar(e); x.target.disabled = false; }
      })));
    caixa.oncancel = () => ok(false);
  });
}

// O GitHub Pages não deixa proibir que outro site embuta o painel; então ele se recusa a abrir embutido.
if (window.top === window.self) { if (demo) telaLista(); else telaLogin(); }
