import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { validar, gerarHtml, gerarJs, lerTag, nomeDaTag, LIMITE_GTM } from '../docs/gerador.js';

export const base = (mais = {}) => ({
  id: 'abcd1234', rev: 1, nome: 'Natal', titulo: 'Oi', corpo: 'Ganhe *R$10*', botao: 'Depositar', cor: 'verde',
  inicio: '2020-01-01T00:00', fim: '2099-12-25T23:59', freq: 'dia',
  sites: { bo: { arte: 'https://iili.io/a.jpg', link: '/creditos' } }, ...mais,
});

test('popup válido passa', () => assert.deepEqual(validar(base()).erros, {}));

test('recusa link do site de outra marca', () => {
  const { erros } = validar(base({ sites: { bo: { arte: '', link: 'https://www.showpix.club/creditos' } } }));
  assert.match(erros['link.bo'], /Showpix/);
});

test('recusa links perigosos e completa https', () => {
  for (const link of ['javascript:alert(1)', '//mal.com', '/\\mal.com', 'http://x.com', ''])
    assert.ok(validar(base({ sites: { bo: { link } } })).erros['link.bo'], link);
  assert.equal(validar(base({ sites: { bo: { link: 'chat.whatsapp.com/abc' } } })).campanha.sites.bo.link, 'https://chat.whatsapp.com/abc');
});

test('recusa datas invertidas ou vencidas', () => {
  assert.ok(validar(base({ fim: '2019-01-01T00:00' })).erros.fim);
  assert.ok(validar(base({ fim: '2021-01-01T00:00' })).erros.fim);
});

test('texto malicioso não escapa do script nem vira variável do GTM, e volta igual', () => {
  const mau = '</script><img src=x onerror=alert(1)> {{Variavel}} */ /*FIM*/ "aspas" \\ fim}}';
  const c = validar(base({ corpo: mau, titulo: mau, rodape: mau })).campanha;
  const html = gerarHtml(c, 'bo');
  assert.equal(html.match(/<\/script/g).length, 1);
  assert.ok(!html.includes('{{'), 'não pode haver {{ em lugar nenhum da tag');
  const lido = lerTag({ name: nomeDaTag(c), parameter: [{ key: 'html', value: html }] });
  assert.equal(lido.corpo, c.corpo);
  assert.equal(lido.titulo, c.titulo);
  assert.equal(lido.nome, 'Natal');
  new vm.Script(gerarJs(c, 'bo'));
});

test('cabe com folga no limite do GTM e não vaza o nome interno', () => {
  const html = gerarHtml(validar(base({ nome: 'Segredo interno', corpo: 'é'.repeat(600) })).campanha, 'bo');
  assert.ok(html.length < LIMITE_GTM / 4, String(html.length));
  assert.ok(!html.includes('Segredo interno'));
});

test('ignora tags que não são do painel', () => {
  assert.equal(lerTag({ name: 'POPUP - SUPORTE', parameter: [{ key: 'html', value: 'x' }] }), null);
});
