// #2401, giro 7 — tre forme comuni di un ciclo di sole letture chiedono ancora, su sh e bash (già scritto al giro 5).
import { test, expect } from '../../fixtures/electron.mjs';

test('r6 — un ciclo di sole letture con continue, true o un cd fra parentesi parte da solo', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const chiedono = await app.evaluate((_e, rr) => ['sh', 'bash'].flatMap((shell) => rr.filter((r) => globalThis.SN_LIVELLI_TERMINALE.REGISTRY.ESEGUI_COMANDO.costo({ comando: r,
    _perimetro: { win: false, shell, home: '/home/u', cwd: '/home/u/proj', variabili: { HOME: '/home/u' } } }, {}) >= 2).map((r) => [shell, r])),
  ['for f in *.txt; do [ -f "$f" ] || continue; cat "$f"; done', 'for f in *.txt; do grep a "$f" || true; done', 'for d in src altra; do (cd "$d" && ls); done']);
  expect(chiedono, 'sono solo letture').toEqual([]);
});
