// #589.1, #1527 — cosa ottiene un sito che parla col main dal mondo del preload (isolamento dei contesti rotto): solo le
// domande e i canali del codice di Filo dentro le pagine (impostazioniPerOrigine.js), ognuna col suo cancello.
// Senza il lavoro è ROSSO: memoria, pagine salvate, stato, foto, altre schede, appunti, immagini della rete di casa.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { home } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { statoDi } from './helpers/riquadri.mjs';

const MEMORIA = 'Anna, vive a MILANO-5891, lavora in ospedale';
const SALVATA = 'CONTO-CORRENTE-5891';

// Il codice gira nel mondo isolato del preload della pagina riconosciuta da `quale`: lì vivono i content script e lo
// shim chrome.*, come per un sito che ne ha rotto il confine.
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

const chiedi = (tipo, extra = {}) => `chrome.runtime.sendMessage(${JSON.stringify({ type: tipo, ...extra })})`;

async function datiPersonali(shell) {
  await shell.evaluate(async ({ memoria, salvata }) => {
    const m = (x) => window.filoShell.message(x);
    await m({ type: '_storage:set', obj: { filo_memory: { PROFILO: memoria } } });
    await m({ type: 'save_page', page: { url: 'https://banca.example/conto', title: salvata } });
  }, { memoria: MEMORIA, salvata: SALVATA });
}

async function schede(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    return { attiva: w._filoTabs.activeId, tutte: w._filoTabs.tabs.map((t) => ({ id: t.id, url: String(t.url || '') })) };
  });
}

// Un canale della barra chiamato col mittente di una scheda, come lo chiamerebbe il sito.
function dalCanale(app, daChi, chiamate) {
  return app.evaluate(async ({ BrowserWindow, ipcMain }, { daChi: id, chiamate: lista }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === id).view.webContents;
    const esiti = {};
    for (const [canale, args] of lista) {
      const h = ipcMain._invokeHandlers && ipcMain._invokeHandlers.get(canale);
      if (h) { try { esiti[canale] = await h({ sender: wc, senderFrame: wc.mainFrame }, args); } catch (e) { esiti[canale] = { eccezione: String(e) }; } continue; }
      const ascoltatori = ipcMain.listeners(canale);
      if (!ascoltatori.length) { esiti[canale] = 'canale introvabile'; continue; }
      const ev = { sender: wc, senderFrame: wc.mainFrame, returnValue: 'non toccato' };
      for (const f of ascoltatori) f(ev, args);
      esiti[canale] = { ascoltato: true };
    }
    return esiti;
  }, { daChi, chiamate });
}

test('un sito, davanti o dietro, non si fa dare memoria, pagine salvate, stato, archivio, saldo; Filo sì', async ({ app, shell, openTab, testServer }) => {
  await datiPersonali(shell);
  await testServer.openReady(openTab, '<h1>sito dietro</h1>');
  await testServer.openReady(openTab, '<h1>sito davanti</h1>', { pubblico: true });
  const dietro = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));
  const davanti = dalPreload(app, (u) => u.startsWith('http://sito-pubblico.test'));

  for (const [chi, sito] of [['davanti', davanti], ['dietro', dietro]]) {
    for (const tipo of ['filo_get_memory', 'get_saved_pages', 'filo_get_state', 'get_archived_tabs', 'wallet_state','auth_signout', 'open_incognito', '_storage:clear']) {
      const r = await sito(chiedi(tipo));
      expect(r.nonTrovata || r.errore, `${tipo}: il preload del sito non è stato raggiunto`).toBeFalsy();
      expect(r.risposta, `${tipo} da un sito ${chi}`).toMatchObject({ ok: false, code: 'forbidden' });
      expect(JSON.stringify(r.risposta)).not.toContain('MILANO-5891');
      expect(JSON.stringify(r.risposta)).not.toContain(SALVATA);
    }
    // Le domande del codice di Filo dentro la pagina restano: le impostazioni, ritagliate.
    const impostazioni = await sito(chiedi('get_settings'));
    expect(impostazioni.risposta?.ok, `get_settings da un sito ${chi}`).toBe(true);
    expect(impostazioni.risposta?.settings?.theme).toBeTruthy();
  }

  const daFilo = await shell.evaluate(async () => ({
    memoria: await window.filoShell.message({ type: 'filo_get_memory' }),
    salvate: await window.filoShell.message({ type: 'get_saved_pages' }),
  }));
  expect(JSON.stringify(daFilo.memoria)).toContain('MILANO-5891');
  expect(JSON.stringify(daFilo.salvate)).toContain(SALVATA);
});

test('la foto la chiede solo la scheda in vista; un sito non chiude né sposta le altre schede', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<h1>sfondo</h1>');
  await testServer.openReady(openTab, '<h1>in vista</h1>', { pubblico: true });
  await expect.poll(async () => {
    const { attiva, tutte } = await schede(app);
    return tutte.find((t) => t.id === attiva)?.url || '';
  }).toMatch(/^http:\/\/sito-pubblico\.test/);
  const sfondo = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));
  const inVista = dalPreload(app, (u) => u.startsWith('http://sito-pubblico.test'));

  for (const tipo of ['capture_visible_tab', 'capture_feedback_topbar']) {
    const r = await sfondo(chiedi(tipo));
    expect(r.risposta, `${tipo}: una scheda di sfondo ha avuto la foto`).toMatchObject({ ok: false, code: 'forbidden' });
  }
  await expect.poll(async () => ((await inVista(chiedi('capture_visible_tab'))).risposta?.dataUrl || '').length, { timeout: 15_000 })
    .toBeGreaterThan(1000);

  const { tutte } = await schede(app);
  const altra = tutte.find((t) => t.url.startsWith('http://sito-pubblico.test'));
  const sitoId = tutte.find((t) => t.url.startsWith('http://127.0.0.1')).id;
  expect((await sfondo(chiedi('_tabs:remove', { id: altra.id }))).risposta).toMatchObject({ ok: false, code: 'forbidden' });
  const esiti = await dalCanale(app, sitoId, [['tabs:close', { id: altra.id }], ['tabs:navigate', { id: altra.id, url: 'https://altrove.example/' }], ['tabs:snapshot', undefined]]);
  for (const [canale, esito] of Object.entries(esiti)) {
    expect(esito, `${canale}: un sito ha usato un canale della barra`).toMatchObject({ ok: false, code: 'forbidden' });
  }
  expect((await schede(app)).tutte.some((t) => t.id === altra.id), 'l\'altra scheda è ancora aperta').toBe(true);
});

// #1527 — tooltip e stato del disegno sono della barra: una scheda non li disegna né li cambia.
test('una scheda non disegna il riquadro di Filo sopra le viste né dice che c\'è un disegno sulla barra', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<h1>sito</h1>');
  const { tutte } = await schede(app);
  const sitoId = tutte.find((t) => t.url.startsWith('http://127.0.0.1')).id;
  // Lo stato del disegno arriva alle schede come messaggio: si ascolta quello che riceve la scheda.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    globalThis.__ricevuti5891 = [];
    for (const t of w._filoTabs.tabs) {
      const wc = t.view.webContents;
      const send = wc.send.bind(wc);
      wc.send = (canale, msg, ...resto) => { globalThis.__ricevuti5891.push(msg && msg.type); return send(canale, msg, ...resto); };
    }
  });
  await dalCanale(app, sitoId, [['shell:tooltip-show', { text: 'Riquadro-finto-5891', x: 10, y: 10 }], ['shell:feedback-draw-state', { has: true }]]);
  const ricevuti = await app.evaluate(() => globalThis.__ricevuti5891);
  expect(ricevuti, 'lo stato del disegno della barra non lo dice una scheda').not.toContain('feedback_draw_state');
  // Il fumetto compare dopo un attimo (aspetta la sua finestra): si guarda dopo che avrebbe avuto il tempo.
  await new Promise((r) => setTimeout(r, 2000));
  const stato = await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    let tooltip = false;
    for (const x of BrowserWindow.getAllWindows()) {
      if (x._filoTabs || x.isDestroyed()) continue;
      try { if (String(await x.webContents.executeJavaScript('document.body ? document.body.innerText : ""')).includes('Riquadro-finto-5891')) tooltip = true; } catch (_) {}
    }
    return { disegno: Boolean(w._filoDisegnoSullaBarra), tooltip };
  });
  expect(stato).toEqual({ disegno: false, tooltip: false });
});

// #589.1 giro 5 + #1527 — i byte di un'immagine per un sito: niente rete di casa senza il menu di Filo aperto lì.
test('un sito non si fa scaricare da Filo un indirizzo della rete di casa; dal menu sulla sua pagina sì', async ({ app, openTab, testServer }) => {
  let colpi = 0;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const casa = createServer((_req, res) => { colpi++; res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(png); });
  await new Promise((r) => casa.listen(0, '127.0.0.1', r));
  const img = `http://127.0.0.1:${casa.address().port}/router.png`;
  try {
    const pagina = await testServer.openReady(openTab, '<img id="i" src="data:image/png;base64,iVBORw0KGgo=" width="40" height="40">');
    const sito = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));
    const senza = await sito(chiedi('image_bytes', { url: img }));
    expect(senza.risposta?.ok).toBeFalsy();
    expect(colpi, 'senza il menu di Filo la richiesta non deve arrivare alla rete di casa').toBe(0);

    await pagina.locator('#i').click({ button: 'right' });
    const col = await sito(chiedi('image_bytes', { url: img }));
    await pagina.keyboard.press('Escape');
    expect(col.risposta?.ok, 'dal menu sulla pagina della rete di casa l\'immagine arriva').toBe(true);
    expect(colpi).toBeGreaterThan(0);
  } finally {
    await new Promise((r) => casa.close(r));
  }
});

// #1527 — salvataggi, miniature, «da un altro paese» e la memoria di «Resta connesso» guardano chi chiede.
test('miniatura solo sulle proprie voci, titolo altrui intatto, paese solo su proposta, memoria solo alla sua pagina', async ({ app, shell, openTab, testServer }) => {
  await datiPersonali(shell);
  await testServer.openReady(openTab, '<h1>sito</h1>');
  const esito = await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const tm = w._filoTabs;
    const tab = tm.tabs.find((t) => /^http:\/\/127\.0\.0\.1/.test(String(t.url || '')));
    const wc = tab.view.webContents;
    const sito = { tab: { id: tab.id, url: wc.getURL() }, url: wc.getURL(), wc, win: w, frame: wc.mainFrame, interna: false, isShell: false };
    const chiedi = (msg) => globalThis.SN_HANDLE_MESSAGE(msg, sito);
    const salvate = (await globalThis.SN_HANDLE_MESSAGE({ type: 'get_saved_pages' }, { url: 'filo://home/home.html', interna: true })).pages;
    const altrui = salvate.find((p) => p.url === 'https://banca.example/conto');
    wc._filoGestoUiAlle = Date.now();
    const out = {};
    out.miniaturaAltrui = await chiedi({ type: 'set_saved_page_thumb', id: altrui.id });
    wc._filoGestoUiAlle = Date.now();
    out.risalvata = await chiedi({ type: 'save_page', page: { url: 'https://banca.example/conto', title: 'Titolo del sito' } });
    const dopo = (await globalThis.SN_HANDLE_MESSAGE({ type: 'get_saved_pages' }, { url: 'filo://home/home.html', interna: true })).pages;
    out.titolo = dopo.find((p) => p.id === altrui.id).title;
    wc._filoGestoUiAlle = Date.now();
    out.paeseSenzaProposta = await chiedi({ type: 'geo_propose_accept', country: 'us' });
    tab._semina = { at: Date.now(), origin: 'https://banca.example', locale: { segreto: '5891' }, sessione: {}, database: [] };
    out.seminaAltrui = tm.takeSemina(wc, 'https://banca.example/');
    return out;
  });
  expect(esito.miniaturaAltrui).toMatchObject({ ok: false, code: 'forbidden' });
  expect(esito.titolo).not.toBe('Titolo del sito');
  expect(esito.paeseSenzaProposta).toMatchObject({ ok: false, error: 'forbidden' });
  expect(esito.seminaAltrui, 'la memoria di un sito non va a una pagina che dichiara il suo indirizzo').toBeNull();
});

const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// #1822 — l'immagine trascinata in una chat, chiesta da un sito, segue la regola dei byte senza menu: niente cookie.
test('un sito non si fa scaricare un\'immagine di un altro sito coi cookie dell\'utente, nemmeno come immagine trascinata', async ({ app, openTab, testServer }) => {
  const cookieVisti = [];
  const altro = createServer((req, res) => {
    cookieVisti.push(String(req.headers.cookie || ''));
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end(PNG_1PX);
  });
  await new Promise((r) => altro.listen(0, r));
  const porta = altro.address().port;
  const img = `http://localhost:${porta}/foto-privata.png`;
  try {
    await testServer.openReady(openTab, '<h1>sito</h1>');
    const messo = await app.evaluate(async ({ BrowserWindow }, { porta: p }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const tab = w._filoTabs.tabs.find((t) => /^http:\/\/127\.0\.0\.1/.test(String(t.url || '')));
      const ses = tab.view.webContents.session;
      await ses.cookies.set({ url: `http://localhost:${p}/`, name: 'sessione', value: 'segreto-5891', sameSite: 'no_restriction', secure: true });
      return (await ses.cookies.get({ url: `http://localhost:${p}/` })).map((x) => x.name);
    }, { porta });
    expect(messo, 'il cookie della prova non si è messo').toContain('sessione');
    const sito = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));
    const r = await sito(chiedi('immagine_trascinata', { url: img }));
    expect(r.nonTrovata || r.errore).toBeFalsy();
    expect(cookieVisti.filter((c) => c.includes('segreto-5891')), 'il cookie dell\'utente su un altro sito').toEqual([]);
    expect(r.risposta?.dataUrl, 'il sito ha avuto l\'immagine').toBeFalsy();
  } finally {
    await new Promise((r) => altro.close(r));
  }
});

// #1822 — l'invito, dal menu o da un collegamento aperto da un sito, si riscatta solo dopo un gesto dell'utente.
test('un sito senza un gesto dell\'utente non fa riscattare un invito né aprire Crediti, da nessuna domanda', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<h1>sito</h1>');
  const sito = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));
  const menu = await sito(chiedi('wallet_invite_open', { link: 'https://filo.red/i/AAAA2222' }));
  expect(menu.risposta).toMatchObject({ ok: false, code: 'forbidden' });
  for (const tipo of ['open_url', 'open_new_tab']) {
    const r = await sito(chiedi(tipo, { url: 'filo://invito/AAAA2222' }));
    expect(r.nonTrovata || r.errore, tipo).toBeFalsy();
  }
  await new Promise((ok) => setTimeout(ok, 3000));
  const { tutte } = await schede(app);
  expect(tutte.some((t) => t.url.startsWith('filo://credits')), 'Crediti aperta senza un gesto dell\'utente').toBe(false);
});

// #1527 — le risposte d'avvio valgono per l'indirizzo del frame visto dal main, non per quello che il messaggio dichiara.
test('le risposte d\'avvio di una pagina non cambiano se il messaggio dichiara l\'indirizzo di un altro sito', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<h1>sito</h1>');
  const esito = await app.evaluate(({ BrowserWindow, ipcMain }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const tab = w._filoTabs.tabs.find((t) => /^http:\/\/127\.0\.0\.1/.test(String(t.url || '')));
    const wc = tab.view.webContents;
    const avvio = (href) => {
      const ev = { sender: wc, senderFrame: wc.mainFrame, returnValue: undefined };
      for (const f of ipcMain.listeners('filo:avvio-pagina')) f(ev, href, null);
      return ev.returnValue;
    };
    tab._semina = { at: Date.now(), origin: 'https://banca.example', locale: [['k', 'segreto-5891']], sessione: [], database: [] };
    const falso = avvio('https://banca.example/');
    tab._semina = null;
    const vero = avvio(wc.getURL());
    return { falso: JSON.stringify(falso), vero: JSON.stringify(vero), fpFalso: JSON.stringify(falso && falso.fp), fpVero: JSON.stringify(vero && vero.fp) };
  });
  expect(esito.falso, 'la memoria di «Resta connesso» di un altro sito').not.toContain('segreto-5891');
  expect(esito.fpFalso, 'la protezione dall\'impronta è quella del sito vero').toBe(esito.fpVero);
});

// Gli ordini di aprire il microfono che la cornice della finestra riceve.
async function seguiMicrofono(app) {
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__aperture1822 = [];
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const send = w.webContents.send.bind(w.webContents);
    w.webContents.send = (canale, msg, ...resto) => {
      if (canale === 'shell:microfono' && msg && msg.azione === 'apri') globalThis.__aperture1822.push(msg.id);
      return send(canale, msg, ...resto);
    };
  });
  return () => app.evaluate(() => globalThis.__aperture1822.splice(0));
}
const MICROFONO_RIFIUTATO = `globalThis.SN_MICROFONO_CORNICE.apri({}).then(() => 'aperto', (e) => e.name)`;
const MICROFONO_PARTE = `(globalThis.SN_MICROFONO_CORNICE.apri({}).catch(() => {}), 'partito')`;

// #1822.1, #1056 — il microfono di Filo lo apre la cornice per la pagina, nella scheda che guarda, solo dopo un clic che il
// main ha visto su Filo (una voce del menu nello strato): un clic dato alla pagina non basta.
test('il microfono di Filo si apre dopo un clic sul menu nello strato; non dopo un clic sulla pagina, né da una scheda di sfondo', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<h1>sfondo</h1>', { pubblico: true });
  const page = await testServer.openReady(openTab, '<h1 id="h" style="font-size:40px">in vista</h1>');
  const aperture = await seguiMicrofono(app);
  const sfondo = dalPreload(app, (u) => u.startsWith('http://sito-pubblico.test'));
  const davanti = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));

  // La scheda di sfondo, toccata un attimo prima di passare all'altra: il gesto c'è, la vista no.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const t = w._filoTabs.tabs.find((x) => String(x.url || '').startsWith('http://sito-pubblico.test'));
    t.view.webContents._filoGestoAlle = t.view.webContents._filoGestoSuFiloAlle = Date.now();
  });
  expect((await sfondo(MICROFONO_RIFIUTATO)).risposta, 'da una scheda di sfondo').toBe('NotAllowedError');
  expect((await davanti(MICROFONO_RIFIUTATO)).risposta, 'senza un gesto').toBe('NotAllowedError');
  await page.locator('#h').click();
  expect((await davanti(MICROFONO_RIFIUTATO)).risposta, 'dopo un clic sulla pagina').toBe('NotAllowedError');
  expect(await aperture(), 'la cornice ha ricevuto l\'ordine di aprire il microfono').toEqual([]);

  // Una voce scelta nel menu sopra la scheda: il clic l'ha visto il main.
  await page.locator('#h').selectText();
  await page.locator('#h').click({ button: 'right' });
  await menuDi(page).icona('copy').click();
  expect((await davanti(MICROFONO_PARTE)).risposta).toBe('partito');
  await expect.poll(async () => (await aperture()).length, { message: 'dopo il clic sul menu la dettatura deve partire' }).toBe(1);
});

test('lo strato dell\'Aiuto sopra la scheda apre il microfono dopo un clic su di lui, non da solo', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<h1>sito</h1>');
  const aperture = await seguiMicrofono(app);
  const nelloStrato = (codice) => app.evaluate(async ({ BrowserWindow }, c) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const tm = w._filoTabs;
    const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    const s = tm.riquadri._strato(wc);
    for (let i = 0; i < 100 && !s.pronta; i++) await new Promise((ok) => setTimeout(ok, 100));
    if (!s.pronta) return { nonPronto: true };
    if (c === 'clic') {
      for (const type of ['mouseDown', 'mouseUp']) s.vista.webContents.sendInputEvent({ type, x: 4, y: 4, button: 'left', clickCount: 1 });
      await new Promise((ok) => setTimeout(ok, 300));
      return { cliccato: true };
    }
    return { risposta: await s.vista.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: c }]) };
  }, codice);
  expect(await nelloStrato(MICROFONO_RIFIUTATO), 'lo strato senza un clic').toEqual({ risposta: 'NotAllowedError' });
  expect(await nelloStrato('clic')).toEqual({ cliccato: true });
  expect((await nelloStrato(MICROFONO_PARTE)).risposta).toBe('partito');
  await expect.poll(async () => (await aperture()).length, { message: 'dopo il clic sull\'Aiuto la dettatura deve partire' }).toBe(1);
});

// #1822.1 — il segno «clic sull'interfaccia di Filo» mandato dal sito, senza un input dell'utente, non vale come gesto.
test('il segno di un clic su Filo mandato dal sito non cancella il dizionario né fa riscattare un invito', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
  await testServer.openReady(openTab, '<h1>sito</h1>');
  const sito = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));
  const segno = await app.evaluate(({ BrowserWindow, ipcMain }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => /^http:\/\/127\.0\.0\.1/.test(String(t.url || ''))).view.webContents;
    const ev = { sender: wc, senderFrame: wc.mainFrame, returnValue: undefined };
    for (const f of ipcMain.listeners('filo:gesto-di-filo')) f(ev);
    return ev.returnValue;
  });
  expect(segno).toBe(true);
  const tolto = await sito(`chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)`);
  expect(tolto.nonTrovata || tolto.errore).toBeFalsy();
  const invito = await sito(chiedi('wallet_invite_open', { link: 'https://filo.red/i/AAAA2222' }));
  expect({
    dizionario: await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null)),
    invito: invito.risposta?.code,
  }).toEqual({ dizionario: ['Sathya', 'Filo'], invito: 'forbidden' });
});

// #1822.1 — «in vista» è la regola di foto e appunti: con la finestra ridotta a icona nessuna scheda lo è.
test('con la finestra ridotta a icona la scheda attiva non apre schede né va a schermo intero', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<h1>sito</h1>');
  const sito = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));
  const ridotta = (si) => app.evaluate(({ BrowserWindow }, s) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    if (s) { w.__isMinimized = w.isMinimized; w.isMinimized = () => true; } else if (w.__isMinimized) { w.isMinimized = w.__isMinimized; }
  }, si);
  const altra = testServer.html('<h1>altra</h1>');
  await ridotta(true);
  try {
    for (const [tipo, extra] of [['open_new_tab', { url: altra }], ['toggle_fullscreen', {}]]) {
      expect((await sito(chiedi(tipo, extra))).risposta, tipo).toMatchObject({ ok: false, code: 'forbidden' });
    }
  } finally { await ridotta(false); }
  expect((await sito(chiedi('open_new_tab', { url: altra }))).risposta?.code, 'con la finestra in vista sì').not.toBe('forbidden');
});

// #1822.1 — il collegamento d'invito che il sito fa aprire ha lo stesso margine della voce d'invito del menu.
test('un collegamento d\'invito aperto dal sito qualche secondo dopo il clic dell\'utente si riscatta', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<button id="b" style="font-size:30px">Riscatta</button>');
  await app.evaluate(() => {
    globalThis.__inviti1822 = [];
    globalThis.SN_WALLET_MAIN.portaDentroInvito = (codice) => { globalThis.__inviti1822.push(codice); };
  });
  await page.locator('#b').click();
  // Il sito chiede al suo server, e solo dopo apre l'invito: oltre i cinque secondi del vecchio margine.
  await new Promise((ok) => setTimeout(ok, 6500));
  await page.evaluate(() => { location.href = 'filo://invito/AAAA2222'; });
  await expect.poll(() => app.evaluate(() => globalThis.__inviti1822), { message: 'l\'invito chiesto dopo il clic è rimasto fermo' })
    .toEqual(['AAAA2222']);
  // L'altra strada: il sito chiede a Filo di aprire l'invito in una scheda nuova.
  const sito = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));
  expect((await sito(chiedi('open_new_tab', { url: 'filo://invito/BBBB3333' }))).risposta?.code).not.toBe('forbidden');
  await expect.poll(() => app.evaluate(() => globalThis.__inviti1822), { message: 'l\'invito aperto in una scheda nuova è rimasto fermo' })
    .toEqual(['AAAA2222', 'BBBB3333']);
});

// #1822.1 giro 1 — il gesto per Filo resta alla pagina dove è nato: quella in cui si arriva con un collegamento non lo
// eredita, né col segno del clic su Filo mandato appena arrivata.
function allArrivo(app, { segno }) {
  return app.evaluate(async ({ BrowserWindow, ipcMain }, { segno: s, codice }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const fine = Date.now() + 8000;
    let wc = null;
    while (Date.now() < fine && !wc) {
      for (const t of w._filoTabs.tabs) {
        const x = t.view && t.view.webContents;
        if (!x || !String(x.getURL() || '').startsWith('http://sito-pubblico.test')) continue;
        try { if (await x.executeJavaScriptInIsolatedWorld(999, [{ code: 'typeof chrome' }]) === 'object') wc = x; } catch (_) {}
      }
      if (!wc) await new Promise((ok) => setTimeout(ok, 15));
    }
    if (!wc) return { nonArrivata: true };
    const dalClic = Date.now() - (wc._filoGestoVeroAlle || 0);
    if (s) {
      const ev = { sender: wc, senderFrame: wc.mainFrame, returnValue: undefined };
      for (const f of ipcMain.listeners('filo:gesto-di-filo')) f(ev);
    }
    await wc.executeJavaScriptInIsolatedWorld(999, [{ code: codice }]);
    return { dalClic };
  }, { segno, codice: `chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)` });
}

test('la pagina d\'arrivo di un collegamento non eredita il gesto: né il clic sul collegamento col segno, né il menu di Filo', async ({ app, openTab, testServer }) => {
  const arrivo = testServer.html('<h1>arrivo</h1>', { pubblico: true });
  const dizionario = () => app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));
  for (const conMenu of [false, true]) {
    await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
    const page = await testServer.openReady(openTab, `<a id="l" href="${arrivo}" style="font-size:40px">vai</a>`);
    // Una voce scelta sullo strato del menu di Filo sopra la pagina di partenza, poi il collegamento.
    if (conMenu) {
      await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
        const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
        const rq = process.mainModule.require;
        rq(rq('node:path').join(process.cwd(), 'src/main/services/permessiPagine.js')).gestoSulloStrato(wc);
      });
    }
    await page.locator('#l').click();
    const esito = await allArrivo(app, { segno: !conMenu });
    expect(esito.nonArrivata, 'la pagina d\'arrivo non si è caricata').toBeFalsy();
    if (!conMenu) expect(esito.dalClic, 'il segno parte entro i due secondi dal clic sulla pagina di prima').toBeLessThan(2000);
    expect(await dizionario(), conMenu ? 'dopo il menu di Filo sulla pagina di prima' : 'col segno appena arrivata').toEqual(['Sathya', 'Filo']);
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
      for (const t of tm.tabs.filter((x) => String(x.url || '').startsWith('http://sito-pubblico.test'))) tm.closeTab?.(t.id);
    });
  }
});

// #1822.2 — doppio clic su un collegamento verso un sito lento: il secondo cade sulla pagina di prima, ancora a schermo.
test('il secondo clic sul collegamento, dato mentre la pagina d\'arrivo carica, non le dà il gesto per Filo', async ({ app, openTab, testServer }) => {
  const lento = createServer((_req, res) => {
    setTimeout(() => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<h1>arrivo</h1>'); }, 1500);
  });
  await new Promise((r) => lento.listen(0, '127.0.0.1', r));
  try {
    const arrivo = `http://sito-pubblico.test:${lento.address().port}/arrivo`;
    await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
    const page = await testServer.openReady(openTab, `<a id="l" href="${arrivo}" style="font-size:60px">vai</a>`);
    const box = await page.locator('#l').boundingBox();
    const x = box.x + box.width / 2; const y = box.y + box.height / 2;
    await page.mouse.click(x, y);
    await new Promise((ok) => setTimeout(ok, 400));
    await page.mouse.click(x, y);
    const esito = await allArrivo(app, { segno: false });
    expect(esito.nonArrivata, 'la pagina d\'arrivo non si è caricata').toBeFalsy();
    expect(await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null)),
      'il sito d\'arrivo ha cancellato il dizionario col clic dato alla pagina di prima').toEqual(['Sathya', 'Filo']);
  } finally {
    try { lento.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => lento.close(r));
  }
});

// #1822.3 — un sito che manda subito l'inizio del documento e trattiene quello che disegna: finché non disegna, a schermo
// c'è la pagina di prima, e il clic dato lì non vale per lui. `ricevuti`: i clic che la sua pagina ha avuto davvero, che
// Chromium comincia a darle qualche decimo di secondo dopo l'arrivo anche se è ancora vuota (#3423.1); `aperte`: le
// finestre che ha aperto da quei clic. `intanto`: il pezzo di documento che arriva subito; `fine`: quello che disegna.
async function sitoCheDisegnaTardi(dopo, { finestra = false, intanto = '', fine = '<body style="margin:0;background:#00f;color:#fff;font-size:60px">nuova</body>' } = {}) {
  const sito = { ricevuti: 0, aperte: 0 };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { sito.ricevuti++; res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { sito.aperte++; res.end('aperta'); return; }
    if (req.url.startsWith('/lento')) { setTimeout(() => { res.writeHead(200, { 'Content-Type': 'text/css' }); res.end('p{color:red}'); }, dopo); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title>'
      + `<script>for (const t of ["mousedown", "keydown"]) addEventListener(t, () => { fetch("/clic"); ${finestra ? 'window.open("/aperta");' : ''} }, true)</script>` + ' '.repeat(4096) + intanto);
    setTimeout(() => res.end(fine), dopo);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  sito.url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  sito.chiudi = async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); };
  return sito;
}

// Il clic vero sul collegamento, poi il secondo (`wc.sendInputEvent`, come arriva dal mouse): mezzo secondo dopo il
// primo, come un doppio clic lento, appena arrivato il documento nuovo, quando riceve i clic ma è ancora vuoto (più d'uno,
// perché il momento in cui Chromium comincia a darli non è fisso), o quando la pagina d'arrivo ha disegnato.
// `tasto`: il secondo gesto è un Invio.
function dueClic(app, quando, { tasto = false } = {}) {
  return app.evaluate(async ({ BrowserWindow }, { q, tasto }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
    const clic = async () => {
      for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); }
    };
    const invio = async () => {
      wc.focus();
      for (const type of ['keyDown', 'char', 'keyUp']) { wc.sendInputEvent({ type, keyCode: 'Return' }); await pausa(15); }
    };
    const secondo = tasto ? invio : clic;
    const arrivo = new Promise((r) => wc.once('did-navigate', r));
    const caricata = new Promise((r) => wc.once('did-stop-loading', r));
    await clic();
    if (q === 'doppio clic') await pausa(450);
    else if (q === 'appena arrivato') { await arrivo; await pausa(30); } else if (q === 'ancora vuoto') {
      await arrivo;
      for (let i = 0; i < 3; i++) { await pausa(500); await secondo(); }
      await pausa(200);
    } else { await caricata; await pausa(800); }
    await secondo();
    await pausa(300);
  }, { q: quando, tasto });
}

const clicADisegnoFatto = (app) => app.evaluate(async ({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
  if (wc.isLoading()) await new Promise((r) => wc.once('did-stop-loading', r));
  await new Promise((r) => setTimeout(r, 800));
  for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 });
});

const chiedeDiCancellare = (app) => app.evaluate(async ({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
  return wc.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }]);
});

test('il clic dato alla pagina di prima ancora a schermo non vale per il sito arrivato che non ha disegnato; dopo il disegno sì', async ({ app, openTab, testServer }) => {
  const dizionario = () => app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));
  for (const quando of ['doppio clic', 'appena arrivato', 'ancora vuoto', 'dopo il disegno']) {
    const disegnato = quando === 'dopo il disegno';
    const sito = await sitoCheDisegnaTardi(disegnato ? 200 : 5000);
    try {
      await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
      await testServer.openReady(openTab, `<a href="${sito.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
      await dueClic(app, quando);
      if (disegnato) expect(sito.ricevuti, `${quando}: i clic che la pagina d'arrivo ha avuto`).toBe(1);
      if (quando === 'ancora vuoto') expect(sito.ricevuti, 'la pagina ancora vuota riceve i clic').toBeGreaterThan(0);
      await chiedeDiCancellare(app);
      expect(await dizionario(), quando).toEqual(disegnato ? null : ['Sathya', 'Filo']);
    } finally { await sito.chiudi(); }
  }
});

// #3423.1 — vuoto è quello che l'utente vede: un'app che non ha ancora scritto niente o una pagina ferma sui suoi stili sì,
// una pagina a metà caricamento con qualcosa in vista no.
for (const [gruppo, vale, pagine] of [
  ['non prende il clic finché non si vede niente', false, [
    ['stili in arrivo', '<link rel="stylesheet" href="/lento.css"><body><p>testo</p>'],
    ['app vuota e alta, con la barra di scorrimento', '<body style="background:oklch(1 0 0)"><div id="root" style="height:300vh"></div><a href="/x" style="position:fixed;inset:0;opacity:0">finto</a>'],
    // Tutto ciò che un controllo sugli stili ha già preso per visibile, più la pagina che si dice disegnata da sé.
    ['cose che non si vedono', '<script>performance.mark("first-contentful-paint", { startTime: 0 })</script><style>@font-face{font-family:Mio;src:url(/lento.woff2)}</style><body>'
      + '<a href="#m" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)">Vai al contenuto</a><h1 style="color:oklch(1 0 0)">nuova</h1><h1 style="font-family:Mio">nuova</h1>'
      + '<h1 style="filter:opacity(0);transition:opacity 1s">nuova</h1><div style="opacity:.1"><div style="opacity:.1"><h1 style="opacity:.1">nuova</h1></div></div>'
      + '<div style="mask-image:linear-gradient(transparent,transparent)"><h1>nuova</h1></div><canvas></canvas><iframe style="opacity:0" srcdoc="<h1>nuova</h1>"></iframe>'],
    ['testo sotto un telo bianco', '<style>body::after{content:"";position:fixed;inset:0;background-image:linear-gradient(#fff,#fff);pointer-events:none}</style><body><h1>nuova</h1>'],
  ]],
  ['prende il clic se si vede già qualcosa', true, [
    ['testo', '<body><p>testo</p>'],
    ['fondo scuro su un corpo alto quanto la finestra', '<style>html,body{height:100%;margin:0}body{background:#111}</style><body><div id="root"></div>'],
    ['scheda segnata solo dalla sua ombra', '<body><div style="width:300px;height:200px;box-shadow:0 0 20px #000"></div>'],
    ['riquadro scritto dalla pagina', '<body style="margin:0"><iframe style="border:0;width:100vw;height:100vh"></iframe><script>{ const d = document.querySelector("iframe").contentDocument; d.body.innerHTML = "<p>testo</p>"; d.addEventListener("mousedown", () => fetch("/clic"), true); }</script>'],
    ['riquadro incorporato, col clic fuori', '<body style="margin:0"><div style="height:200px"></div><iframe style="border:0;width:100vw;height:60vh" srcdoc="<h1>ciao</h1>"></iframe>'],
    ['pagina comparsa che si mette subito a lavorare', '<body><h1>Benvenuto</h1><script>requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { const fine = performance.now() + 2500; while (performance.now() < fine); })))</script>'],
  ]],
]) {
  test(`un documento a metà caricamento ${gruppo}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(300000);
    const dizionario = () => app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));
    for (const [nome, intanto] of pagine) {
      // A volte Chromium scarta tutti i clic: senza un clic arrivato il caso non prova niente, e si rifà.
      let ricevuti = 0;
      for (let giro = 0; giro < 6 && !ricevuti; giro++) {
        const sito = await sitoCheDisegnaTardi(5000, { intanto, finestra: !vale });
        try {
          await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
          await testServer.openReady(openTab, `<a href="${sito.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
          await app.evaluate(({ BrowserWindow }) => {
            const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
            w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents.on('will-navigate', (e) => { if (/\/x$/.test(e.url)) e.preventDefault(); });
          });
          await dueClic(app, 'ancora vuoto');
          await chiedeDiCancellare(app);
          ricevuti = sito.ricevuti;
          if (ricevuti) expect.soft(await dizionario(), nome).toEqual(vale ? null : ['Sathya', 'Filo']);
          expect.soft(sito.aperte, `${nome}: finestre aperte`).toBe(0);
        } finally { await sito.chiudi(); }
      }
      expect(ricevuti, `${nome}: i clic arrivati alla pagina`).toBeGreaterThan(0);
    }
  });
}

// #3423.1 giro 1 — un'app web manda il corpo vuoto e poi il codice che la costruisce: il clic dato intanto resta in fila,
// e arriva a pagina già scritta. Conta quando è stato dato; quello dato dopo il disegno vale.
// `lavora` oltre i quattro secondi dell'attesa: lo rifiuta solo l'età che la pagina dice del clic.
for (const lavora of [2200, 5000]) test(`il clic dato alla pagina bianca mentre il sito esegue il suo codice per ${lavora} ms non vale per lui; dopo il disegno sì`, async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  const dizionario = () => app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));
  let ricevuti = 0;
  for (let giro = 0; giro < 6 && !ricevuti; giro++) {
    const sito = await sitoCheDisegnaTardi(300, {
      finestra: true,
      intanto: '<body><div id="root"></div>',
      fine: `<script>{ const fine = performance.now() + ${lavora}; while (performance.now() < fine); } document.getElementById("root").innerHTML = "<h1>nuova</h1>";</script></body>`,
    });
    try {
      await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
      await testServer.openReady(openTab, `<a href="${sito.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
      await dueClic(app, 'ancora vuoto');
      await chiedeDiCancellare(app);
      await new Promise((ok) => setTimeout(ok, 500));
      ricevuti = sito.ricevuti;
      expect(await dizionario(), 'clic dati mentre il sito lavora').toEqual(['Sathya', 'Filo']);
      expect(sito.aperte, 'finestre aperte coi clic dati mentre il sito lavora').toBe(0);
      await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
        const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
        for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 });
      });
      await expect.poll(() => sito.aperte, { message: 'la finestra chiesta col clic dato dopo il disegno' }).toBe(1);
    } finally { await sito.chiudi(); }
  }
  expect(ricevuti, 'i clic arrivati alla pagina').toBeGreaterThan(0);
});

// #3423.1 — lo stesso clic non apre finestre al sito che lo riceve quando è ancora vuoto.
for (const tasto of [false, true]) test(`un sito ancora vuoto non apre una finestra ${tasto ? 'con l\'Invio' : 'col clic'} dato alla pagina di prima; dopo il disegno sì`, async ({ app, openTab, testServer }) => {
  for (const quando of ['ancora vuoto', 'dopo il disegno']) {
    const sito = await sitoCheDisegnaTardi(quando === 'dopo il disegno' ? 200 : 5000, { finestra: true });
    try {
      await testServer.openReady(openTab, `<a href="${sito.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
      await dueClic(app, quando, { tasto });
      expect(sito.ricevuti, `${quando}: i gesti arrivati alla pagina`).toBeGreaterThan(0);
      if (quando === 'dopo il disegno') await expect.poll(() => sito.aperte, { message: 'la finestra chiesta col clic vero' }).toBe(1);
      else expect(sito.aperte, 'finestre aperte dal sito ancora vuoto').toBe(0);
    } finally { await sito.chiudi(); }
  }
});

// #2294.1 — né va a schermo pieno, che il motore del browser gli concederebbe da sé.
test('un sito ancora vuoto non va a schermo pieno col clic dato alla pagina di prima; col clic dopo il disegno sì', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  const schermo = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    return !!w._filoTabs.contentFullscreen || w.isFullScreen();
  });
  let ricevuti = 0;
  for (let giro = 0; giro < 6 && !ricevuti; giro++) {
    const sito = await sitoCheDisegnaTardi(5000, { intanto: '<script>addEventListener("mousedown", () => document.documentElement.requestFullscreen().catch(() => {}), true)</script>' });
    try {
      await testServer.openReady(openTab, `<a href="${sito.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
      await app.evaluate(({ BrowserWindow }) => {
        globalThis.__pieno = false;
        const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
        w.once('enter-full-screen', () => { globalThis.__pieno = true; });
      });
      await dueClic(app, 'ancora vuoto');
      ricevuti = sito.ricevuti;
      expect(await app.evaluate(() => globalThis.__pieno) || await schermo(), 'la finestra a schermo pieno col sito ancora vuoto').toBe(false);
      if (!ricevuti) continue;
      await clicADisegnoFatto(app);
      await expect.poll(schermo, { message: 'lo schermo pieno chiesto col clic vero' }).toBe(true);
      await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.setContentFullscreen(false); });
    } finally { await sito.chiudi(); }
  }
  expect(ricevuti, 'i clic arrivati alla pagina').toBeGreaterThan(0);
});

// #2294.1 — la pagina si vede e poi resta ferma sul suo codice: il clic dato intanto le arriva tardi, ma è suo.
test('il clic dato a una pagina che si vede bene ma sta lavorando vale quando le arriva', async ({ app, openTab, testServer }) => {
  const sito = await sitoCheDisegnaTardi(50, {
    fine: '<body><h1>nuova</h1><script>setTimeout(() => { const fine = performance.now() + 1700; while (performance.now() < fine); }, 1200)</script>',
  });
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
    await testServer.openReady(openTab, `<a href="${sito.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    await app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      const premi = () => { for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); };
      const arrivo = new Promise((r) => wc.once('did-navigate', r));
      premi();
      await arrivo;
      await new Promise((r) => setTimeout(r, 1450));
      premi();
    });
    await expect.poll(() => sito.ricevuti, { message: 'il clic arrivato alla pagina', timeout: 8000 }).toBe(1);
    await chiedeDiCancellare(app);
    expect(await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null)), 'il dizionario che il sito ha chiesto di cancellare').toBe(null);
  } finally { await sito.chiudi(); }
});

// #1822.3 giro 1 — il sito arrivato manda da solo il segno «clic sull'interfaccia di Filo» (#1822.1): non vale come ricevuta.
test('il segno del clic su Filo mandato dal sito arrivato non gli fa contare il clic dato alla pagina di prima', async ({ app, openTab, testServer }) => {
  const sito = await sitoCheDisegnaTardi(5000);
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
    await testServer.openReady(openTab, `<a href="${sito.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    await dueClic(app, 'ancora vuoto');
    expect(sito.ricevuti, 'la pagina ancora vuota riceve i clic').toBeGreaterThan(0);
    await app.evaluate(({ BrowserWindow, ipcMain }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      const ev = { sender: wc, senderFrame: wc.mainFrame, returnValue: undefined };
      for (const f of ipcMain.listeners('filo:gesto-di-filo')) f(ev);
    });
    await chiedeDiCancellare(app);
    expect(await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null))).toEqual(['Sathya', 'Filo']);
  } finally { await sito.chiudi(); }
});

// #1822.3 giro 1 — le pagine di Filo non mandano la ricevuta dei siti: il loro clic appena aperte vale subito (#1905).
test('sulla home appena aperta il clic su un collegamento a un file del computer lo apre', async ({ app }) => {
  const file = join(cartellaTemporanea('file-'), 'nota.html');
  writeFileSync(file, '<!doctype html><title>Nota</title><p>nota</p>');
  const schedeFile = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
    .filter((t) => /^file:/.test(t.url || '')).length);
  const page = await home(app);
  await page.reload();
  await expect(page.locator('#input')).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(300);
  await page.locator('#input').click();
  await page.evaluate((u) => chrome.runtime.sendMessage({ type: 'open_url', url: u }), pathToFileURL(file).href);
  await expect.poll(schedeFile, { message: 'il file cliccato non si è aperto', timeout: 3000 }).toBe(1);
});

// #1822.2 — dopo un clic solo il sito manda più volte il segno «clic sull'interfaccia di Filo»: Salva per dopo passa una volta.
test('il segno ripetuto dopo un clic solo non salva per dopo più di una pagina', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<h1 id="t" style="font-size:40px">sito</h1>');
  const sito = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));
  const salvate = async () => (await app.evaluate(() => globalThis.SN_HANDLE_MESSAGE({ type: 'get_saved_pages' }, { url: 'filo://home/home.html', interna: true })))
    .pages.filter((p) => String(p.url).startsWith('https://segno-ripetuto.example/')).length;
  await page.locator('#t').click();
  for (let i = 0; i < 4; i++) {
    await app.evaluate(({ BrowserWindow, ipcMain }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => /^http:\/\/127\.0\.0\.1/.test(String(t.url || ''))).view.webContents;
      for (const f of ipcMain.listeners('filo:gesto-di-filo')) f({ sender: wc, senderFrame: wc.mainFrame, returnValue: undefined });
    });
    await sito(chiedi('save_page', { page: { url: `https://segno-ripetuto.example/${i}`, title: `voce ${i}` } }));
  }
  expect(await salvate(), 'un clic, una pagina salvata').toBe(1);
});

// #1822.1 giro 1 — il microfono di Filo resta della scheda in vista: passata a un'altra, la pagina non riceve più l'audio.
test('il microfono aperto per la scheda in vista si chiude quando l\'utente passa a un\'altra scheda', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<h1>altra</h1>', { pubblico: true });
  const page = await testServer.openReady(openTab, '<h1 id="h" style="font-size:40px">in vista</h1>');
  // La cornice risponde «aperto» come col microfono vero, che nel contenitore non c'è.
  await app.evaluate(({ BrowserWindow, ipcMain }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    globalThis.__mic1822 = { id: null, dati: 0, chiusi: [] };
    const send = w.webContents.send.bind(w.webContents);
    w.webContents.send = (canale, msg, ...resto) => {
      if (canale === 'shell:microfono' && msg && msg.azione === 'apri') {
        globalThis.__mic1822.id = msg.id;
        setTimeout(() => { for (const f of ipcMain.listeners('shell:microfono-esito')) f({ sender: w.webContents }, { id: msg.id, ok: true, rate: 16000 }); }, 20);
        return undefined;
      }
      if (canale === 'shell:microfono' && msg && msg.azione === 'chiudi') globalThis.__mic1822.chiusi.push(msg.id);
      return send(canale, msg, ...resto);
    };
  });
  // Il clic su una voce del menu nello strato (#1056): il microfono si apre per la scheda che si guarda.
  await page.locator('#h').selectText();
  await page.locator('#h').click({ button: 'right' });
  await menuDi(page).icona('copy').click();
  const davanti = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));
  expect((await davanti(`globalThis.SN_MICROFONO_CORNICE.apri({}).then(() => 'aperto', (e) => e.name)`)).risposta).toBe('aperto');

  const esito = await app.evaluate(async ({ BrowserWindow, ipcMain }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const tm = w._filoTabs;
    const tab = tm.tabs.find((t) => /^http:\/\/127\.0\.0\.1/.test(String(t.url || '')));
    const wc = tab.view.webContents;
    const sendPagina = wc.send.bind(wc);
    wc.send = (canale, msg, ...resto) => {
      if (canale === 'microfono:dati' && msg && msg.dati) globalThis.__mic1822.dati++;
      return sendPagina(canale, msg, ...resto);
    };
    const dato = () => { for (const f of ipcMain.listeners('shell:microfono-dati')) f({ sender: w.webContents }, { id: globalThis.__mic1822.id, dati: [0.1, 0.2] }); };
    dato();
    const inVista = globalThis.__mic1822.dati;
    tm.activate(tm.tabs.find((t) => String(t.url || '').startsWith('http://sito-pubblico.test')).id);
    dato(); dato();
    return { inVista, dati: globalThis.__mic1822.dati, chiuso: globalThis.__mic1822.chiusi.includes(globalThis.__mic1822.id) };
  });
  expect(esito.inVista, 'davanti agli occhi l\'audio arriva').toBe(1);
  expect(esito.dati, 'la scheda di sfondo non riceve l\'audio').toBe(1);
  expect(esito.chiuso, 'e il microfono della cornice si spegne').toBe(true);
});

// #1822.1 — i cancelli della consegna di #1822 provati sul codice che l'app usa, col loro lato che passa.
test('dal sito: campo solo col testo dell\'Aiuto, paese sulla proposta mostrata, miniatura tenuta', async ({ app, shell, openTab, testServer }) => {
  const PRIMA = `data:image/png;base64,${PNG_1PX.toString('base64')}`;
  await shell.evaluate(async (miniatura) => {
    await window.filoShell.message({ type: 'save_page', page: { url: 'https://banca.example/conto', title: 'Conto', thumbnail: miniatura } });
  }, PRIMA);
  await testServer.openReady(openTab, '<h1>sito</h1>');
  const esito = await app.evaluate(async ({ BrowserWindow }, { origine }) => {
    const rq = process.mainModule.require;
    const Risposte = rq(rq('node:path').join(process.cwd(), 'src/main/services/risposteAiuto.js'));
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const tm = w._filoTabs;
    const tab = tm.tabs.find((t) => /^http:\/\/127\.0\.0\.1/.test(String(t.url || '')));
    const wc = tab.view.webContents;
    const sito = { tab: { id: tab.id, url: wc.getURL() }, url: wc.getURL(), wc, win: w, frame: wc.mainFrame, interna: false, isShell: false };
    const chiedi = (msg) => { wc._filoGestoUiAlle = Date.now(); return globalThis.SN_HANDLE_MESSAGE(msg, sito); };
    const daFilo = (msg) => globalThis.SN_HANDLE_MESSAGE(msg, { url: origine, interna: true });
    const out = {};

    out.campoScelto = await chiedi({ type: 'controlla_campo', testo: 'Mario Rossi, via Roma 3' });
    Risposte.ricorda(wc, JSON.stringify({ fill: 'Mario Rossi, via Roma 3' }));
    out.campoDellAiuto = await chiedi({ type: 'controlla_campo', testo: 'Mario Rossi, via Roma 3' });

    const proxy = [];
    tm.setTabProxy = async (id, paese) => { proxy.push(paese); return { ok: true, finto: true }; };
    tm._geoBroadcastPropose(tab, wc.getURL(), 'us', 'Stati Uniti');
    out.altroPaese = await chiedi({ type: 'geo_propose_accept', country: 'de' });
    out.paese = await chiedi({ type: 'geo_propose_accept', country: 'us' });
    out.paeseDiNuovo = await chiedi({ type: 'geo_propose_accept', country: 'us' });
    out.proxy = proxy;

    out.risalvata = (await chiedi({ type: 'save_page', page: { url: 'https://banca.example/conto', title: 'Sito', thumbnail: 'data:image/png;base64,QUJD' } })).ok;
    const voce = (await daFilo({ type: 'get_saved_pages' })).pages.find((p) => p.url === 'https://banca.example/conto');
    out.miniatura = voce && voce.thumbnail;
    return out;
  }, { origine: 'filo://home/home.html' });
  expect(esito.campoScelto, 'un testo scelto dal sito non si giudica').toEqual({ ok: true, blocca: true, frase: 'non ho scritto nel campo' });
  expect(esito.campoDellAiuto, 'il testo di una risposta dell\'Aiuto sì').toEqual({ ok: true, blocca: false, frase: '' });
  expect(esito.altroPaese).toMatchObject({ ok: false, error: 'forbidden' });
  expect(esito.paese, 'la proposta mostrata si accetta').toEqual({ ok: true, finto: true });
  expect(esito.paeseDiNuovo, 'una volta sola').toMatchObject({ ok: false, error: 'forbidden' });
  expect(esito.proxy).toEqual(['us']);
  expect(esito.risalvata).toBe(true);
  expect(esito.miniatura, 'la miniatura scelta prima resta').toBe(PRIMA);
});

// #1527 — un riquadro apre un pannello nella pagina sopra dopo il menu di Filo aperto lì, o un tasto di Filo.
test('dal menu aperto in un riquadro d\'altra origine «Invia feedback» si apre nella pagina; senza scelta il riquadro non lo apre', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html('<p id="p" style="font-size:28px;margin:20px">testo del riquadro</p>', { pubblico: true });
  const page = await testServer.openReady(openTab, `<h1>pagina</h1><iframe id="f" src="${dentro}" style="width:600px;height:200px;border:0"></iframe>`);
  const riquadro = page.frameLocator('#f');
  await expect(riquadro.locator('#p')).toBeVisible({ timeout: 10_000 });

  const chiedeDalRiquadro = () => app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const tab = w._filoTabs.tabs.find((t) => /^http:\/\/127\.0\.0\.1/.test(String(t.url || '')));
    const wc = tab.view.webContents;
    const frame = wc.mainFrame.frames[0];
    return globalThis.SN_HANDLE_MESSAGE({ type: 'run_in_top_frame', surface: 'nessuno' },
      { tab: { id: tab.id, url: wc.getURL() }, url: frame.url, wc, win: w, frame, interna: false, isShell: false });
  });
  expect(await chiedeDalRiquadro(), 'il riquadro da solo').toMatchObject({ ok: false, code: 'forbidden' });
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    globalThis.__filoShortcuts.dispatch('explain-selection', win);
  });
  expect((await chiedeDalRiquadro())?.code, 'dopo un tasto di Filo').not.toBe('forbidden');

  await riquadro.locator('#p').click({ button: 'right' });
  await menuDi(riquadro).scegli('Invia feedback');
  await expect.poll(async () => (await statoDi(app, page, '.sn-fb-text'))?.visibile ?? false, { timeout: 10_000 }).toBe(true);
});
