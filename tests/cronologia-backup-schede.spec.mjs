// Ripristinando un backup, una scheda chiusa resta fuori solo se una cancellazione l'aveva tolta, con la stessa regola
// con cui l'aveva tolta (#1810 r4): togliere una pagina sola non scarta le altre schede dello stesso sito aperte insieme.

import { test, expect } from './fixtures/electron.mjs';

const ora = Date.now();
const iso = (min) => new Date(ora - min * 60e3).toISOString();
const SCHEDE = [
  { id: 'yt-a', url: 'https://www.youtube.com/watch?v=aaa', title: 'Video A', openedAt: iso(30), closedAt: iso(10) },
  { id: 'yt-b', url: 'https://www.youtube.com/watch?v=bbb', title: 'Video B', openedAt: iso(29), closedAt: iso(9) },
];

async function prepara(app) {
  await app.evaluate(async (_e, { schede, ts }) => {
    await globalThis.SN_ARCHIVED_TABS.importa(schede);
    for (const [i, s] of schede.entries()) await globalThis.SN_IL_FILO.registraVisita({ url: s.url, titolo: s.title, ts: ts[i] });
  }, { schede: SCHEDE, ts: [iso(25), iso(20)] });
}
// Il backup ha ancora la scheda B: tolta qui, rientra se nessuna cancellazione la copre.
const ripristinaB = (app) => app.evaluate(async (_e, b) => {
  await globalThis.SN_ARCHIVED_TABS.removeMany(['yt-b']);
  const entrate = await globalThis.SN_ARCHIVED_TABS.importa([b]);
  return { entrate, ids: (await globalThis.SN_ARCHIVED_TABS.list()).map((t) => t.id) };
}, SCHEDE[1]);

test('togliere dal filo la pagina di una scheda non tiene fuori dal backup l’altra scheda dello stesso sito', async ({ app }) => {
  await prepara(app);
  const tolte = await app.evaluate(async () => {
    const p = (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).find((x) => x.url.endsWith('aaa'));
    return globalThis.SN_IL_FILO.cancellaVisite([{ ts: p.ts, sito: 'youtube.com', url: p.url }]);
  });
  expect(tolte).toBe(1);
  const pagine = await app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).map((p) => p.url));
  expect(pagine).toEqual([SCHEDE[1].url]);
  expect((await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).map((t) => t.id)))).toEqual(['yt-b']);
  const r = await ripristinaB(app);
  expect(r.entrate).toBe(1);
  expect(r.ids).toContain('yt-b');
});

test('cancellare una scheda chiusa non tiene fuori dal backup l’altra dello stesso sito', async ({ app, shell }) => {
  await prepara(app);
  // La strada del gestore: da una pagina di Filo, come la home.
  await shell.evaluate(() => window.filoShell.tabs.open('filo://security/security.html'));
  await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://security')), { timeout: 15_000 }).toBe(true);
  const page = app.windows().find((w) => w.url().startsWith('filo://security'));
  await page.waitForFunction(() => !!(window.SN_MSG && window.chrome && chrome.runtime), null, { timeout: 15_000 });
  const tolta = await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.DELETE_ARCHIVED_TABS, ids: ['yt-a'] }));
  expect(tolta.removed).toBe(1);
  expect(await app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).map((p) => p.url))).toEqual([SCHEDE[1].url]);
  const r = await ripristinaB(app);
  expect(r.entrate).toBe(1);
  expect(r.ids).toContain('yt-b');
});

test('la cancellazione per periodo tiene fuori dal backup le schede chiuse di quel periodo', async ({ app }) => {
  await prepara(app);
  await app.evaluate(async () => globalThis.SN_IL_FILO.cancellaPeriodo(globalThis.SN_FILO_EVENTI.periodo('ultima_ora')));
  const r = await ripristinaB(app);
  expect(r.entrate).toBe(0);
  expect(r.ids).not.toContain('yt-b');
});
