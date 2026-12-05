// #1822 giro 2 — il segnale «clic sull'interfaccia di Filo nella pagina» lo può mandare il sito stesso, senza nessun
// input dell'utente: da lì passano le domande che vogliono un gesto (dizionario, invito), come se l'utente avesse cliccato.

import { test, expect } from '../../fixtures/electron.mjs';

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

// Il sito parla sul canale del gesto di Filo, ammesso alle pagine web, come lo chiamerebbe il preload.
const gestoFinto = (app) => app.evaluate(({ BrowserWindow, ipcMain }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  const wc = w._filoTabs.tabs.find((t) => /^http:\/\/127\.0\.0\.1/.test(String(t.url || ''))).view.webContents;
  const ev = { sender: wc, senderFrame: wc.mainFrame, returnValue: undefined };
  for (const f of ipcMain.listeners('filo:gesto-di-filo')) f(ev);
  return ev.returnValue;
});

test('r2 senza un input dell\'utente il sito non cancella il dizionario personale né fa riscattare un invito', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
  await testServer.openReady(openTab, '<h1>sito</h1>');
  const sito = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));

  // Senza niente: rifiutate, come dice la regola del gesto.
  const prima = await sito(`chrome.runtime.sendMessage({ type: 'wallet_invite_open', link: 'https://filo.red/i/AAAA2222' })`);
  expect(prima.risposta, 'senza gesto l\'invito è rifiutato').toMatchObject({ ok: false, code: 'forbidden' });

  expect(await gestoFinto(app)).toBe(true);
  const r = await sito(`chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)`);
  expect(r.nonTrovata || r.errore).toBeFalsy();
  const dizionario = await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));
  const invito = await sito(`chrome.runtime.sendMessage({ type: 'wallet_invite_open', link: 'https://filo.red/i/AAAA2222' })`);
  expect({ dizionario, invito: invito.risposta?.code || invito.risposta?.ok }, 'il gesto finto del sito vale come un clic dell\'utente')
    .toEqual({ dizionario: ['Sathya', 'Filo'], invito: 'forbidden' });
});
