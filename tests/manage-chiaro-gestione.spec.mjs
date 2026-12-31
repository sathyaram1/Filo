// #3129: la Gestione riaperta non decifra di nuovo tutta la lista. Firestore è finto NEL MAIN, le buste sono vere
// (chiave generata qui), la pagina è quella vera: righe in chiaro, progresso «N di M» alla prima apertura col main
// che risponde, zero buste alla seconda, e il giro dal vivo che aggiorna la stessa copia.

import { test, expect } from './fixtures/electron.mjs';
import { existsSync, readFileSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chiavi, sigillatore } from './helpers/busteFinte.mjs';
import { portachiaviFinto } from './helpers/portachiaviFinto.mjs';

const URL = 'filo://manage/manage.html';
const N = 1500;
const TEMPI = { pollMs: 400, rientroMs: 200, clockMs: 100 };

function documenti(cifra) {
  return Array.from({ length: N }, (_, i) => ({
    _id: `f${i}`, _updateTime: 't1', updatedAt: '2026-09-01T10:00:00.000Z', seq: 100 + i, subSeq: 0,
    createdAt: new Date(Date.UTC(2026, 8, 1) + i * 60_000).toISOString(),
    name: cifra(`Feedback ${i}`), text: cifra(`Testo del feedback ${i}`), status: cifra('pending  '),
    clientId: cifra('tester@example.com'),
  }));
}

async function fingi(app, docs, priv) {
  await portachiaviFinto(app);
  await app.evaluate(async (_e, { docs, priv, ritmo }) => {
    process.env.FILO_FEEDBACK_PRIVKEY = priv;
    const auth = globalThis.__filoAuth;
    auth.isAdmin = () => true;
    auth.getIdToken = async () => 'token-finto';
    auth.getTokenClaims = () => ({ email: 'owner@example.com' });
    globalThis.__docs = docs;
    const FB = globalThis.SN_FEEDBACK;
    const copia = (d) => JSON.parse(JSON.stringify(d));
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

const aperte = (app) => app.evaluate(() => globalThis.__filoChiaroGestione.aperteInTutto());

async function pronta(page) {
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((t) => { window.__mgTest.setAdmin(true); window.__mgTest.setLiveTiming(t); window.__mgTest.setTab('inbox'); }, TEMPI);
  await expect.poll(() => page.evaluate(() => window.__mgTest.currentOrder().length), { timeout: 60000 }).toBe(N);
  return page;
}

// La lista chiesta come la chiede la Gestione, mentre un'altra domanda bussa al main ogni 20 ms.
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
    return { ms, rttMax, n: r.rows.length, nome: r.rows.find((x) => x._id === 'f9').name, cifrate: r.rows.filter((x) => String(x.text).startsWith('FENC1')).length };
  });
}

test('riaperta, la Gestione non riapre le buste; la prima apertura mostra il progresso e il main risponde', async ({ app, openTab }) => {
  test.setTimeout(240_000);
  const { pub, priv } = chiavi();
  const docs = documenti(sigillatore(pub));
  await fingi(app, docs, priv);
  const userData = await app.evaluate(({ app: a }) => a.getPath('userData'));
  const file = join(userData, 'gestione-chiaro.json');

  const page = await pronta(await openTab(URL));
  await expect(page.locator('.mg-item-title', { hasText: 'Feedback 1499' })).toHaveCount(1);
  await expect(page.locator('#mgList')).not.toContainText('FENC1');
  expect(await aperte(app)).toBeGreaterThanOrEqual(N * 4);
  await expect.poll(() => existsSync(file), { timeout: 10000 }).toBe(true);
  const scritto = readFileSync(file, 'utf8');
  for (const t of ['Testo del feedback 9', 'Feedback 9', 'owner@example.com', priv]) expect(scritto).not.toContain(t);
  if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);

  // Seconda apertura: le buste restano chiuse, e la lista arriva in chiaro in meno di un secondo.
  const primaDellaSeconda = await aperte(app);
  const seconda = await misura(page);
  expect(await aperte(app)).toBe(primaDellaSeconda);
  expect(seconda.n).toBe(N);
  expect(seconda.nome).toBe('Feedback 9');
  expect(seconda.cifrate).toBe(0);
  expect(seconda.ms, `seconda apertura: ${Math.round(seconda.ms)} ms`).toBeLessThan(1000);

  // Dopo un riavvio: niente in memoria, la copia cifrata si rilegge dal disco e nessuna busta si apre.
  const riavvio = await app.evaluate(async () => {
    const { join: unisci } = process.mainModule.require('node:path');
    const { app: a } = process.mainModule.require('electron');
    const inUso = globalThis.__filoChiaroGestione;
    await inUso.scritto();
    const copie = process.mainModule.require(unisci(a.getAppPath(), 'src/main/services/handlers/gestione/copie.js'))();
    globalThis.__filoChiaroGestione = inUso;
    const t0 = Date.now();
    const { rows } = await copie.listaInMano.carica({ chi: 'owner@example.com', campi: globalThis.SN_FEEDBACK.CAMPI_LISTA });
    const chiare = await copie.inChiaro(rows);
    return { ms: Date.now() - t0, aperte: copie.chiaroInMano.aperteInTutto(), testo: chiare.find((r) => r._id === 'f9').text };
  });
  expect(riavvio).toMatchObject({ aperte: 0, testo: 'Testo del feedback 9' });
  expect(riavvio.ms, `dopo un riavvio: ${riavvio.ms} ms`).toBeLessThan(1000);

  // Prima apertura (copia tolta, come dopo l'uscita dall'account): tutte le buste, e il main risponde intanto.
  await app.evaluate(() => globalThis.__filoChiaroGestione.dimentica());
  expect(existsSync(file)).toBe(false);
  const prima = await misura(page);
  expect(prima.nome).toBe('Feedback 9');
  expect(prima.rttMax, `il main ha risposto in ${Math.round(prima.rttMax)} ms al più, su ${Math.round(prima.ms)} ms di apertura`).toBeLessThan(500);
  console.log(`[misura #3129] ${N} righe, ${N * 4} buste: prima apertura ${Math.round(prima.ms)} ms (main al più ${Math.round(prima.rttMax)} ms), seconda ${Math.round(seconda.ms)} ms`);
  test.info().annotations.push({ type: 'misura', description: `${N} righe, ${N * 4} buste: prima apertura ${Math.round(prima.ms)} ms (main al più ${Math.round(prima.rttMax)} ms), seconda ${Math.round(seconda.ms)} ms` });

  // Il progresso vero nella pagina che carica: si ricarica senza copia e si legge il riquadro mentre il main lavora.
  await app.evaluate(({ webContents }) => {
    globalThis.__avanzamenti = [];
    for (const wc of webContents.getAllWebContents()) {
      if (!String(wc.getURL()).startsWith('filo://manage') || wc.__spiato) continue;
      wc.__spiato = true;
      const send = wc.send.bind(wc);
      wc.send = (canale, m) => { if (m && m.type === 'feedback_lista_avanzamento') globalThis.__avanzamenti.push(m); return send(canale, m); };
    }
    globalThis.__filoChiaroGestione.dimentica();
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#mgListLoading')).toHaveText(/^Caricamento… [\d.]+ di 1\.500$/, { timeout: 30000 });
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: 'tests/.shots/manage-chiaro-avanzamento.png' });
  await pronta(page);
  const avanzamenti = await app.evaluate(() => globalThis.__avanzamenti);
  expect(avanzamenti.length).toBeGreaterThan(2);
  expect(avanzamenti.at(-1)).toMatchObject({ fatte: N, di: N });
  await page.screenshot({ path: 'tests/.shots/manage-chiaro-lista.png' });
});

test('#3790: le copie sul disco restano a un guasto di rete e spariscono quando la sessione finisce o non c\'è', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  const { pub, priv } = chiavi();
  // La sessione qui è quella vera: chi la chiude è il rinnovo del token.
  await app.evaluate(({ app: a }) => {
    const auth = globalThis.__filoAuth;
    globalThis.__vere = { isAdmin: auth.isAdmin, getIdToken: auth.getIdToken };
    globalThis.__config = process.mainModule.require(process.mainModule.require('node:path').join(a.getAppPath(), 'src/main/auth/config.js'));
    globalThis.__config.adminEmails = ['owner@example.com'];
  });
  await fingi(app, documenti(sigillatore(pub)), priv);
  await app.evaluate(() => {
    const auth = globalThis.__filoAuth;
    auth.isAdmin = globalThis.__vere.isAdmin;
    auth._internals.setSession({ refreshToken: 'r', idToken: 'x', email: 'owner@example.com', expiresIn: 3600 });
  });
  const userData = await app.evaluate(({ app: a }) => a.getPath('userData'));
  const file = ['gestione-lista.json', 'gestione-chiaro.json'].map((n) => join(userData, n));
  const presenti = () => file.map((f) => existsSync(f));
  await pronta(await openTab(URL));
  await expect.poll(presenti, { timeout: 10000 }).toEqual([true, true]);

  const rinnova = (status, codice) => app.evaluate(async (_e, { status, codice }) => {
    const vera = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: codice } }), { status });
    try { await globalThis.__vere.getIdToken({ forza: true }); return 'riuscito'; } catch (e) { return e.code || 'errore'; } finally { globalThis.fetch = vera; }
  }, { status, codice });
  expect(await rinnova(503, '')).not.toBe('riuscito');
  expect(presenti()).toEqual([true, true]);
  expect(await rinnova(400, 'TOKEN_EXPIRED')).not.toBe('riuscito');
  await expect.poll(presenti).toEqual([false, false]);

  // Un avvio: senza sessione le copie rimaste se ne vanno; con l'owner se ne va solo quella in chiaro di prima.
  const avvio = () => app.evaluate(({ app: a }) => process.mainModule
    .require(process.mainModule.require('node:path').join(a.getAppPath(), 'src/main/services/handlers/gestione/copie.js')).copieAllAvvio());
  for (const f of file) writeFileSync(f, '{"v":3,"k":"x"}\n');
  await avvio();
  expect(presenti()).toEqual([false, false]);
  await app.evaluate(() => globalThis.__filoAuth._internals.setSession({ refreshToken: 'r', idToken: 'x', email: 'owner@example.com', expiresIn: 3600 }));
  writeFileSync(file[0], '{"v":3,"k":"x"}\n');
  writeFileSync(file[1], '{"v":2,"testa":{}}\n["f1",{"p":{"text":"in chiaro"}}]\n');
  await avvio();
  expect(presenti()).toEqual([true, false]);
});

test('il giro dal vivo applica una riga cambiata altrove e aggiorna la copia: la riapertura non la riapre', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  const { pub, priv } = chiavi();
  const cifra = sigillatore(pub);
  await fingi(app, documenti(cifra), priv);
  await app.evaluate(() => { globalThis.SN_FEEDBACK.maxSeq = async () => { globalThis.__bachecaInPari = true; return null; }; });
  const page = await pronta(await openTab(URL));
  // La bacheca si rimette in pari due secondi dopo l'apertura, con le righe di allora: partita dopo il cambio riaprirebbe
  // la versione vecchia di f3, e il conto non direbbe più chi l'ha aperta.
  await expect.poll(() => app.evaluate(() => globalThis.__bachecaInPari === true), { timeout: 30000 }).toBe(true);

  const riscritto= { name: cifra('Riscritto altrove'), text: cifra('Testo riscritto') };
  await app.evaluate((_e, campi) => {
    Object.assign(globalThis.__docs.find((d) => d._id === 'f3'), campi, { _updateTime: 't2', updatedAt: new Date().toISOString() });
  }, riscritto);
  await expect(page.locator('.mg-item-title', { hasText: 'Riscritto altrove' })).toHaveCount(1, { timeout: 15000 });

  const dopoIlGiro = await aperte(app);
  await page.reload();
  await pronta(page);
  await expect(page.locator('.mg-item-title', { hasText: 'Riscritto altrove' })).toHaveCount(1);
  expect(await aperte(app), 'la riga già vista dal giro non si riapre').toBe(dopoIlGiro);
});
