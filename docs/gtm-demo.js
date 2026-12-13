import { caminho } from './gtm.js';
import { NOME_GATILHO_LOGADO, NOME_GATILHO_PIX } from './marcas.js';

const copia = (o) => structuredClone(o);

/** GTM de mentira, em memória. Serve para experimentar o painel e para os testes. */
export class GtmDemo {
  #c = new Map(); #seq = 1000;
  chamadas = [];
  falharEm = null; // nome do método que deve falhar (testes)

  constructor({ atraso = 0 } = {}) { this.atraso = atraso; }

  async #reg(nome) {
    this.chamadas.push(nome);
    if (this.atraso) await new Promise((r) => setTimeout(r, this.atraso));
    if (this.falharEm === nome) throw new Error(`falha simulada em ${nome}`);
  }
  #do(m) {
    const k = caminho(m);
    if (!this.#c.has(k)) {
      const v = { path: `${k}/versions/1`, containerVersionId: '1', name: 'Inicial',
        tag: [{ tagId: '1', name: 'GUARDA - Popups (deposito + fila)', type: 'html' }],
        trigger: [{ triggerId: m.gatilhoLogado, name: NOME_GATILHO_LOGADO }, { triggerId: m.gatilhoPix, name: NOME_GATILHO_PIX }] };
      this.#c.set(k, { versoes: [v], noAr: v, rascunhos: new Map(), n: 1 });
    }
    return this.#c.get(k);
  }
  #porCaminho(p) { return this.#c.get(p.split('/').slice(0, 4).join('/')); }
  #rasc(p) { const r = this.#porCaminho(p).rascunhos.get(p); if (!r) throw new Error('rascunho inexistente'); return r; }

  async versaoNoAr(m) { await this.#reg('versaoNoAr'); return copia(this.#do(m).noAr); }
  async ultimaVersao(m) { await this.#reg('ultimaVersao'); return copia(this.#do(m).versoes.at(-1)); }
  async listarRascunhos(m) { await this.#reg('listarRascunhos'); return [...this.#do(m).rascunhos.values()].map(({ path, name }) => ({ path, name })); }
  async criarRascunho(m, name) {
    await this.#reg('criarRascunho');
    const c = this.#do(m);
    if (c.rascunhos.size >= 2) throw new Error('limite de rascunhos');
    const r = { path: `${caminho(m)}/workspaces/${++this.#seq}`, name, base: copia(c.versoes.at(-1)) };
    c.rascunhos.set(r.path, r);
    return { path: r.path, name };
  }
  async apagarRascunho(p) { await this.#reg('apagarRascunho'); this.#porCaminho(p).rascunhos.delete(p); }
  async criarTag(p, t) { await this.#reg('criarTag'); const tag = { ...copia(t), tagId: String(++this.#seq) }; this.#rasc(p).base.tag.push(tag); return tag; }
  async atualizarTag(p, id, t) {
    await this.#reg('atualizarTag');
    const l = this.#rasc(p).base.tag; const i = l.findIndex((x) => x.tagId === id);
    if (i < 0) throw new Error('tag inexistente');
    return (l[i] = { ...copia(t), tagId: id });
  }
  async apagarTag(p, id) { await this.#reg('apagarTag'); const r = this.#rasc(p); r.base.tag = r.base.tag.filter((x) => x.tagId !== id); }
  async criarVersao(p, name, notes) {
    await this.#reg('criarVersao');
    const c = this.#porCaminho(p); const r = this.#rasc(p); const id = String(++c.n);
    const v = { ...r.base, path: `${p.split('/').slice(0, 4).join('/')}/versions/${id}`, containerVersionId: id, name, notes };
    c.versoes.push(v); c.rascunhos.delete(p);
    return { containerVersion: copia(v) };
  }
  async publicarVersao(p) {
    await this.#reg('publicarVersao');
    const c = this.#porCaminho(p); c.noAr = c.versoes.find((v) => v.path === p);
    return { containerVersion: copia(c.noAr) };
  }
  async apagarVersao(p) { await this.#reg('apagarVersao'); const c = this.#porCaminho(p); c.versoes = c.versoes.filter((v) => v.path !== p); }
}
