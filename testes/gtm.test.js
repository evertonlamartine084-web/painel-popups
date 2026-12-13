import test from 'node:test';
import assert from 'node:assert/strict';
import { Gtm } from '../docs/gtm.js';
import { MARCAS } from '../docs/marcas.js';

test('chama as rotas certas com o acesso da pessoa', async (t) => {
  const rotas = [];
  t.mock.method(globalThis, 'fetch', async (url, op) => {
    assert.equal(op.headers.authorization, 'Bearer tk');
    rotas.push(`${op.method} ${String(url).split('/v2/')[1]}`);
    return Response.json({});
  });
  const g = new Gtm({ token: 'tk' }); const r = 'accounts/6218184124/containers/253859588';
  await g.versaoNoAr(MARCAS.bo); await g.criarTag(`${r}/workspaces/9`, {}); await g.criarVersao(`${r}/workspaces/9`, 'n', 'x'); await g.publicarVersao(`${r}/versions/3`);
  assert.deepEqual(rotas, [`GET ${r}/versions:live`, `POST ${r}/workspaces/9/tags`, `POST ${r}/workspaces/9:create_version`, `POST ${r}/versions/3:publish`]);
});

test('sem permissão e entrada vencida viram mensagens claras', async (t) => {
  let status = 403;
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { message: 'denied' } }, { status }));
  const g = new Gtm({ token: 'tk' });
  await assert.rejects(g.versaoNoAr(MARCAS.bo), /não tem permissão/);
  status = 401;
  await assert.rejects(g.versaoNoAr(MARCAS.bo), (e) => e.sessao === true);
});
