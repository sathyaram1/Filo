// Verifica #1703 giro 2, rilievo 1 — il ripristino di tutte le impostazioni dalla finestra normale deve arrivare anche
// alla copia che tiene l'incognito, o la sua scelta seguente rimette sul disco i siti che il ripristino aveva tolto.

import { test, expect } from '../../fixtures/electron.mjs';

async function trovaPagina(app, prova, tetto = 15000) {
  const fine = Date.now() + tetto;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return prova(w.url()); } catch (_) { return false; } });
    if (p) return p;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('pagina non trovata');
}

const suDisco = (app) => app.evaluate(async () => (await globalThis.__filoStorage.get('settings')).settings || {});
const nelMain = (app, cosa, incognito) => app.evaluate(async (_e, { cosa: c, inc }) => {
  const Module = process.getBuiltinModule('module');
  const path = process.getBuiltinModule('path');
  const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
  const fai = () => (c.tipo === 'ripristino'
    ? req('./services/intervista').ripristinaImpostazioni().then(() => ({ executed: true }))
    : req('./services/handlers').eseguiAzioneFilo({ type: 'IMPOSTA_PREFERENZA', chiave: 'siti_bloccati', valore: c.valore }, { confirmed: true }));
  return inc ? globalThis.__filoStorage.runIncognito(fai) : globalThis.__filoStorage.runNormale(fai);
}, { cosa, inc: incognito });

test('r1 ripristino di tutte le impostazioni dalla finestra normale, poi un sito bloccato in incognito: i siti di prima non tornano', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ security: { siteBlock: { blacklist: ['primo.it'] } } }));
  await shell.evaluate(() => window.filoShell.openIncognito());
  await trovaPagina(app, (u) => u.includes('incognito=1'));
  expect((await nelMain(app, { valore: 'aggiungi uno.it' }, true)).executed).toBe(true);
  await nelMain(app, { tipo: 'ripristino' }, false);
  expect((await suDisco(app)).security?.siteBlock?.blacklist || []).toEqual([]);
  expect((await nelMain(app, { valore: 'aggiungi due.it' }, true)).executed).toBe(true);
  expect((await suDisco(app)).security.siteBlock.blacklist).toEqual(['due.it']);
});
