// Esplorazione: la prova di prima (conto che parte appena la scheda ha l'icona) con le impostazioni lente: deve essere rossa,
// e la richiesta in più deve venire dalla pagina (con referrer della pagina), non dalla riga.
import { test, expect } from '../../fixtures/electron.mjs';
import { chiudiLaRete } from '../../helpers/reteChiusa.mjs';

const PNG_BLU = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPQCDgBAAHkAUEYgvCnAAAAAElFTkSuQmCC';
const dato = (b64) => `data:image/png;base64,${b64}`;

test('senza attendere il colore, la richiesta della pagina finisce nel conto', async ({ app, openTab }) => {
  await chiudiLaRete(app);
  await app.evaluate(({ session }, { blu }) => {
    const richieste = [];
    globalThis.__richiesteSiti = richieste;
    const png = (b64) => new Response(Buffer.from(b64, 'base64'), { headers: { 'content-type': 'image/png' } });
    session.defaultSession.protocol.handle('https', (req) => {
      const u = new URL(req.url);
      if (!/\.test$/.test(u.hostname)) return globalThis.__reteChiusa.resto(req);
      richieste.push({ r: `${u.hostname}${u.pathname}`, ref: req.referrer || '', modo: req.headers.get('sec-fetch-mode') || '', dest: req.headers.get('sec-fetch-dest') || '' });
      if (u.pathname === '/icona-della-scheda.png') return png(blu);
      return new Response('<!doctype html><html><head><meta charset="utf-8"><title>Sito</title><link rel="icon" href="/icona-della-scheda.png"></head><body><h1>Sito</h1></body></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
    });
    const S = globalThis.SN_STORAGE;
    const vera = S.getSettings;
    globalThis.__impostazioniLente = true;
    S.getSettings = async (...a) => {
      if (globalThis.__impostazioniLente) await new Promise((ok) => setTimeout(ok, 800));
      return vera.apply(S, a);
    };
  }, { blu: PNG_BLU });
  await openTab('https://scheda.test/pagina');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return (w._filoTabs.tabs.find((t) => /scheda\.test/.test(t.url || '')) || {}).favicon || '';
  }), { timeout: 15000 }).toBe(dato(PNG_BLU));
  const prima = await app.evaluate(() => globalThis.__richiesteSiti.slice());
  await app.evaluate(() => { globalThis.__impostazioniLente = false; });
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return !!(w._filoTabs.tabs.find((t) => /scheda\.test/.test(t.url || '')) || {})._identitaNota;
  }), { timeout: 15000 }).toBe(true);
  const dopo = (await app.evaluate(() => globalThis.__richiesteSiti.slice())).slice(prima.length);
  console.log('PRIMA', JSON.stringify(prima));
  console.log('DOPO', JSON.stringify(dopo));
  expect(dopo.length).toBeGreaterThan(0);
});
