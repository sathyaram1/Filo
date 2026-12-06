// Il pulsante "schermo intero" di un sito (HTML5 requestFullscreen, es. il
// player di YouTube) deve portare DAVVERO la pagina a tutto schermo: la
// WebContentsView attiva copre l'intera finestra, nascondendo la barra delle
// tab. Feedback "non funziona il tasto a schermo intero del sito".
//
// Il test ASSERISCE il successo: dopo una requestFullscreen della pagina, lo
// stato `contentFullscreen` del TabManager diventa true (la view sale a top=0).
// Senza gli handler enter/leave-html-full-screen lo stato resterebbe false e
// l'assert sarebbe rosso. Verifica anche l'uscita (leave → torna false).

import { test, expect } from './fixtures/electron.mjs';

async function activeId(shell) {
  return shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
}

function fsState(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    return win ? win._filoTabs.contentFullscreen : null;
  });
}

function nellaPagina(app, tabId, codice) {
  return app.evaluate(({ BrowserWindow }, { tabId, codice }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const tab = win._filoTabs.tabs.find((t) => t.id === tabId);
    return tab.view.webContents.executeJavaScript(codice, true);
  }, { tabId, codice });
}

test('la richiesta di fullscreen della pagina porta la view a tutto schermo', async ({ app, shell, openTab, testServer }) => {
  const url = testServer.html(
    '<html><body style="margin:0"><div id="box" style="width:100px;height:100px;background:#09f"></div></body></html>',
  );
  await openTab(url);
  const id = await activeId(shell);

  // All'inizio non siamo in fullscreen.
  expect(await fsState(app)).toBe(false);

  // requestFullscreen ha bisogno di un gesto utente: executeJavaScript con userGesture=true.
  await nellaPagina(app, id, 'document.getElementById("box").requestFullscreen().catch(()=>{}); true');

  // Il TabManager deve essere entrato in modalità contenuto a tutto schermo.
  await expect.poll(() => fsState(app), { timeout: 8_000 }).toBe(true);
  // enter-html-full-screen arriva al main prima che il documento abbia il suo fullscreenElement: un
  // exitFullscreen in quella finestra di millisecondi è rifiutato («Document not active») e niente esce (#2091.3).
  await expect.poll(() => nellaPagina(app, id, 'document.fullscreenElement?.id || null'), { timeout: 8_000 }).toBe('box');

  // Uscita: la pagina esce dal fullscreen → leave-html-full-screen → torna false.
  const uscita = await nellaPagina(app, id, 'document.exitFullscreen().then(() => "ok", (e) => String(e))');
  expect(uscita, 'la pagina deve poter uscire dal suo schermo intero').toBe('ok');

  await expect.poll(() => fsState(app), { timeout: 8_000 }).toBe(false);
});

// #1461.6 — la finestra sta ancora entrando a schermo intero quando la pagina chiede di uscire: l'uscita non si perde.
const LETTORE = `<html><body style="margin:0"><button id="b" style="width:240px;height:90px">schermo intero</button>
<script>
  window.__subito = false;
  const b = document.getElementById('b');
  b.addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else document.documentElement.requestFullscreen().catch(() => {}); });
  document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement && window.__subito) document.exitFullscreen().catch(() => {}); });
</script></body></html>`;

async function finestraFerma(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    return { filo: !!win._filoTabs.contentFullscreen, finestra: win.isFullScreen() };
  });
}

test('entrata e uscita chieste dalla pagina senza attesa in mezzo: Filo esce dallo schermo intero (#1461.6)', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(LETTORE));
  await page.evaluate(() => { window.__subito = true; });
  await page.locator('#b').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null && window.__subito), { timeout: 8_000 }).toBe(true);
  // La finestra finisce la sua entrata dopo l'uscita della pagina: lo stato che resta è quello chiesto per ultimo.
  await new Promise((r) => setTimeout(r, 1500));
  await expect.poll(() => finestraFerma(app), { timeout: 8_000 }).toEqual({ filo: false, finestra: false });
});

// Su Linux la finestra conferma lo schermo intero più tardi, e una richiesta che contraddice il cambio in corso cade
// (si confronta con lo stato confermato). Questa finestra fa lo stesso, con la conferma a 300 ms.
const finestraLenta = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  let stato = w.isFullScreen();
  w.isFullScreen = () => stato;
  w.setFullScreen = (on) => {
    if (on === stato) return;
    setTimeout(() => {
      if (stato === on) return;
      stato = on;
      w.emit(on ? 'enter-full-screen' : 'leave-full-screen');
    }, 300);
  };
  globalThis.__gestoDelSistema = (on) => { stato = on; w.emit(on ? 'enter-full-screen' : 'leave-full-screen'); };
});

test('un\'uscita chiesta mentre la finestra sta ancora entrando non si perde; un gesto del sistema si adotta (#1461.6)', async ({ app, openTab, testServer }) => {
  await openTab(testServer.html('<html><body>pagina</body></html>'));
  await finestraLenta(app);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    tm.setContentFullscreen(true);
    tm.setContentFullscreen(false);
  });
  await new Promise((r) => setTimeout(r, 1500));
  expect(await finestraFerma(app), 'vale l\'ultima richiesta, anche se la finestra ha finito di entrare dopo').toEqual({ filo: false, finestra: false });

  await app.evaluate(() => globalThis.__gestoDelSistema(true));
  expect(await finestraFerma(app), 'lo schermo intero preso dal sistema diventa quello di Filo').toEqual({ filo: true, finestra: true });
  await app.evaluate(() => globalThis.__gestoDelSistema(false));
  expect(await finestraFerma(app)).toEqual({ filo: false, finestra: false });
});

test('doppio clic svelto sul pulsante dello schermo intero di un video: Filo torna fuori (#1461.6)', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(LETTORE));
  const box = await page.locator('#b').boundingBox();
  await page.mouse.click(box.x + 40, box.y + 40);
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement), { timeout: 8_000 }).toBe(true);
  await page.mouse.click(box.x + 40, box.y + 40);
  await new Promise((r) => setTimeout(r, 1500));
  await expect.poll(() => finestraFerma(app), { timeout: 8_000 }).toEqual({ filo: false, finestra: false });
});
