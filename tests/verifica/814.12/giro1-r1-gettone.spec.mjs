// #814.12 giro 1 — il clic su un gettone di scheda nella chat della home riapre la scheda chiusa: è un clic vero
// dell'utente su Filo, e la pagina di ringraziamento che riapre non deve prendere «Scaricamento partito da solo».
import { test, expect } from '../../fixtures/electron.mjs';
import { chiudiLaRete } from '../../helpers/reteChiusa.mjs';

const EXE = 'MZ finto eseguibile di prova\n' + 'z'.repeat(2048);

async function servi(app, pagine) {
  await chiudiLaRete(app);
  await app.evaluate(async ({ session }, { pg, exe }) => {
    const risposta = (req) => {
      const u = new URL(req.url);
      const html = pg[u.hostname + u.pathname];
      if (typeof html === 'string') return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (/\.exe$/i.test(u.pathname)) {
        const nome = decodeURIComponent(u.pathname.split('/').pop());
        return new Response(exe, { headers: { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${nome}"` } });
      }
      return globalThis.__reteChiusa.resto(req);
    };
    for (const s of ['http', 'https']) {
      try { session.defaultSession.protocol.unhandle(s); } catch (_) {}
      session.defaultSession.protocol.handle(s, risposta);
    }
    globalThis.SN_SAFEBROWSE.setProviders({
      gsb: null, ct: null, sandbox: null,
      rdap: async () => null,
      llm: async () => ({ suspicious: false, reason: null }),
    });
  }, { pg: pagine, exe: EXE });
}

const livelloDi = (app, host) => app.evaluate(({ BrowserWindow }, h) => {
  for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
    let qui = '';
    try { qui = new URL(t.view.webContents.getURL()).hostname; } catch (_) {}
    if (qui !== h) continue;
    const m = t.sbAvviso && t.sbAvviso.message;
    return { level: t.sbLevel || 'safe', title: m ? m.title : '' };
  }
  return { level: 'nessuna scheda', title: '' };
}, host);

const scaricamenti = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const statoDi = async (shell, nome) => ((await scaricamenti(shell)).find((it) => it.filename === nome) || {}).state ?? null;

test('r1 il clic sul gettone di una scheda chiusa nella chat della home: la pagina di ringraziamento riaperta non dà avvisi, come dalla ricerca della home', async ({ app, shell, openTab }) => {
  await servi(app, {
    'programmi-gettone.it/grazie': '<p>Grazie</p><script>setTimeout(() => { location.href = "/gettone.exe"; }, 1000);</script>',
    'programmi-cerca.it/grazie': '<p>Grazie</p><script>setTimeout(() => { location.href = "/cerca.exe"; }, 1000);</script>',
  });
  const casa = await openTab('filo://newtab/');
  await casa.waitForLoadState('domcontentloaded');

  // La strada che funziona: la ricerca della home che riapre per indirizzo.
  await casa.mouse.click(40, 300);
  await casa.evaluate(() => new Promise((ok) => chrome.runtime.sendMessage(
    { type: 'reopen_archived_tab', url: 'https://programmi-cerca.it/grazie', perIndirizzo: true }, ok)));
  await expect.poll(() => statoDi(shell, 'cerca.exe'), { timeout: 10000 }).toBe('pending');
  await new Promise((ok) => setTimeout(ok, 2500));
  expect((await livelloDi(app, 'programmi-cerca.it')).level).toBe('safe');

  // Il gettone: lo stesso clic dell'utente, lo stesso indirizzo di una scheda che non c'è più.
  await casa.bringToFront();
  await casa.mouse.click(40, 300);
  await casa.evaluate(() => chrome.runtime.sendMessage({ type: 'gettone_scheda', op: 'apri',
    scheda: { url: 'https://programmi-gettone.it/grazie', titolo: 'Grazie per il download' } }));
  await expect.poll(() => statoDi(shell, 'gettone.exe'), { timeout: 10000 }).toBe('pending');
  await new Promise((ok) => setTimeout(ok, 2500));
  const g = await livelloDi(app, 'programmi-gettone.it');
  expect(g.level, g.title).toBe('safe');
});
