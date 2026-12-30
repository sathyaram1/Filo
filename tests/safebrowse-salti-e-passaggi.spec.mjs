// #1309 e #1310 sul percorso vero: la lista di Google sui cambi d'indirizzo senza ricarica e sui passaggi dei
// reindirizzamenti, i verdetti tardivi, le raffiche di salti automatici e il giudizio AI fermo dal limite del mese.
// Logica e soglie: tests/unit/safebrowseSaltiPassaggi.test.mjs, tests/unit/safebrowseGiudizioFermo.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { vistaAvviso } from './helpers/avvisoSito.mjs';
import { spiaAvvisiDellaBarra, finestraDavanti } from './helpers/avvisiDellaBarra.mjs';

const CORTO = 'corto1309.com';
const PASSAGGIO = 'passaggio1309.com';
const ARRIVO = 'arrivo1309.com';
const SPA = 'spa1309.com';
const STESSO = 'stesso1309.com';
const TAPPE = 14;
test.use({ hostInPiu: [CORTO, PASSAGGIO, ARRIVO, SPA, STESSO, '*.surge.sh', '*.accesso1310.com', 'fine1310.com'] });

async function siti() {
  let porta = 0;
  const server = createServer((req, res) => {
    const host = String(req.headers.host || '').split(':')[0];
    const u = new URL(req.url, 'http://x');
    const vai = (dove) => { res.writeHead(302, { Location: dove }); res.end(); };
    const html = (b) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(b); };
    const salta = (dove, ms = 300) => html(`<title>${host}</title><p>Un attimo…</p><script>setTimeout(() => { location.href = ${JSON.stringify(dove)}; }, ${ms});</script>`);
    if (host === CORTO) return vai(`http://${PASSAGGIO}:${porta}/r?id=7`);
    if (host === PASSAGGIO) return vai(`http://${ARRIVO}:${porta}/accesso`);
    const tappa = /^tappa(\d+)\.surge\.sh$/.exec(host);
    if (tappa && Number(tappa[1]) < TAPPE) return salta(`http://tappa${Number(tappa[1]) + 1}.surge.sh:${porta}/`);
    const sso = /^sso(\d+)\.accesso1310\.com$/.exec(host);
    if (sso && Number(sso[1]) < 5) return salta(`http://sso${Number(sso[1]) + 1}.accesso1310.com:${porta}/`);
    if (sso) return salta(`http://fine1310.com:${porta}/benvenuto`);
    html(`<title>${host}${u.pathname}</title><p id="testo">${host}${u.pathname}</p>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  porta = server.address().port;
  return { porta, chiudi: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

// La lista finta: in lista gli indirizzi detti, con un ritardo per indirizzo; il giudice finto conta chi giudica.
const fornitori = (app, { inLista = [], lenti = {} } = {}) => app.evaluate((_e, { inLista: l, lenti: r }) => {
  globalThis.__lista = [];
  globalThis.__giudizi = [];
  globalThis.__finestre = 0;
  const visti = new Map();
  globalThis.SN_SAFEBROWSE.setProviders({
    gsb: async (url) => {
      globalThis.__lista.push(url);
      const pausa = Object.entries(r).find(([k]) => url.includes(k));
      if (pausa) await new Promise((ok) => setTimeout(ok, pausa[1]));
      const v = l.some((k) => url.includes(k)) ? { listed: true, category: 'phishing' } : { listed: false };
      visti.set(url, v);
      return v;
    },
    gsbPeek: (url) => visti.get(url),
    rdap: null, ct: null,
    llm: async (meta) => { globalThis.__giudizi.push(meta.host); return { suspicious: false, reason: null }; },
    sandbox: async () => { globalThis.__finestre++; return null; },
    destinazione: async () => { globalThis.__finestre++; return null; },
  });
  globalThis.SN_SAFEBROWSE.configure = () => {};
}, { inLista, lenti });

const scheda = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
  return { url: t.view.webContents.getURL(), level: t.sbLevel || null, titolo: (t.sbAvviso && t.sbAvviso.message && t.sbAvviso.message.title) || null };
});
const nellaScheda = (app, codice) => app.evaluate(({ BrowserWindow }, c) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId).view.webContents.executeJavaScript(c);
}, codice);
const finite = (app) => app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());

test('una pagina in lista raggiunta senza ricaricare: l\'avviso compare subito, senza ricarica', async ({ app, openTab }) => {
  const s = await siti();
  try {
    await fornitori(app, { inLista: [`${SPA}:${s.porta}/conto/verifica`] });
    await openTab(`http://${SPA}:${s.porta}/`);
    await finite(app);
    expect((await scheda(app)).level).toBe('safe');
    const giudiziPrima = (await app.evaluate(() => globalThis.__giudizi)).length;
    const t0 = Date.now();
    await nellaScheda(app, 'history.pushState({}, "", "/conto/verifica"); true');
    await expect.poll(async () => (await scheda(app)).level, { timeout: 5000 }).toBe('pericoloso');
    console.log(`[misura] avviso dopo il cambio d'indirizzo senza ricarica: ${Date.now() - t0} ms`);
    const avviso = await vistaAvviso(app);
    await expect(avviso.getByRole('heading', { name: 'Sito segnalato come pericoloso' })).toBeVisible();
    expect(await nellaScheda(app, 'performance.getEntriesByType("navigation").length')).toBe(1);
    expect((await app.evaluate(() => globalThis.__giudizi)).length, 'il cambio d\'indirizzo non chiama il modello').toBe(giudiziPrima);
  } finally { await s.chiudi(); }
});

test('un passaggio in lista del reindirizzamento: avviso sulla pagina d\'arrivo, che lo nomina', async ({ app, openTab }) => {
  const s = await siti();
  try {
    await fornitori(app, { inLista: [PASSAGGIO] });
    await openTab(`http://${STESSO}:${s.porta}/partenza`);
    await nellaScheda(app, `location.href = "http://${CORTO}:${s.porta}/x"; true`);
    await expect.poll(async () => (await scheda(app)).url).toBe(`http://${ARRIVO}:${s.porta}/accesso`);
    await expect.poll(async () => (await scheda(app)).titolo, { timeout: 8000 }).toBe('Link segnalato come pericoloso');
    const avviso = await vistaAvviso(app);
    await expect(avviso.getByText(`Questo link passa da ${PASSAGGIO}:${s.porta}/r`)).toBeVisible();
    expect((await scheda(app)).level).toBe('pericoloso');
  } finally { await s.chiudi(); }
});

test('il verdetto tardivo della pagina lasciata non copre la pagina pulita dello stesso sito', async ({ app, openTab }) => {
  const s = await siti();
  try {
    await fornitori(app, { inLista: ['/in-lista'], lenti: { '/in-lista': 2500 } });
    await openTab(`http://${STESSO}:${s.porta}/in-lista`);
    await nellaScheda(app, `location.href = "http://${STESSO}:${s.porta}/pulita"; true`);
    await expect.poll(async () => (await scheda(app)).url).toBe(`http://${STESSO}:${s.porta}/pulita`);
    await expect.poll(() => app.evaluate(() => globalThis.__lista.filter((u) => u.includes('/in-lista')).length)).toBe(1);
    await finite(app);
    expect(await scheda(app)).toMatchObject({ url: `http://${STESSO}:${s.porta}/pulita`, level: 'safe', titolo: null });
  } finally { await s.chiudi(); }
});

test('una catena di salti automatici sulle piattaforme: niente giudizi oltre la soglia, pagina d\'arrivo sospetta', async ({ app, openTab }) => {
  const s = await siti();
  try {
    await fornitori(app);
    await openTab(`http://tappa1.surge.sh:${s.porta}/`);
    await expect.poll(async () => (await scheda(app)).url, { timeout: 20_000 }).toBe(`http://tappa${TAPPE}.surge.sh:${s.porta}/`);
    await finite(app);
    expect((await scheda(app)).titolo).toBe('Arrivata dopo troppi salti');
    const avviso = await vistaAvviso(app);
    await expect(avviso.getByText(`ha cambiato pagina da sola ${TAPPE - 1} volte di fila`)).toBeVisible();
    const giudizi = await app.evaluate(() => globalThis.__giudizi);
    for (let i = 12; i <= TAPPE; i++) expect(giudizi, `tappa${i}`).not.toContain(`tappa${i}.surge.sh`);
    expect(giudizi.length).toBeLessThanOrEqual(11);
    // La catena non passa dalla finestra nascosta dei link accorciati.
    expect(await app.evaluate(() => globalThis.__finestre)).toBe(0);
    expect(await app.evaluate(() => globalThis.SN_SAFEBROWSE.sandbox.stats().live)).toBe(0);
  } finally { await s.chiudi(); }
});

test('un accesso che rimbalza 5 volte arriva senza avviso', async ({ app, openTab }) => {
  const s = await siti();
  try {
    await fornitori(app);
    await openTab(`http://sso1.accesso1310.com:${s.porta}/`);
    await expect.poll(async () => (await scheda(app)).url, { timeout: 15_000 }).toBe(`http://fine1310.com:${s.porta}/benvenuto`);
    await finite(app);
    expect(await scheda(app)).toMatchObject({ level: 'safe', titolo: null });
  } finally { await s.chiudi(); }
});

test('limite di spesa del mese finito: un avviso solo, con la strada per cambiarlo; la pagina Sicurezza lo dice', async ({ app, openTab }) => {
  const page = await openTab('filo://security/');
  await page.waitForSelector('#sec-safebrowse-llm', { timeout: 8000 });
  await expect(page.locator('#sec-safebrowse-llm-fermo')).toBeHidden();
  await app.evaluate(async () => {
    globalThis.__chiamate1310 = 0;
    const SB = globalThis.SN_SAFEBROWSE;
    await globalThis.SN_STORAGE.updateSettings({ monthlyLimitEur: 1 });
    SB._azzeraFermo();
    for (const c of Object.values(SB._caches)) c.m.clear();
    // Il conto dei costi dice quello che dice il cancello finto qui sotto: il fermo si ricontrolla su di lui.
    globalThis.SN_COSTS.isOverLimit = async () => true;
    SB.setProviders({
      gsb: null, gsbPeek: null, rdap: null, ct: null, sandbox: null, destinazione: null,
      llm: (meta) => SB.llm.judge(meta, async () => { globalThis.__chiamate1310++; throw Object.assign(new Error('limite'), { code: 'LIMIT_REACHED' }); }),
    });
  });
  const giudica = (url) => app.evaluate(async (_e, u) => {
    globalThis.SN_SAFEBROWSE.analyze(u, { hasPassword: true }, () => {});
    await globalThis.SN_SAFEBROWSE._settled();
  }, url);
  // È un avviso di Filo: va nella barra della finestra davanti, non nel documento della pagina (#1509).
  await finestraDavanti(app, true);
  const barra = await spiaAvvisiDellaBarra(app);
  const fermi = async () => (await barra.tutti()).filter((a) => a.text.includes('Il controllo AI dei siti è fermo'));
  await giudica('https://sites.google.com/view/conto-uno');
  await expect.poll(async () => (await fermi()).length).toBe(1);
  expect((await fermi())[0].tasti).toContain('Apri Opzioni');
  const riga = page.locator('#sec-safebrowse-llm-fermo');
  await expect(riga).toBeVisible();
  await expect(riga).toContainText('hai raggiunto il limite di spesa del mese');
  await expect(riga.getByRole('link', { name: 'Cambia il limite di spesa' })).toHaveAttribute('href', 'filo://options/options.html');

  await giudica('https://sites.google.com/view/conto-due');
  await giudica('https://sites.google.com/view/conto-tre');
  expect(await app.evaluate(() => globalThis.__chiamate1310)).toBe(1);
  expect(await fermi()).toHaveLength(1);

  // Riaperta, la pagina lo dice ancora.
  await page.reload();
  await expect(page.locator('#sec-safebrowse-llm-fermo')).toBeVisible();
  await page.locator('#sec-safebrowse-sub').scrollIntoViewIfNeeded();
  await page.locator('#sec-safebrowse-sub').screenshot({ path: fileURLToPath(new URL('./.shots/sicurezza-giudizio-fermo.png', import.meta.url)) });
});
