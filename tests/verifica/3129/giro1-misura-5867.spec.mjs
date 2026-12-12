// Verifica #3129, giro 1: la lista dell'owner com'era l'11/12 (5.867 righe, circa 24.000 buste vere, testi e pipeline
// delle dimensioni reali). Prima apertura col main che risponde, seconda sotto il secondo, riavvio dal file su disco.
import { test, expect } from '../../fixtures/electron.mjs';
import { chiavi, sigillatore } from '../../helpers/busteFinte.mjs';

const URL = 'filo://manage/manage.html';
const N = 5867;
const TEMPI = { pollMs: 60000, rientroMs: 200, clockMs: 100 };
const TESTO = (i) => `Segnalazione ${i}: àèìòù ✨🧵 <b>non è markup</b> ` + 'parole di una segnalazione vera '.repeat(45);
const PIPE = (i) => JSON.stringify({ storia: 'x'.repeat(1700), n: i });

function documenti(cifra) {
  return Array.from({ length: N }, (_, i) => ({
    _id: `f${i}`, _updateTime: 't1', updatedAt: '2026-09-01T10:00:00.000Z', seq: 100 + i, subSeq: 0,
    createdAt: new Date(Date.UTC(2026, 8, 1) + i * 60_000).toISOString(),
    name: `Feedback ${i}`, status: cifra('pending      '),
    ...(i % 25 ? { text: cifra(TESTO(i)) } : {}),
    ...(i % 24 ? { pipeline: cifra(PIPE(i)) } : {}),
    ...(i % 9 ? { priority: cifra(String(i % 5)) } : {}),
    ...(i % 4 === 0 ? { clientId: cifra(`utente${i}@example.com`) } : {}),
    ...(i % 5 === 0 ? { reviewedAt: cifra('2026-12-01T10:00:00.000Z') } : {}),
    ...(i % 36 === 0 ? { url: cifra(`https://example.com/${i}`) } : {}),
  }));
}

async function fingi(app, docs, priv) {
  await app.evaluate(async (_e, { docs, priv, ritmo }) => {
    process.env.FILO_FEEDBACK_PRIVKEY = priv;
    const auth = globalThis.__filoAuth;
    auth.isAdmin = () => true;
    auth.getIdToken = async () => 'token-finto';
    auth.getTokenClaims = () => ({ email: 'owner@example.com' });
    globalThis.__docs = docs;
    const FB = globalThis.SN_FEEDBACK;
    const copia = (d) => ({ ...d });
    FB.listAllPaged = async () => ({ rows: globalThis.__docs.map(copia), complete: true, readTime: new Date().toISOString() });
    FB.listChangedSince = async ({ since }) => ({ rows: globalThis.__docs.filter((d) => d.updatedAt > since).map(copia), complete: true, readTime: new Date().toISOString() });
    FB.countAll = async () => globalThis.__docs.length;
    FB.controlloLeggero = async () => ({ count: globalThis.__docs.length, ultimo: null });
    FB.versionsOf = async (ids) => globalThis.__docs.filter((d) => ids.includes(d._id)).map((d) => ({ _id: d._id, _updateTime: d._updateTime }));
    FB.getMany = async (ids) => globalThis.__docs.filter((d) => ids.includes(d._id)).map(copia);
    FB.submissionCount = async () => 1000;
    FB.getManyPublic = async () => [];
    FB.listAllPublic = async () => [];
    FB.listPublicChangedSince = async () => ({ rows: [], complete: true });
    FB.listResolved = async () => [];
    FB.publishPublicCard = async () => {};
    FB.unpublishPublicCard = async () => {};
    FB.maxSeq = async () => null;
    FB.ensureSeqCounter = async () => {};
    globalThis.__filoDefaults.getWorkerLog = async () => [];
    globalThis.SN_FEEDBACK_LIVE.POLL_MS = ritmo;
  }, { docs, priv, ritmo: TEMPI.pollMs });
}

async function pronta(page) {
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady, null, { timeout: 120000 });
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((t) => { window.__mgTest.setAdmin(true); window.__mgTest.setLiveTiming(t); window.__mgTest.setTab('inbox'); }, TEMPI);
  await expect.poll(() => page.evaluate(() => window.__mgTest.currentOrder().length), { timeout: 180000 }).toBe(N);
}

function misura(page) {
  return page.evaluate(async () => {
    let fine = false;
    let rttMax = 0;
    const bussa = (async () => {
      while (!fine) {
        const t = performance.now();
        // eslint-disable-next-line no-await-in-loop
        await window.filo.message({ type: 'auth_status', senzaRete: true });
        rttMax = Math.max(rttMax, performance.now() - t);
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => setTimeout(r, 20));
      }
    })();
    const t0 = performance.now();
    const r = await window.SN_FEEDBACK.listAllPaged({ fields: window.SN_FEEDBACK.CAMPI_LISTA, lista: true });
    const ms = performance.now() - t0;
    fine = true;
    await bussa;
    const f1 = r.rows.find((x) => x._id === 'f1');
    return {
      ms, rttMax, n: r.rows.length,
      cifrate: r.rows.filter((x) => Object.values(x).some((v) => typeof v === 'string' && v.startsWith('FENC1'))).length,
      f1: { text: f1.text, status: f1.status, priority: f1.priority, pipelineN: f1.pipeline && f1.pipeline.n },
    };
  });
}

test('5.867 righe come sul PC dell\'owner: prima apertura col main libero, seconda sotto il secondo, riavvio senza buste', async ({ app, openTab }) => {
  test.setTimeout(600_000);
  const { pub, priv } = chiavi();
  const docs = documenti(sigillatore(pub));
  await fingi(app, docs, priv);
  const page = await openTab(URL);
  await pronta(page);

  await app.evaluate(() => globalThis.__filoChiaroGestione.dimentica());
  const prima = await misura(page);
  await app.evaluate(() => globalThis.__filoChiaroGestione.scritto());
  const seconda = await misura(page);
  const aperteSeconda = await app.evaluate(() => globalThis.__filoChiaroGestione.aperteUltima());

  // Riavvio: un'istanza nuova che legge solo il file scritto dall'app.
  const riavvio = await app.evaluate(async ({ app: a }, priv) => {
    const require = process.mainModule.require.bind(process.mainModule);
    const path = require('node:path');
    const fs = require('node:fs');
    const f = path.join(a.getPath('userData'), 'gestione-chiaro.json');
    const dim = fs.statSync(f).size;
    const CG = require(path.join(process.cwd(), 'src', 'main', 'services', 'chiaroGestione.js'));
    const t0 = Date.now();
    const nuovo = CG.creaChiaro({ leggiFile: () => fs.readFileSync(f, 'utf8') });
    const out = await nuovo.decifra(globalThis.__docs, { chi: 'owner@example.com', campi: globalThis.SN_FEEDBACK.CAMPI_LISTA, priv });
    return { ms: Date.now() - t0, aperte: nuovo.aperteUltima(), dim, testo1: out[1].text };
  }, priv);

  const riga = `${N} righe: prima apertura ${Math.round(prima.ms)} ms (main al più ${Math.round(prima.rttMax)} ms), seconda ${Math.round(seconda.ms)} ms (main al più ${Math.round(seconda.rttMax)} ms, buste ${aperteSeconda}), riavvio ${riavvio.ms} ms con ${riavvio.aperte} buste, file ${Math.round(riavvio.dim / 1e6)} MB`;
  console.log(`[verifica #3129] ${riga}`);
  test.info().annotations.push({ type: 'misura', description: riga });

  expect(prima.n).toBe(N);
  expect(prima.cifrate).toBe(0);
  expect(prima.f1).toEqual({ text: TESTO(1), status: 'pending', priority: 1, pipelineN: 1 });
  expect(seconda.f1).toEqual(prima.f1);
  expect(seconda.cifrate).toBe(0);
  expect(aperteSeconda).toBe(0);
  expect(riavvio.aperte).toBe(0);
  expect(riavvio.testo1).toBe(TESTO(1));
  expect(prima.rttMax, 'il main risponde durante la prima apertura').toBeLessThan(500);
  expect(seconda.ms, 'seconda apertura sotto il secondo').toBeLessThan(1000);
});

test('ESPLORA statistiche', async ({ app, openTab }) => {
  test.setTimeout(600_000);
  const { pub, priv } = chiavi();
  await fingi(app, documenti(sigillatore(pub)), priv);
  const page = await openTab(URL);
  await pronta(page);
  const r = await page.evaluate(async () => {
    const lista = (await window.SN_FEEDBACK.listAllPaged({ fields: window.SN_FEEDBACK.CAMPI_LISTA, lista: true })).rows;
    let fine = false; let rttMax = 0;
    const bussa = (async () => { while (!fine) { const t = performance.now(); await window.filo.message({ type: 'auth_status', senzaRete: true }); rttMax = Math.max(rttMax, performance.now() - t); await new Promise((x) => setTimeout(x, 20)); } })();
    const t0 = performance.now();
    await window.filo.message({ type: 'feedback_decrypt_fields', list: lista });
    const ms = performance.now() - t0; fine = true; await bussa;
    return { ms, rttMax };
  });
  console.log(`[esplora statistiche] ${JSON.stringify(r)}`);
});
