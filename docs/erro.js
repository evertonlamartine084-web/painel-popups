/** Erro com mensagem escrita para quem usa o painel. `detalhe` vai só para o console. */
export class ErroPainel extends Error {
  constructor(mensagem, { campos, detalhe, sessao, cota } = {}) {
    super(mensagem);
    Object.assign(this, { campos, detalhe, sessao, cota });
  }
}
export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
