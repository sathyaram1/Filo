// #1822 giro 1, rilievo 1 — un sito che parla col main dal mondo del preload (isolamento rotto) si fa dare da Filo i byte
// di un'immagine di un ALTRO host coi cookie dell'utente, dalla domanda dell'immagine trascinata in una chat: la stessa
// lettura che la domanda dei byte dell'immagine ora rifiuta (senza menu niente cookie).

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

function dalPreload(app, quale) {
  return (codice) => app.evaluate(async ({ BrowserWindow }, { src, codice: c }) => {
    // eslint-disable-next-line no-new-func
    const scegli = new Function('u', `return (${src})(u);`);
    const wcs = BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs?.tabs || []).map((t) => t.view.webContents));
    const wc = wcs.find((x) => { try { return scegli(x.getURL()); } catch (_) { return false; } });
    if (!wc) return { nonTrovata: true };
    try {
      return { risposta: await wc.executeJavaScriptInIsolatedWorld(999, [{ code: c }]) };
    } catch (e) { return { errore: String(e) }; }
  }, { src: quale.toString(), codice });
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('r1 un sito non si fa scaricare un\'immagine di un altro sito coi cookie dell\'utente, nemmeno come immagine trascinata', async ({ app, openTab, testServer }) => {
  const cookieVisti = [];
  const altro = createServer((req, res) => {
    cookieVisti.push(String(req.headers.cookie || ''));
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end(PNG);
  });
  await new Promise((r) => altro.listen(0, r));
  const porta = altro.address().port;
  const img = `http://localhost:${porta}/foto-privata.png`;
  try {
    await testServer.openReady(openTab, '<h1>sito</h1>');
    // Il cookie di sessione che l'utente ha sull'altro sito, nella stessa sessione della scheda.
    const messo = await app.evaluate(async ({ BrowserWindow }, { porta: p }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const tab = w._filoTabs.tabs.find((t) => /^http:\/\/127\.0\.0\.1/.test(String(t.url || '')));
      const ses = tab.view.webContents.session;
      await ses.cookies.set({ url: `http://localhost:${p}/`, name: 'sessione', value: 'segreto-5891', sameSite: 'no_restriction', secure: true });
      const c = await ses.cookies.get({ url: `http://localhost:${p}/` });
      return c.map((x) => x.name);
    }, { porta });
    expect(messo, 'il cookie della prova non si è messo').toContain('sessione');
    const sito = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));

    // Controllo: la domanda dei byte, senza menu, non porta i cookie (il lavoro la chiude così).
    const bytes = await sito(`chrome.runtime.sendMessage(${JSON.stringify({ type: 'image_bytes', url: img })})`);
    expect(bytes.nonTrovata || bytes.errore).toBeFalsy();
    expect(cookieVisti.filter((c) => c.includes('segreto-5891')), 'image_bytes senza menu').toEqual([]);

    cookieVisti.length = 0;
    const r = await sito(`chrome.runtime.sendMessage(${JSON.stringify({ type: 'immagine_trascinata', url: img })})`);
    expect(r.nonTrovata || r.errore).toBeFalsy();
    const conCookie = cookieVisti.filter((c) => c.includes('segreto-5891')).length;
    const letta = Boolean(r.risposta && r.risposta.ok && r.risposta.dataUrl);
    expect({ conCookie, letta }, 'il sito ha avuto i byte di un altro sito chiesti coi cookie dell\'utente').toEqual({ conCookie: 0, letta: false });
  } finally {
    await new Promise((r) => altro.close(r));
  }
});
