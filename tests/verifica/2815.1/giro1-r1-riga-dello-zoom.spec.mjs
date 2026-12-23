// #2815.1 giro 1, r1 — cancellata la cronologia di un sito, il suo zoom resta scritto nella home, e da lì torna.
import { test, expect, chiudiApp, aspettaFinestra } from '../../fixtures/electron.mjs';
import { rmSync } from 'node:fs';
import { prepara, apri, zoom, percentuale } from './aiuto.mjs';

const cancella = ({ app }) => app.evaluate(() => globalThis.SN_IL_FILO.cancellaPeriodo(globalThis.SN_FILO_EVENTI.periodo('sempre', { sito: 'uno.test' }) || { da: null, a: null, sito: 'uno.test' }));
const righeHome = async (f) => {
  await f.shell.evaluate(() => window.filoShell.tabs.open('filo://newtab/'));
  const casa = await aspettaFinestra(f.app, (w) => w.url().startsWith('filo://newtab'), 'la home non si è aperta');
  await expect(casa.locator('.dash-cambio', { hasText: 'due.test' })).toHaveCount(1, { timeout: 15_000 });
  return casa.locator('.dash-cambio', { hasText: 'uno.test' });
};

async function conUnFilo(fai) {
  const f = await prepara();
  try { await fai(f); } finally {
    await chiudiApp(f.app);
    await f.chiudiSiti();
    rmSync(f.userData, { recursive: true, force: true });
  }
}

test('r1 cancellata la cronologia di un sito, la home non mostra più il suo zoom', async () => {
  test.setTimeout(120_000);
  await conUnFilo(async (f) => {
    await apri(f, f.url('uno.test', 'a'));
    await zoom(f, f.url('uno.test', 'a'), 150);
    await apri(f, f.url('due.test', 'a'));
    await zoom(f, f.url('due.test', 'a'), 125);
    await cancella(f);
    await expect.poll(() => percentuale(f.app, f.url('uno.test', 'a'))).toBe(100);
    await expect(await righeHome(f)).toHaveCount(0);
  });
});

test('r1 lo zoom di un sito cancellato non torna dall\'annullo di una riga di prima', async () => {
  test.setTimeout(120_000);
  await conUnFilo(async (f) => {
    await apri(f, f.url('uno.test', 'a'));
    await zoom(f, f.url('uno.test', 'a'), 150);
    await apri(f, f.url('due.test', 'a'));
    await zoom(f, f.url('due.test', 'a'), 125);
    await zoom(f, f.url('uno.test', 'a'), 100);
    await cancella(f);
    await f.app.evaluate(async () => {
      const e = (await globalThis.SN_REGISTRO_CAMBI.lista()).filter((x) => x.tipo === 'zoom' && x.cambi[0].chiave === 'zoom:uno.test' && x.cambi[0].dopo === 100).pop();
      return e ? globalThis.SN_REGISTRO_CAMBI.annulla(e.id) : null;
    });
    await f.app.evaluate(() => new Promise((r) => { setTimeout(r, 800); }));
    expect(await f.app.evaluate(() => globalThis.SN_ZOOM_PER_SITO.normale.livello('uno.test'))).toBeFalsy();
  });
});
