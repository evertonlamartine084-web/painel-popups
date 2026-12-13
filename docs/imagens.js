import { CONFIG } from './config.js';
import { ErroPainel, esperar } from './erro.js';

const GUARDADO = 'painel_chave_imagens';
const { dono, repo, site } = CONFIG.imagens;
const API = `https://api.github.com/repos/${dono}/${repo}`;
/** A imagem leva cerca de 1 minuto para entrar no ar; até lá a prévia usa a cópia local. */
const locais = new Map();
export const verImagem = (url) => locais.get(url) ?? url;

export const temChave = () => !!localStorage.getItem(GUARDADO);
export const esquecerChave = () => localStorage.removeItem(GUARDADO);

const chamar = (rota, chave, op = {}) => fetch(`${API}${rota}`, { ...op, headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${chave}` } })
  .catch(() => { throw new ErroPainel('Sem conexão com o GitHub. Confira a internet e tente de novo.'); });

export async function guardarChave(chave) {
  const r = await chamar('', chave);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.permissions?.push) throw new ErroPainel('Essa chave não serve. Confira se ela tem acesso de escrita ao repositório das imagens.');
  localStorage.setItem(GUARDADO, chave);
}

export async function enviarImagem(dataUrl, demo) {
  const [, tipo, dados] = /^data:image\/(jpeg|gif);base64,(.+)$/.exec(dataUrl) ?? [];
  if (!dados) throw new ErroPainel('Esse arquivo não é uma imagem que dá para usar.');
  const id = `${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID().slice(0, 12)}.${tipo === 'gif' ? 'gif' : 'jpg'}`;
  const url = `${demo ? 'https://demonstracao.invalid' : site}/${id}`;
  if (!demo) {
    const r = await chamar(`/contents/${id}`, localStorage.getItem(GUARDADO), { method: 'PUT', body: JSON.stringify({ message: 'Imagem de popup', content: dados }) });
    if (r.status === 401) { esquecerChave(); throw new ErroPainel('A chave das imagens venceu. Cadastre uma nova.'); }
    if (!r.ok) { console.error('GitHub', r.status, await r.text()); throw new ErroPainel('A imagem não foi aceita pelo GitHub. Tente de novo.'); }
  }
  locais.set(url, dataUrl);
  return url;
}

/** Só publica depois que a imagem estiver mesmo no ar para os jogadores. */
export async function esperarNoAr(url) {
  if (!locais.has(url) || url.startsWith('https://demonstracao.invalid/')) return;
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' }).catch(() => null);
    if (r?.ok) return;
    await esperar(5000);
  }
  throw new ErroPainel('A imagem ainda não entrou no ar. Espere um minuto e tente de novo.');
}
