// Verifica #1809, giro 1: «Continua» premuto mentre i controlli del sito sono ancora in corso (età del dominio, giudizio AI).
// r1: l'avviso chiuso non deve tornare per un controllo arrivato dopo il clic; r2: il clic deve avere un segno subito.
import { test, expect } from '../../fixtures/electron.mjs';
import { chiudiLaRete } from '../../helpers/reteChiusa.mjs';

const BIN = 'MZ finto eseguibile di prova\n' + 'z'.repeat(2048);
const MODULO = (azione) => `<title>Accedi</title><form action="${azione}" method="post">`
  + '<input name="utente"><input type="password" name="pw"><button>Entra</button></form>';

// Pagine: html; un .exe che non è fra le pagine scende come allegato. L'età arriva dopo `ritardo` ms; `llm` è il motivo
// del giudizio AI che trova la pagina sospetta.
async function servi(app, pagine, { eta = {}, ritardo = 0, llm = null } = {}) {
  await chiudiLaRete(app);
  await app.evaluate(async ({ session }, { pg, eta, bin, ritardo, llm }) => {
    globalThis.__sbEta = [];
    const nostri = new Set(Object.keys(pg).map((k) => k.split('/')[0]));
    const risposta = (req) => {
      const u = new URL(req.url);
      const html = pg[u.hostname + u.pathname];
      if (typeof html === 'string') return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (/\.exe$/i.test(u.pathname)) {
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
const scaricato = async (shell, nome) => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [])
  .some((it) => it.filename === nome);

async function vistaAvviso(app, ms = 8000) {
  const fine = Date.now() + ms;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/avviso-sito.html'); } catch (_) { return false; } });
    if (p) return p;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('la vista dell\'avviso non è nata');
}

async function continuaSuDatiInChiaro(app, host) {
  await expect.poll(async () => ((await avvisiAperti(app)).find((a) => a.qui === host) || {}).title, { timeout: 9000 }).toBe('Dati in chiaro');
  const continua = (await vistaAvviso(app)).getByRole('button', { name: 'Continua' });
  await expect(continua).toBeEnabled({ timeout: 5000 });
  await continua.click();
  await expect.poll(async () => (await avvisiAperti(app)).filter((a) => a.qui === host).length, { timeout: 4000 }).toBe(0);
}

test('r1 «Continua» su «Dati in chiaro» premuto prima che arrivi l\'età del dominio: l\'avviso non torna da solo', async ({ app, openTab }) => {
  await servi(app, { 'banca-fretta.it/accesso': MODULO('http://banca-fretta.it/entra') }, { eta: { 'banca-fretta.it': 3 }, ritardo: 4000 });
  await openTab('https://banca-fretta.it/accesso');
  await continuaSuDatiInChiaro(app, 'banca-fretta.it');
  await expect.poll(() => app.evaluate(() => globalThis.__sbEta.includes('banca-fretta.it')), { timeout: 8000 }).toBe(true);
  await app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
  await new Promise((r) => setTimeout(r, 1500));
  const dopo = (await avvisiAperti(app)).filter((a) => a.qui === 'banca-fretta.it');
  expect(dopo.map((a) => `${a.level}: ${a.title}`)).toEqual([]);
});

test('r1 «Continua» su «Dati in chiaro» premuto prima del giudizio AI: il giudizio che arriva dopo non riapre l\'avviso', async ({ app, openTab }) => {
  await servi(app, { 'banca-giudizio.it/accesso': MODULO('http://banca-giudizio.it/entra') }, { eta: { 'banca-giudizio.it': 900 }, ritardo: 3000, llm: 'La pagina imita un accesso bancario.' });
  await openTab('https://banca-giudizio.it/accesso');
  await continuaSuDatiInChiaro(app, 'banca-giudizio.it');
  await app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
  await new Promise((r) => setTimeout(r, 1500));
  const dopo = (await avvisiAperti(app)).filter((a) => a.qui === 'banca-giudizio.it');
  expect(dopo.map((a) => `${a.level}: ${a.title}`)).toEqual([]);
});

test('r2 «Continua» premuto mentre l\'età del dominio è in arrivo: il tasto risponde subito', async ({ app, shell, openTab }) => {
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
  // Il clic è arrivato se l'avviso va via o se il tasto mostra che aspetta (non si ripreme).
  const risposto = (await livelloPer(app, /fatture-lente/)) === null || await continua.isDisabled().catch(() => true);
  expect(risposto).toBe(true);
  await expect.poll(() => scaricato(shell, 'fattura.pdf.exe'), { timeout: 15000 }).toBe(true);
});
