// #589.1, #1527 — cosa ottiene un sito che parla col main dal mondo del preload (isolamento dei contesti rotto): solo le
// domande e i canali del codice di Filo dentro le pagine (impostazioniPerOrigine.js), ognuna col suo cancello.
// Senza il lavoro è ROSSO: memoria, pagine salvate, stato, foto, altre schede, appunti, immagini della rete di casa.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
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
    for (const tipo of ['filo_get_memory', 'get_saved_pages', 'filo_get_state', 'get_archived_tabs', 'get_credits', 'auth_signout', 'open_incognito', '_storage:clear']) {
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

// #1527 — «Incolla» di Filo: gli appunti di sistema (anche una password copiata) solo col menu appena aperto lì.
test('un sito non legge gli appunti di sistema da solo; col menu di Filo aperto una volta sola', async ({ app, openTab, testServer }) => {
  await app.evaluate(({ clipboard }) => clipboard.writeText('password-copiata-5891'));
  const pagina = await testServer.openReady(openTab, '<input id="c">');
  const sito = dalPreload(app, (u) => u.startsWith('http://127.0.0.1'));
  const senza = await sito(chiedi('appunti_di_filo'));
  expect(senza.risposta).toMatchObject({ ok: false, code: 'forbidden' });
  expect(JSON.stringify(senza.risposta)).not.toContain('password-copiata');

  await pagina.locator('#c').click({ button: 'right' });
  await pagina.keyboard.press('Escape');
  const col = await sito(chiedi('appunti_di_filo'));
  expect(col.risposta?.testo).toBe('password-copiata-5891');
  const ancora = await sito(chiedi('appunti_di_filo'));
  expect(ancora.risposta, 'un menu, una lettura').toMatchObject({ ok: false, code: 'forbidden' });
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
    expect(cookieVisti.length, 'la richiesta deve partire, senza cookie').toBeGreaterThan(0);
    expect(cookieVisti.filter((c) => c.includes('segreto-5891')), 'il cookie dell\'utente su un altro sito').toEqual([]);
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
