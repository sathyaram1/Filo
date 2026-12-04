// Verifica #1809, giro 1: avvisi travestito / dati in chiaro / Continua, provati dalla scheda vera.
import { test, expect } from '../../fixtures/electron.mjs';
import { chiudiLaRete } from '../../helpers/reteChiusa.mjs';

const BIN = 'MZ finto eseguibile di prova\n' + 'z'.repeat(2048);
const PULSANTE = 'style="display:inline-block;padding:24px;font-size:20px"';
const MODULO = (azione) => `<title>Accedi</title><form action="${azione}" method="post">`
  + '<input name="utente"><input type="password" name="pw"><button>Entra</button></form>';

// Pagine: html, o { corpo, intestazioni }; un nome che finisce in .exe/.js/.bat e non è fra le pagine scende come allegato.
async function servi(app, pagine, { eta = {}, ritardo = 0, llm = null } = {}) {
  await chiudiLaRete(app);
  await app.evaluate(async ({ session }, { pg, eta, bin, ritardo, llm }) => {
    globalThis.__sbEta = [];
    const nostri = new Set(Object.keys(pg).map((k) => k.split('/')[0]));
    const risposta = (req) => {
      const u = new URL(req.url);
      const html = pg[u.hostname + u.pathname];
      if (typeof html === 'string') return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (html) return new Response(html.corpo, { headers: { 'content-type': 'text/html; charset=utf-8', ...html.intestazioni } });
      if (/\.(exe|js|bat)$/i.test(u.pathname)) {
        const nome = decodeURIComponent(u.pathname.split('/').pop());
        return new Response(bin, { headers: { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${nome}"` } });
      }
      if (nostri.has(u.hostname)) return new Response('', { status: 404 });
      return globalThis.__reteChiusa.resto(req);
    };
    for (const s of ['http', 'https']) {
      try { session.defaultSession.protocol.unhandle(s); } catch (_) {}
      session.defaultSession.protocol.handle(s, risposta);
    }
    globalThis.SN_SAFEBROWSE.setProviders({
      gsb: null, ct: null, sandbox: null,
      rdap: async (reg) => {
        globalThis.__sbEta.push(reg);
        if (ritardo) await new Promise((r) => setTimeout(r, ritardo));
        return reg in eta ? eta[reg] : null;
      },
      llm: async () => (llm ? { suspicious: true, reason: llm } : { suspicious: false, reason: null }),
    });
  }, { pg: pagine, eta, bin: BIN, ritardo, llm });
}

const avvisiAperti = (app) => app.evaluate(({ BrowserWindow }) => {
  const out = [];
  for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
    let qui = '';
    try { qui = new URL(t.view.webContents.getURL()).hostname; } catch (_) {}
    const m = t.sbAvviso && t.sbAvviso.message;
    if (m) out.push({ url: t.sbAvviso.url, qui, level: t.sbAvviso.level, title: m.title, body: m.body });
  }
  return out;
});
const livelloPer = async (app, re) => ((await avvisiAperti(app)).find((x) => re.test(x.url)) || {}).level || null;
const scaricati = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const scaricato = async (shell, nome) => (await scaricati(shell)).some((it) => it.filename === nome);

async function vistaAvviso(app, ms = 8000) {
  const fine = Date.now() + ms;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/avviso-sito.html'); } catch (_) { return false; } });
    if (p) return p;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('la vista dell\'avviso non è nata');
}

test('A clic in pagina su un fattura.pdf.js che scende come allegato: avviso prima che scenda; da un dominio giovane pericoloso', async ({ app, shell, openTab }) => {
  const vecchio = 'https://codice-vecchio.it/fattura.pdf.js';
  const nuovo = 'https://codice-nuovo.it/fattura.pdf.js';
  await servi(app, {
    'posta-prova.it/': `<a id="v" href="${vecchio}" ${PULSANTE}>Fattura</a><br><a id="n" href="${nuovo}" ${PULSANTE}>Fattura nuova</a>`,
  }, { eta: { 'codice-vecchio.it': 900, 'codice-nuovo.it': 2 } });
  const p = await openTab('https://posta-prova.it/');
  await p.click('#v', { noWaitAfter: true });
  await expect.poll(() => livelloPer(app, /codice-vecchio/), { timeout: 8000 }).toBe('sospetto');
  expect(await scaricato(shell, 'fattura.pdf.js')).toBe(false);
  await (await vistaAvviso(app)).locator('#indietro').click();
  await expect.poll(async () => (await avvisiAperti(app)).length, { timeout: 6000 }).toBe(0);

  const q = await openTab('https://posta-prova.it/');
  await q.click('#n', { noWaitAfter: true });
  await expect.poll(() => livelloPer(app, /codice-nuovo/), { timeout: 10000 }).toBe('pericoloso');
  expect(await scaricato(shell, 'fattura.pdf.js')).toBe(false);
});

test('B «Continua» su «Dati in chiaro» premuto prima che arrivi l\'età del dominio: l\'avviso non torna da solo', async ({ app, openTab }) => {
  await servi(app, { 'banca-fretta.it/accesso': MODULO('http://banca-fretta.it/entra') }, { eta: { 'banca-fretta.it': 3 }, ritardo: 4000 });
  await openTab('https://banca-fretta.it/accesso');
  await expect.poll(async () => ((await avvisiAperti(app)).find((a) => a.qui === 'banca-fretta.it') || {}).title, { timeout: 9000 }).toBe('Dati in chiaro');
  const avviso = await vistaAvviso(app);
  const continua = avviso.getByRole('button', { name: 'Continua' });
  await expect(continua).toBeEnabled({ timeout: 5000 });
  await continua.click();
  await expect.poll(async () => (await avvisiAperti(app)).filter((a) => a.qui === 'banca-fretta.it').length, { timeout: 4000 }).toBe(0);
  // L'età arriva dopo il Continua: non è un pericolo nuovo della pagina, lo stesso avviso non deve ricomparire.
  await expect.poll(() => app.evaluate(() => globalThis.__sbEta.includes('banca-fretta.it')), { timeout: 8000 }).toBe(true);
  await app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
  await new Promise((r) => setTimeout(r, 1500));
  const dopo = (await avvisiAperti(app)).filter((a) => a.qui === 'banca-fretta.it');
  expect(dopo.map((a) => `${a.level}: ${a.title}`)).toEqual([]);
});

test('B2 «Continua» su «Dati in chiaro» premuto prima del giudizio AI: il giudizio che arriva dopo non riapre l\'avviso', async ({ app, openTab }) => {
  await servi(app, { 'banca-giudizio.it/accesso': MODULO('http://banca-giudizio.it/entra') }, { eta: { 'banca-giudizio.it': 900 }, ritardo: 3000, llm: 'La pagina imita un accesso bancario.' });
  await openTab('https://banca-giudizio.it/accesso');
  await expect.poll(async () => ((await avvisiAperti(app)).find((a) => a.qui === 'banca-giudizio.it') || {}).title, { timeout: 9000 }).toBe('Dati in chiaro');
  const continua = (await vistaAvviso(app)).getByRole('button', { name: 'Continua' });
  await expect(continua).toBeEnabled({ timeout: 5000 });
  await continua.click();
  await expect.poll(async () => (await avvisiAperti(app)).filter((a) => a.qui === 'banca-giudizio.it').length, { timeout: 4000 }).toBe(0);
  await app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
  await new Promise((r) => setTimeout(r, 1500));
  const dopo = (await avvisiAperti(app)).filter((a) => a.qui === 'banca-giudizio.it');
  expect(dopo.map((a) => `${a.level}: ${a.title}`)).toEqual([]);
});

test('D Ctrl+clic e link «scarica» su un fattura.pdf.exe di un dominio giovane: pericoloso', async ({ app, shell, openTab }) => {
  const nuovo = 'https://fatture-giovani.it/fattura.pdf.exe';
  const nuovo2 = 'https://fatture-giovani2.it/fattura.pdf.exe';
  await servi(app, {
    'posta-due.it/': `<a id="n" href="${nuovo}" ${PULSANTE}>Fattura</a><br><a id="d" download href="${nuovo2}" ${PULSANTE}>Scarica</a>`,
  }, { eta: { 'fatture-giovani.it': 2, 'fatture-giovani2.it': 2 } });
  const p = await openTab('https://posta-due.it/');
  await p.click('#n', { modifiers: ['Control'], noWaitAfter: true });
  await expect.poll(() => livelloPer(app, /fatture-giovani\.it/), { timeout: 10000 }).toBe('pericoloso');
  expect(await scaricato(shell, 'fattura.pdf.exe')).toBe(false);
  await (await vistaAvviso(app)).locator('#indietro').click();
  await expect.poll(async () => (await avvisiAperti(app)).length, { timeout: 6000 }).toBe(0);
  await p.bringToFront().catch(() => {});
  await p.click('#d', { noWaitAfter: true });
  await expect.poll(() => livelloPer(app, /fatture-giovani2/), { timeout: 10000 }).toBe('pericoloso');
  expect(await scaricato(shell, 'fattura.pdf.exe')).toBe(false);
});

test('C «Continua» premuto mentre l\'età del dominio è in arrivo: il tasto risponde subito', async ({ app, shell, openTab }) => {
  await servi(app, { 'fatture-lente.it/': '<p>Fatture</p>' }, { eta: { 'fatture-lente.it': 900 }, ritardo: 7000 });
  const home = await openTab('filo://newtab/');
  const url = 'https://fatture-lente.it/scarica/fattura.pdf.exe';
  await home.evaluate((u) => new Promise((ok) => chrome.runtime.sendMessage(
    { type: 'filo_run_action', action: { type: 'NAVIGA', url: u }, parole: ['aprimi la fattura'] }, ok)), url);
  const avviso = await vistaAvviso(app);
  const continua = avviso.getByRole('button', { name: 'Continua' });
  await expect(continua).toBeEnabled({ timeout: 6000 });
  await continua.click();
  await new Promise((r) => setTimeout(r, 1200));
  await avviso.screenshot({ path: 'tests/.shots/1809-verifica-continua-in-attesa.png' }).catch(() => {});
  // Qualcosa deve dire che il clic è arrivato: l'avviso va via, o il tasto non si ripreme (aspetta).
  const risposto = (await livelloPer(app, /fatture-lente/)) === null || await continua.isDisabled().catch(() => true);
  expect(risposto).toBe(true);
  await expect.poll(() => scaricato(shell, 'fattura.pdf.exe'), { timeout: 15000 }).toBe(true);
});
