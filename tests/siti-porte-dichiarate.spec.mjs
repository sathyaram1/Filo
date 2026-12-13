// Le due porte che l'owner ha lasciato aperte e dichiarate (#589.1, riordino del 17/10, scelta A): restano rosso atteso
// finché non le chiude il lavoro che le prende. Quando una passa («Expected to fail, but passed») la porta è chiusa:
// si toglie il segno. Isolamento rotto: il codice del sito gira nel mondo del preload (999).

import { test, expect } from './fixtures/electron.mjs';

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

async function modelloFinto(app) {
  await app.evaluate(async () => {
    await globalThis.SN_HANDLE_MESSAGE({ type: 'update_settings', settings: { apiKeys: { openrouter: 'sk-or-v1-mia' } } },
      { tab: { id: 5, url: 'filo://options/options.html' }, url: 'filo://options/options.html' });
    globalThis.__chiamateModello = [];
    const vero = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const u = String(input && input.url ? input.url : input);
      if (u.includes('openrouter.ai/api/v1/chat/completions')) {
        globalThis.__chiamateModello.push(String((init && init.body) || ''));
        return new Response(JSON.stringify({ id: 'g', choices: [{ message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 5, completion_tokens: 5 } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return vero(input, init);
    };
  });
}

test('porta 1: un sito di sfondo, senza un gesto, non fa lavorare il modello dell\'utente su un testo scelto da lui', async ({ app, openTab, testServer }) => {
  test.fail(true, 'porta dichiarata (owner 17/10/2026): modello, voce e ricerca usati da un sito senza gesto');
  await modelloFinto(app);
  await testServer.openReady(openTab, '<h1>sfondo</h1>', { pubblico: true });
  await testServer.openReady(openTab, '<h1>in vista</h1>');
  const sfondo = dalPreload(app, (u) => u.startsWith('http://sito-pubblico.test'));
  const r = await sfondo(`chrome.runtime.sendMessage({ type: 'ai_request', action: 'filo_chat',
    payload: { messages: [{ role: 'user', content: 'PROMPT-DEL-SITO scrivimi mille righe' }] } })`);
  expect(r.nonTrovata || r.errore).toBeFalsy();
  const chiamate = await app.evaluate(() => globalThis.__chiamateModello);
  expect(chiamate.filter((b) => b.includes('PROMPT-DEL-SITO')), 'il modello dell\'utente ha lavorato per il sito').toEqual([]);
});

test('porta 2: dopo un clic qualunque sul sito, il sito non cancella il dizionario personale', async ({ app, openTab, testServer }) => {
  test.fail(true, 'porta dichiarata (owner 17/10/2026): il gesto per Filo vale per un clic qualunque sul sito, la chiude il menu fuori dalla pagina (#1055, #1056)');
  await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
  const pagina = await testServer.openReady(openTab, '<h1>Negozio</h1><button id="continua" style="width:300px;height:80px">Continua</button>');
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    w.focus();
    w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents.focus();
  });
  await pagina.click('#continua');
  const sito = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));
  const r = await sito(`chrome.storage.local.remove(['sn_personal_dict'])`);
  expect(r.nonTrovata || r.errore).toBeFalsy();
  const dizionario = await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));
  expect(dizionario, 'col clic dato al sito il sito ha cancellato il dizionario personale').toEqual(['Sathya', 'Filo']);
});
