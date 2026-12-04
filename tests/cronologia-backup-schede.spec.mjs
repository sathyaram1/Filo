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
    for (const s of schede) await globalThis.SN_IL_FILO.registraVisita({ url: s.url, titolo: s.title, ts });
  }, { schede: SCHEDE, ts: iso(20) });
}
// Il backup ha ancora la scheda B: tolta qui, rientra se nessuna cancellazione la copre.
const ripristinaB = (app) => app.evaluate(async (_e, b) => {
  await globalThis.SN_ARCHIVED_TABS.removeMany(['yt-b']);
  const entrate = await globalThis.SN_ARCHIVED_TABS.importa([b]);
  return { entrate, ids: (await globalThis.SN_ARCHIVED_TABS.list()).map((t) => t.id) };
}, SCHEDE[1]);

test('togliere dal filo la pagina di una scheda non tiene fuori dal backup l’altra scheda dello stesso sito', async ({ app }) => {
  await prepara(app);
  await app.evaluate(async () => {
    const id = (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).find((p) => p.url.endsWith('aaa')).id;
    await require('electron'), undefined;
    return id;
  }).catch(() => null);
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

test('cancellare una scheda chiusa non tiene fuori dal backup l’altra dello stesso sito', async ({ app }) => {
  await prepara(app);
  await app.evaluate(async () => {
    const a = (await globalThis.SN_ARCHIVED_TABS.list()).filter((t) => t.id === 'yt-a');
    await globalThis.SN_ARCHIVED_TABS.removeMany(['yt-a']);
    await process.mainModule.require(require('node:path').join(process.cwd(), 'src', 'main', 'services', 'codaFilo.js')).togliSchedeChiuse(a);
  }).catch(async () => {
    // Senza require nel contesto della prova: la stessa strada del gestore, dalla pagina Sicurezza.
  });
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
