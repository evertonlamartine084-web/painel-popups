import { MARCAS, NOME_GATILHO_LOGADO, NOME_GATILHO_PIX } from './marcas.js';
import { validar, gerarHtml, nomeDaTag, lerTag, HTML_TAG_PIX, NOME_TAG_PIX } from './gerador.js';
import { ErroPainel } from './erro.js';

const RASCUNHO = 'Painel de Popups (automático) ';
const ABANDONADO_MS = 15 * 60_000; // rascunho mais novo pode ser de outra pessoa publicando agora
const CACHE_MS = 60_000;
const SO_LEITURA = ['path', 'accountId', 'containerId', 'workspaceId', 'fingerprint', 'tagManagerUrl'];

const tagHtml = (name, html, gatilho) => ({
  name, type: 'html', paused: false, tagFiringOption: 'oncePerEvent', firingTriggerId: [gatilho],
  parameter: [{ type: 'template', key: 'html', value: html }, { type: 'boolean', key: 'supportDocumentWrite', value: 'false' }],
});

export class Servico {
  #gtm; #cache = new Map(); #filas = new Map();
  constructor(gtm) { this.#gtm = gtm; }

  static marca(chave) {
    if (!Object.hasOwn(MARCAS, chave)) throw new ErroPainel('Site desconhecido.');
    return MARCAS[chave];
  }

  async #noAr(chave, novo) {
    const c = this.#cache.get(chave);
    if (!novo && c && Date.now() - c.em < CACHE_MS) return c.versao;
    const versao = await this.#gtm.versaoNoAr(MARCAS[chave]);
    this.#cache.set(chave, { versao, em: Date.now() });
    return versao;
  }

  /** Junta as tags dos quatro sites em uma lista de popups. Site fora do ar não derruba a lista. */
  async listar({ novo = false } = {}) {
    const popups = new Map(); const falhas = [];
    await Promise.all(Object.keys(MARCAS).map(async (chave) => {
      let versao;
      try { versao = await this.#noAr(chave, novo); }
      catch (e) { falhas.push({ marca: chave, mensagem: e instanceof ErroPainel ? e.message : 'Não deu para consultar este site.', sessao: e.sessao }); console.error(chave, e.detalhe ?? e); return; }
      for (const tag of versao.tag ?? []) {
        const p = lerTag(tag);
        if (!p) continue;
        const { arte, link, pausado, ...comum } = p;
        const atual = popups.get(p.id);
        // Se uma publicação parou no meio, os sites divergem: vale a revisão mais nova.
        if (!atual || comum.rev > atual.rev) popups.set(p.id, { ...comum, sites: atual?.sites ?? {} });
        popups.get(p.id).sites[chave] = { arte, link, pausado };
      }
    }));
    return { popups: [...popups.values()].sort((a, b) => b.inicio.localeCompare(a.inicio)), falhas };
  }

  publicar(chave, bruto) {
    const marca = Servico.marca(chave);
    const { campanha, erros } = validar(bruto);
    if (Object.keys(erros).length) throw new ErroPainel('Confira os campos marcados.', { campos: erros });
    if (!campanha.sites[chave]) throw new ErroPainel('Este popup não foi marcado para esse site.');
    return this.#alterar(chave, `Painel: ${campanha.nome}`, async (versao, rascunho) => {
      const gatilho = (nome, id) => {
        const g = versao.trigger?.find((t) => t.name === nome) ?? versao.trigger?.find((t) => t.triggerId === id);
        if (!g) throw new ErroPainel(`O gatilho "${nome}" não existe no Tag Manager do ${marca.nome}. Avise o responsável técnico.`);
        return g.triggerId;
      };
      const tag = tagHtml(nomeDaTag(campanha), gerarHtml(campanha, chave), gatilho(NOME_GATILHO_LOGADO, marca.gatilhoLogado));
      const atual = versao.tag?.find((t) => lerTag(t)?.id === campanha.id);
      if (atual) await this.#gtm.atualizarTag(rascunho, atual.tagId, tag);
      else await this.#gtm.criarTag(rascunho, tag);

      if (campanha.pararPix) {
        const pix = versao.tag?.find((t) => t.name === NOME_TAG_PIX);
        const nova = tagHtml(NOME_TAG_PIX, HTML_TAG_PIX, gatilho(NOME_GATILHO_PIX, marca.gatilhoPix));
        if (!pix) await this.#gtm.criarTag(rascunho, nova);
        else if (pix.paused) await this.#gtm.atualizarTag(rascunho, pix.tagId, nova);
      }
    });
  }

  acao(chave, id, acao) {
    Servico.marca(chave);
    const verbo = { pausar: 'pausou', ativar: 'ativou', excluir: 'excluiu' }[acao];
    if (!verbo) throw new ErroPainel('Ação desconhecida.');
    return this.#alterar(chave, `Painel: ${verbo} popup ${String(id).slice(0, 8)}`, async (versao, rascunho) => {
      const tag = versao.tag?.find((t) => lerTag(t)?.id === id);
      if (!tag) return acao === 'excluir' ? false : Promise.reject(new ErroPainel('Este popup não está mais neste site. Atualize a lista.'));
      if (acao === 'excluir') return void await this.#gtm.apagarTag(rascunho, tag.tagId);
      if ((tag.paused === true) === (acao === 'pausar')) return false;
      const limpa = Object.fromEntries(Object.entries(tag).filter(([k]) => !SO_LEITURA.includes(k)));
      await this.#gtm.atualizarTag(rascunho, tag.tagId, { ...limpa, paused: acao === 'pausar' });
    });
  }

  /** Uma alteração por vez em cada site. */
  #alterar(chave, nome, editar) {
    const vez = (this.#filas.get(chave) ?? Promise.resolve()).then(() => this.#executar(chave, nome, editar));
    this.#filas.set(chave, vez.catch(() => {}));
    return vez;
  }

  async #executar(chave, nome, editar) {
    const marca = MARCAS[chave]; const gtm = this.#gtm;
    const versao = await this.#noAr(chave, true);
    await this.#conferirUltima(marca, versao);

    let rascunho; let criada;
    try {
      rascunho = (await this.#abrirRascunho(marca)).path;
      if (await editar(versao, rascunho) === false) { await gtm.apagarRascunho(rascunho); return { versao: versao.containerVersionId }; }
      // Outra pessoa pode ter publicado enquanto isso: publicar agora desfaria o que ela fez.
      await this.#conferirUltima(marca, versao);
      const r = await gtm.criarVersao(rascunho, nome.slice(0, 120), 'Feito no Painel de Popups');
      criada = r.containerVersion?.path;
      if (r.compilerError || !criada) throw new ErroPainel('O Tag Manager encontrou um erro no conteúdo e nada foi publicado.');
      rascunho = null; // create_version já apaga o rascunho
      await gtm.publicarVersao(criada);
      this.#cache.delete(chave);
      return { versao: r.containerVersion.containerVersionId };
    } catch (e) {
      this.#cache.delete(chave);
      // Não deixa sobra: um rascunho ocupa vaga e uma versão solta travaria a próxima publicação.
      if (criada) await this.#desfazerVersao(marca, criada);
      if (rascunho) await gtm.apagarRascunho(rascunho).catch((x) => console.error('rascunho ficou no GTM:', x.detalhe ?? x));
      throw e;
    }
  }

  async #conferirUltima(marca, versao) {
    const ultima = await this.#gtm.ultimaVersao(marca);
    if (ultima.containerVersionId !== versao.containerVersionId)
      throw new ErroPainel(`Há uma versão mais nova (${ultima.containerVersionId}) no Tag Manager do ${marca.nome}. Se outra pessoa está publicando, espere um minuto e tente de novo. Se continuar, essa versão ficou sem publicar: publique ou apague lá.`);
  }

  /** Se a publicação falhou por queda de rede, ela pode ter entrado: a versão no ar nunca é apagada. */
  async #desfazerVersao(marca, path) {
    try {
      const noAr = await this.#gtm.versaoNoAr(marca);
      if (noAr.path !== path) await this.#gtm.apagarVersao(path);
    } catch (x) { console.error('versão ficou no GTM:', path, x.detalhe ?? x); }
  }

  async #abrirRascunho(marca) {
    const criar = () => this.#gtm.criarRascunho(marca, RASCUNHO + Date.now());
    try { return await criar(); }
    catch (e) {
      if (e.cota || e.sessao) throw e;
      const velhos = (await this.#gtm.listarRascunhos(marca))
        .filter((r) => r.name.startsWith(RASCUNHO) && Date.now() - Number(r.name.slice(RASCUNHO.length)) > ABANDONADO_MS);
      if (!velhos.length) throw new ErroPainel(`Não deu para abrir um rascunho no Tag Manager do ${marca.nome}. Pode ser falta de permissão ou excesso de espaços de trabalho abertos lá.`, { detalhe: e.detalhe ?? e.message });
      for (const v of velhos) await this.#gtm.apagarRascunho(v.path);
      return criar();
    }
  }
}
