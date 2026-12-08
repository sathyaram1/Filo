// #814 — tre segnali che non dipendono da chi è il sito arrivano dalla scheda vera al rilevatore e cambiano l'avviso:
// un programma partito senza un clic, un file col nome di un documento, un modulo https che manda i dati in chiaro.
// L'origine del link arriva al giudizio AI. Pagine servite intercettando http e https, come in safebrowse.spec.mjs;
// senza il passaggio dei segnali nessun avviso compare e il giudizio legge «sconosciuta».

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { chiudiLaRete } from './helpers/reteChiusa.mjs';

const EXE = 'MZ finto eseguibile di prova\n' + 'z'.repeat(2048);

// Ogni indirizzo in `pagine` è HTML, o { corpo, intestazioni }; un .exe che non c'è scende come allegato, col suo nome.
// Il giudice AI annota cosa riceve; l'età del dominio la dà `eta`, dopo `ritardo` ms. `partizione`: anche la sessione
// di una finestra in incognito.
async function servi(app, pagine, { eta = {}, ritardo = 0, partizione = null } = {}) {
  await chiudiLaRete(app);
  await app.evaluate(async ({ session }, { pg, eta, exe, ritardo, partizione }) => {
    globalThis.__sbMeta = [];
    globalThis.__sbEta = [];
    globalThis.__sbInvii = [];
    const nostri = new Set(Object.keys(pg).map((k) => k.split('/')[0]));
    const risposta = (req) => {
      const u = new URL(req.url);
      if (req.method === 'POST') globalThis.__sbInvii.push(req.url);
      (globalThis.__sbTutte = globalThis.__sbTutte || []).push(req.method + ' ' + req.url);
      const html = pg[u.hostname + u.pathname];
      if (typeof html === 'string') return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (html) return new Response(html.corpo, { headers: { 'content-type': 'text/html; charset=utf-8', ...html.intestazioni } });
      if (/\.exe$/i.test(u.pathname)) {
        const nome = decodeURIComponent(u.pathname.split('/').pop());
        return new Response(exe, { headers: { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${nome}"` } });
      }
      if (nostri.has(u.hostname)) return new Response('', { status: 404 });
      return globalThis.__reteChiusa.resto(req);
    };
    for (const ses of [session.defaultSession, ...(partizione ? [session.fromPartition(partizione)] : [])]) {
      for (const s of ['http', 'https']) {
        try { ses.protocol.unhandle(s); } catch (_) {}
        ses.protocol.handle(s, risposta);
      }
    }
    globalThis.SN_SAFEBROWSE.setProviders({
      gsb: null, ct: null, sandbox: null,
      rdap: async (reg) => {
        globalThis.__sbEta.push(reg);
        if (ritardo) await new Promise((r) => setTimeout(r, ritardo));
        return reg in eta ? eta[reg] : null;
      },
      llm: async (meta) => { globalThis.__sbMeta.push(meta); return { suspicious: false, reason: null }; },
    });
  }, { pg: pagine, eta, exe: EXE, ritardo, partizione });
}

// L'avviso della scheda che mostra `host`: aspetta che compaia (fino a `ms`), o che arrivi `livello`.
async function avvisoDi(app, host, { ms = 9000, livello = null } = {}) {
  const fine = Date.now() + ms;
  let a = null;
  for (;;) {
    a = await app.evaluate(({ BrowserWindow }, h) => {
      for (const w of BrowserWindow.getAllWindows()) {
        for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
          let qui = '';
          try { qui = new URL(t.view.webContents.getURL()).hostname; } catch (_) {}
          if (qui !== h) continue;
          const m = t.sbAvviso && t.sbAvviso.message;
          return { level: t.sbLevel || 'safe', title: m ? m.title : '', body: m ? m.body : '' };
        }
      }
      return { level: 'nessuna scheda', title: '', body: '' };
    }, host);
    const arrivato = livello ? a.level === livello : (a.level === 'sospetto' || a.level === 'pericoloso');
    if (arrivato || Date.now() >= fine) return a;
    await new Promise((r) => setTimeout(r, 200));
  }
}

async function vistaAvviso(app, ms = 8000) {
  const fine = Date.now() + ms;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/avviso-sito.html'); } catch (_) { return false; } });
    if (p) return p;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('la vista dell\'avviso non è nata');
}

const scaricamenti = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const statoDi = async (shell, nome) => ((await scaricamenti(shell)).find((it) => it.filename === nome) || {}).state ?? null;

const PULSANTE = 'style="display:inline-block;padding:24px;font-size:20px"';

test('una pagina che al caricamento fa partire un programma, senza clic: sospetto col messaggio, e la domanda sugli scaricamenti resta', async ({ app, shell, openTab }) => {
  await servi(app, {
    'scarica-subito.it/': '<title>Download</title><p>Il programma sta arrivando</p>'
      + '<script>addEventListener("load", () => { location.href = "/setup.exe"; });</script>',
  });
  await openTab('https://scarica-subito.it/');
  const a = await avvisoDi(app, 'scarica-subito.it');
  expect(a.level).toBe('sospetto');
  expect(a.body).toContain('ha avviato da sola lo scaricamento di un programma «setup.exe»');
  const avviso = await vistaAvviso(app);
  await expect(avviso.getByText('Scaricamento partito da solo')).toBeVisible({ timeout: 6000 });
  await expect(avviso.locator('#corpo')).toContainText('ha avviato da sola lo scaricamento');
  await expect(avviso.locator('#corpo .altrui')).toHaveText('setup.exe');
  await avviso.screenshot({ path: 'tests/.shots/814-scaricamento-partito-da-solo.png' }).catch(() => {});
  // La domanda di #588 non cambia: il programma aspetta la risposta fuori dalla cartella Download.
  await expect.poll(() => statoDi(shell, 'setup.exe'), { timeout: 10000 }).toBe('pending');
});

// Le altre strade con cui una pagina fa partire un programma da sola: una scheda nuova che diventa subito il file, un
// riquadro nascosto. Il sito da avvisare è sempre la pagina. La scheda senza clic nasce solo col blocco delle finestre spento.
test('un programma partito da solo da una scheda aperta dalla pagina o da un riquadro nascosto: sospetto sulla pagina', async ({ app, openTab }) => {
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.security.blockPopups = false; });
  await servi(app, {
    'apre-schede.it/': '<p>Offerta</p><script>addEventListener("load", () => { window.open("/regalo.exe"); });</script>',
    'riquadro-nascosto.it/': '<p>Notizie</p><iframe src="/lettore.exe" style="display:none"></iframe>',
  });
  await openTab('https://apre-schede.it/');
  const scheda = await avvisoDi(app, 'apre-schede.it');
  expect(scheda.level).toBe('sospetto');
  expect(scheda.body).toContain('ha avviato da sola lo scaricamento di un programma «regalo.exe»');

  await openTab('https://riquadro-nascosto.it/');
  const riquadro = await avvisoDi(app, 'riquadro-nascosto.it');
  expect(riquadro.level).toBe('sospetto');
  expect(riquadro.body).toContain('ha avviato da sola lo scaricamento di un programma «lettore.exe»');
});

test('un programma partito da solo su un dominio registrato da pochi giorni: pericoloso', async ({ app, openTab }) => {
  await servi(app, {
    'scarica-giovane.it/': '<p>Download</p><script>setTimeout(() => { location.href = "/aggiorna.exe"; }, 300);</script>',
  }, { eta: { 'scarica-giovane.it': 3 } });
  await openTab('https://scarica-giovane.it/');
  const a = await avvisoDi(app, 'scarica-giovane.it', { livello: 'pericoloso' });
  expect(a.level).toBe('pericoloso');
  expect(a.body).toContain('ha avviato da sola lo scaricamento di un programma «aggiorna.exe»');
  expect(a.body).toContain('registrato 3 giorni fa');
});

test('un clic su «Scarica» che porta alla pagina di ringraziamento, o un clic diretto sul file: nessun avviso', async ({ app, shell, openTab }) => {
  await servi(app, {
    'programmi-buoni.it/': `<a id="scarica" href="/grazie" ${PULSANTE}>Scarica</a>`,
    'programmi-buoni.it/grazie': '<p>Grazie! Il download partirà a breve.</p>'
      + '<script>setTimeout(() => { location.href = "/setup.exe"; }, 1000);</script>',
    'programmi-diretti.it/': `<a id="diretto" href="/installa.exe" ${PULSANTE}>Scarica il programma</a>`,
  });
  const ringrazia = await openTab('https://programmi-buoni.it/');
  await ringrazia.click('#scarica');
  await expect.poll(() => statoDi(shell, 'setup.exe'), { timeout: 10000 }).toBe('pending');
  await ringrazia.waitForTimeout(1500);
  expect((await avvisoDi(app, 'programmi-buoni.it', { ms: 0 })).level).toBe('safe');

  const diretta = await openTab('https://programmi-diretti.it/');
  await diretta.click('#diretto');
  await expect.poll(() => statoDi(shell, 'installa.exe'), { timeout: 10000 }).toBe('pending');
  await diretta.waitForTimeout(1500);
  expect((await avvisoDi(app, 'programmi-diretti.it', { ms: 0 })).level).toBe('safe');
});

test('doppia estensione: aprire /fattura.pdf.exe, o scaricare fattura.pdf.exe con un clic, mostra l\'avviso', async ({ app, shell, openTab }) => {
  await servi(app, {
    'documenti-fattura.it/fattura.pdf.exe': '<title>Fattura</title><p>Visualizza la fattura</p>',
    'archivio-fatture.it/': `<a id="fattura" href="/fattura.pdf.exe" ${PULSANTE}>Fattura di marzo</a>`,
  });
  await openTab('https://documenti-fattura.it/fattura.pdf.exe');
  const aperta = await avvisoDi(app, 'documenti-fattura.it');
  expect(aperta.level).toBe('sospetto');
  expect(aperta.body).toContain('«fattura.pdf.exe»: sembra un documento, ma è un programma');

  // Il link a un file travestito si ferma al clic (#965): prima l'avviso, poi, con «Continua», la domanda sui programmi.
  const archivio = await openTab('https://archivio-fatture.it/');
  await archivio.click('#fattura', { noWaitAfter: true });
  const avviso = await vistaAvviso(app);
  await expect(avviso.locator('#corpo')).toContainText(': sembra un documento, ma è un programma', { timeout: 6000 });
  // Il nome lo sceglie chi serve il file: sta nel suo riquadro, non fra le parole di Filo (#592.25).
  const nome = avviso.locator('#corpo .altrui');
  await expect(nome).toHaveText('fattura.pdf.exe');
  expect(await nome.evaluate((el) => getComputedStyle(el).borderLeftWidth)).toBe('3px');
  await avviso.screenshot({ path: 'tests/.shots/safebrowse-nome-nel-riquadro.png' });
  // Il clic c'è stato: il file non è partito da solo.
  await expect(avviso.getByText(/da sola/)).toHaveCount(0);
  const continua = avviso.getByRole('button', { name: 'Continua' });
  await expect(continua).toBeEnabled({ timeout: 5000 });
  await continua.click();
  await expect.poll(() => statoDi(shell, 'fattura.pdf.exe'), { timeout: 10000 }).toBe('pending');
});

const MODULO = (azione, extra = '') => `<title>Accedi</title><form action="${azione}" method="post">`
  + '<input name="utente" placeholder="Utente"><input type="password" name="pw" placeholder="Password">'
  + `${extra}<button>Entra</button></form>`;

test('un modulo password su https che invia a http: sospetto coi dati in chiaro, anche su un sito in whitelist', async ({ app, openTab }) => {
  await servi(app, {
    'banca-esempio.it/accesso': MODULO('http://banca-esempio.it/entra'),
    'www.amazon.it/accesso': MODULO('http://www.amazon.it/entra'),
    'negozio-esempio.it/paga': '<form action="/paga"><input autocomplete="cc-number" placeholder="Numero della carta">'
      + '<button formaction="http://negozio-esempio.it/paga">Paga</button></form>',
    'banca-sicura.it/accesso': MODULO('https://banca-sicura.it/entra'),
  });
  for (const [url, host] of [
    ['https://banca-esempio.it/accesso', 'banca-esempio.it'],
    ['https://www.amazon.it/accesso', 'www.amazon.it'],
    ['https://negozio-esempio.it/paga', 'negozio-esempio.it'],
  ]) {
    const page = await openTab(url);
    const a = await avvisoDi(app, host);
    expect(a.level, host).toBe('sospetto');
    expect(a.title, host).toBe('Dati in chiaro');
    expect(a.body, host).toContain('I dati che scrivi qui viaggiano in chiaro');
    if (host === 'banca-esempio.it') {
      const avviso = await vistaAvviso(app);
      await expect(avviso.getByText('Dati in chiaro')).toBeVisible({ timeout: 6000 });
      await avviso.screenshot({ path: 'tests/.shots/814-dati-in-chiaro.png' }).catch(() => {});
    }
    await page.close().catch(() => {});
  }
  // Lo stesso modulo che invia in https non dice niente.
  await openTab('https://banca-sicura.it/accesso');
  expect((await avvisoDi(app, 'banca-sicura.it', { ms: 2500 })).level).toBe('safe');
});

test('l\'origine del link arriva al giudizio AI: link cliccato su un altro sito (anche in una scheda nuova), pagina aperta da Filo, indirizzo scritto', async ({ app, openTab }) => {
  await servi(app, {
    'partenza-notizie.it/': `<a id="nuova" href="http://scheda-nuova-esempio.it/accesso" target="_blank" ${PULSANTE}>Offerte</a>`
      + `<a id="vai" href="http://area-clienti-esempio.it/accesso" ${PULSANTE}>Area clienti</a>`,
    'scheda-nuova-esempio.it/accesso': MODULO('/entra'),
    'area-clienti-esempio.it/accesso': MODULO('/entra'),
    'aperto-da-filo.it/accesso': MODULO('/entra'),
    'scritto-a-mano.it/accesso': MODULO('/entra'),
  });
  const metaDi = (host) => app.evaluate((_e, h) => (globalThis.__sbMeta || []).find((m) => m.host === h) || null, host);

  const partenza = await openTab('https://partenza-notizie.it/');
  // Un link che apre una scheda nuova vale come quello che resta nella scheda.
  await partenza.click('#nuova');
  await expect.poll(() => metaDi('scheda-nuova-esempio.it'), { timeout: 10000 }).not.toBeNull();
  expect((await metaDi('scheda-nuova-esempio.it')).linkOrigin).toBe('link cliccato su un altro sito (partenza-notizie.it)');
  await partenza.click('#vai');
  await expect.poll(() => metaDi('area-clienti-esempio.it'), { timeout: 10000 }).not.toBeNull();
  expect((await metaDi('area-clienti-esempio.it')).linkOrigin).toBe('link cliccato su un altro sito (partenza-notizie.it)');

  await openTab('http://aperto-da-filo.it/accesso');
  await expect.poll(() => metaDi('aperto-da-filo.it'), { timeout: 10000 }).not.toBeNull();
  expect((await metaDi('aperto-da-filo.it')).linkOrigin).toBe('pagina aperta da Filo');

  // La barra della home manda quello che l'utente ha scritto insieme all'indirizzo.
  const home = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } });
  await home.evaluate(() => new Promise((ok) => chrome.runtime.sendMessage(
    { type: 'open_url', url: 'http://scritto-a-mano.it/accesso', parole: ['scritto-a-mano.it/accesso'] }, ok)));
  await expect.poll(() => metaDi('scritto-a-mano.it'), { timeout: 10000 }).not.toBeNull();
  expect((await metaDi('scritto-a-mano.it')).linkOrigin).toBe('indirizzo scritto a mano');
});

// Le schede che Filo apre per conto d'altri portano il clic che le ha chieste e il sito da cui arrivano: chi non lo dice
// non diventa «aperta da Filo», la provenienza più rassicurante per il giudice.
test('un clic su un collegamento in una pagina di Filo verso una pagina di ringraziamento: nessun avviso', async ({ app, shell }) => {
  await servi(app, {
    'programmi-filo.it/grazie': '<p>Grazie, il download partirà a breve</p>'
      + '<script>setTimeout(() => { location.href = "/setup.exe"; }, 1000);</script>',
  });
  let home = null;
  for (let i = 0; i < 100 && !home; i++) {
    home = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } });
    if (!home && i === 0) await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab/'));
    if (!home) await new Promise((r) => setTimeout(r, 100));
  }
  await home.waitForLoadState('domcontentloaded');
  await home.evaluate((stile) => {
    const a = document.createElement('a');
    a.id = 'link-prova'; a.href = 'https://programmi-filo.it/grazie'; a.target = '_blank'; a.textContent = 'Scarica';
    a.setAttribute('style', `${stile};position:fixed;top:120px;left:120px;z-index:99999;background:#fff`);
    document.body.appendChild(a);
  }, 'display:inline-block;padding:24px;font-size:20px');
  await home.click('#link-prova');
  await expect.poll(() => statoDi(shell, 'setup.exe'), { timeout: 10000 }).toBe('pending');
  const a = await avvisoDi(app, 'programmi-filo.it', { ms: 2500 });
  expect(a.level, a.body).toBe('safe');
});

test('un popup fermato e aperto con «Apri» arriva al giudizio AI dal sito che l\'ha chiesto, non da Filo', async ({ app, shell, openTab }) => {
  await servi(app, {
    // Senza un clic la finestra la ferma il blocco: è lei che arriva all'avviso con «Apri».
    'apre-popup.it/': `<p>Accedi</p><script>addEventListener('load', () => window.open('http://popup-accesso-esempio.it/accesso','p','width=400,height=400'));</script>`,
    'popup-accesso-esempio.it/accesso': MODULO('/entra'),
  });
  const p = await openTab('https://apre-popup.it/');
  await p.waitForLoadState('load');
  await p.waitForTimeout(500);
  const tabId = await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
        try { if (new URL(t.view.webContents.getURL()).hostname === 'apre-popup.it') return t.id; } catch (_) {}
      }
    }
    return null;
  });
  const metaDi = (host) => app.evaluate((_e, h) => (globalThis.__sbMeta || []).find((m) => m.host === h) || null, host);
  expect(await metaDi('popup-accesso-esempio.it')).toBeNull();
  await shell.evaluate(({ id }) => window.filoShell.tabs.openBlockedPopup('http://popup-accesso-esempio.it/accesso', false, id), { id: tabId });
  await expect.poll(() => metaDi('popup-accesso-esempio.it'), { timeout: 10000 }).not.toBeNull();
  expect((await metaDi('popup-accesso-esempio.it')).linkOrigin).toBe('reindirizzamento automatico da un altro sito (apre-popup.it)');
});

// Quello che fa l'assistente della pagina quando l'utente gli chiede di aprire un indirizzo: l'azione parte dalla pagina.
async function assistenteApre(app, daHost, url, parole) {
  return app.evaluate(async ({ BrowserWindow }, { daHost, url, parole }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
        const wc = t.view.webContents;
        let h = '';
        try { h = new URL(wc.getURL()).hostname; } catch (_) {}
        if (h !== daHost) continue;
        const codice = `new Promise((ok) => chrome.runtime.sendMessage({ type: 'filo_run_action', action: { type: 'NAVIGA', url: ${JSON.stringify(url)} }, parole: [${JSON.stringify(parole)}] }, (x) => ok(x || null)))`;
        return wc.executeJavaScriptInIsolatedWorld(999, [{ code: codice }]);
      }
    }
    return null;
  }, { daHost, url, parole });
}

// Chiedere a parole a Filo, nella home o all'assistente della pagina, vale un clic; e l'indirizzo che l'assistente apre
// arriva dal sito della pagina, non da Filo.
test('una pagina aperta da Filo su richiesta: la pagina di ringraziamento non dà avvisi, e il link dell\'assistente arriva dal suo sito', async ({ app, openTab }) => {
  await servi(app, {
    'pagina-con-link.it/': `<a href="http://dest-assistente.it/accesso" ${PULSANTE}>Offerta</a>`,
    'dest-assistente.it/accesso': MODULO('/entra'),
    'programmi-assistente.it/': `<a href="/grazie" ${PULSANTE}>Scarica</a>`,
    'programmi-assistente.it/grazie': '<p>Grazie</p><script>setTimeout(() => { location.href = "/setup.exe"; }, 1000);</script>',
    'programmi-chat.it/grazie': '<p>Grazie</p><script>setTimeout(() => { location.href = "/installa.exe"; }, 1000);</script>',
  });
  const metaDi = (host) => app.evaluate((_e, h) => (globalThis.__sbMeta || []).find((m) => m.host === h) || null, host);
  const livelliGrazie = () => app.evaluate(({ BrowserWindow }) => {
    const out = [];
    for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
      if (/\/grazie/.test(t.view.webContents.getURL())) out.push([t.view.webContents.getURL(), t.sbLevel || 'safe']);
    }
    return out;
  });

  await openTab('https://pagina-con-link.it/');
  expect((await assistenteApre(app, 'pagina-con-link.it', 'http://dest-assistente.it/accesso', 'apri il link offerta')).opened).toBe(true);
  await expect.poll(() => metaDi('dest-assistente.it'), { timeout: 10000 }).not.toBeNull();
  expect((await metaDi('dest-assistente.it')).linkOrigin).toBe('link cliccato su un altro sito (pagina-con-link.it)');

  await openTab('https://programmi-assistente.it/');
  expect((await assistenteApre(app, 'programmi-assistente.it', 'https://programmi-assistente.it/grazie', 'scarica il programma')).opened).toBe(true);

  const home = await openTab('filo://newtab/');
  const r = await home.evaluate(() => new Promise((ok) => chrome.runtime.sendMessage(
    { type: 'filo_run_action', action: { type: 'NAVIGA', url: 'https://programmi-chat.it/grazie' }, parole: ['scaricami il programma'] }, ok)));
  expect(r && r.opened).toBe(true);

  await expect.poll(async () => (await livelliGrazie()).length, { timeout: 8000 }).toBe(2);
  await new Promise((ok) => setTimeout(ok, 3000));
  for (const [url, livello] of await livelliGrazie()) expect(livello, url).toBe('safe');
});

const idDi = (app, host) => app.evaluate(({ BrowserWindow }, h) => {
  for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
    try { if (new URL(t.view.webContents.getURL()).hostname === h) return t.id; } catch (_) {}
  }
  return null;
}, host);

// #814.12 — L'Invio nella barra della home e la riapertura di una scheda chiusa sono gesti dell'utente su Filo: valgono
// per la pagina che aprono quanto il clic sul sito, come chiederla a parole nella chat.
test('un indirizzo scritto nella barra della home con Invio, o una scheda chiusa riaperta: la pagina di ringraziamento non dà avvisi', async ({ app, shell, openTab }) => {
  await servi(app, {
    'programmi-scritti.it/latest/download': '<p>Grazie</p><script>setTimeout(() => { location.href = "/scritto.exe"; }, 1000);</script>',
    // La prima visita, senza un gesto, avvisa: è la riapertura quella da provare.
    'programmi-riaperti.it/grazie': '<p>Grazie</p><script>setTimeout(() => { location.href = "/riaperto-" + (localStorage.getItem("visto") ? "due" : "uno") + ".exe"; localStorage.setItem("visto", "1"); }, 1000);</script>',
  });
  // Il controllo che il sito esista risponde sì: qui i nomi finti non si risolvono.
  await app.evaluate(({ ipcMain }) => { ipcMain.removeHandler('net:resolves'); ipcMain.handle('net:resolves', () => ({ resolves: true })); });

  const casa = await openTab('filo://newtab/');
  const input = casa.locator('#input');
  await input.waitFor({ state: 'visible', timeout: 8000 });
  await input.fill('/programmi-scritti.it/latest/download');
  await input.press('Enter');
  await expect.poll(() => statoDi(shell, 'scritto.exe'), { timeout: 10000 }).toBe('pending');
  const scritto = await avvisoDi(app, 'programmi-scritti.it', { ms: 2500 });
  expect(scritto.level, scritto.title).toBe('safe');

  await openTab('https://programmi-riaperti.it/grazie');
  expect((await avvisoDi(app, 'programmi-riaperti.it')).title).toBe('Scaricamento partito da solo');
  await shell.evaluate((id) => window.filoShell.tabs.close(id), await idDi(app, 'programmi-riaperti.it'));
  await expect.poll(() => idDi(app, 'programmi-riaperti.it'), { timeout: 5000 }).toBeNull();
  await shell.evaluate(() => window.filoShell.tabs.riapriChiusa());
  await expect.poll(() => statoDi(shell, 'riaperto-due.exe'), { timeout: 10000 }).toBe('pending');
  const riaperta = await avvisoDi(app, 'programmi-riaperti.it', { ms: 2500 });
  expect(riaperta.level, riaperta.title).toBe('safe');
});

async function riquadro(p, pezzo) {
  for (let i = 0; i < 80; i++) {
    const f = p.frames().find((x) => x.url().includes(pezzo));
    if (f) return f;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`riquadro ${pezzo} non trovato`);
}

async function clicNelRiquadro(p, pezzo, sel) {
  const fr = await riquadro(p, pezzo);
  await fr.waitForSelector(sel);
  const box = await (await fr.$(sel)).boundingBox();
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

// Il clic vale per la scheda, in qualunque riquadro e attraverso le pagine di passaggio: è la regola sola del «voluto».
test('un clic su «Scarica» dentro un riquadro di un altro sito, o seguito da una pagina di passaggio, non dà avvisi; il link del riquadro arriva come cliccato', async ({ app, shell, openTab }) => {
  await servi(app, {
    'pagina-con-riquadro.it/': '<h1>Editor</h1><iframe src="https://widget-download.it/w" style="width:500px;height:300px;border:0"></iframe>',
    'widget-download.it/w': `<a id="d" href="/editor.exe" ${PULSANTE}>Scarica</a>`,
    'ponte-programmi.it/': `<a id="s" href="/go?to=grazie" ${PULSANTE}>Scarica</a>`,
    'ponte-programmi.it/go': '<script>location.replace("/grazie")</script>',
    'ponte-programmi.it/grazie': '<p>Grazie</p><script>setTimeout(() => { location.href = "/setup.exe"; }, 1500);</script>',
    'giornale-riquadro.it/': '<h1>Notizie</h1><iframe src="https://annunci-riquadro.it/w" style="width:500px;height:300px;border:0"></iframe>',
    'annunci-riquadro.it/w': `<a id="d" href="http://offerta-riquadro.it/accesso" target="_top" ${PULSANTE}>Offerta</a>`,
    'offerta-riquadro.it/accesso': MODULO('/entra'),
  });
  const conRiquadro = await openTab('https://pagina-con-riquadro.it/');
  await clicNelRiquadro(conRiquadro, 'widget-download.it', '#d');
  await expect.poll(() => statoDi(shell, 'editor.exe'), { timeout: 10000 }).toBe('pending');
  await conRiquadro.waitForTimeout(1500);
  const a = await avvisoDi(app, 'pagina-con-riquadro.it', { ms: 0 });
  expect(a.level, a.body).toBe('safe');

  const ponte = await openTab('https://ponte-programmi.it/');
  await ponte.click('#s');
  await expect.poll(() => statoDi(shell, 'setup.exe'), { timeout: 12000 }).toBe('pending');
  await ponte.waitForTimeout(1500);
  const b = await avvisoDi(app, 'ponte-programmi.it', { ms: 0 });
  expect(b.level, b.body).toBe('safe');

  const giornale = await openTab('https://giornale-riquadro.it/');
  await clicNelRiquadro(giornale, 'annunci-riquadro.it', '#d');
  const metaDi = (host) => app.evaluate((_e, h) => (globalThis.__sbMeta || []).find((m) => m.host === h) || null, host);
  await expect.poll(() => metaDi('offerta-riquadro.it'), { timeout: 10000 }).not.toBeNull();
  expect((await metaDi('offerta-riquadro.it')).linkOrigin).toBe('link cliccato su un altro sito (annunci-riquadro.it)');
});

// Un indirizzo che è davvero il file: non c'è una pagina, la scheda resta e porta l'avviso.
test('aprire da Filo l\'indirizzo di un fattura.pdf.exe che scende come file: la scheda resta con l\'avviso, anche su un dominio giovane', async ({ app, shell, openTab }) => {
  await servi(app, { 'fatture-online.it/': '<p>Fatture</p>', 'fatture-nuove.it/': '<p>Fatture</p>' }, { eta: { 'fatture-nuove.it': 2 } });
  const avvisi = () => app.evaluate(({ BrowserWindow }) => {
    const out = [];
    for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
      const m = t.sbAvviso && t.sbAvviso.message;
      if (m) out.push({ url: t.sbAvviso.url, level: t.sbAvviso.level, title: m.title, body: m.body, attiva: t.id === w._filoTabs.activeId });
    }
    return out;
  });
  const home = await openTab('filo://newtab/');
  const url = 'https://fatture-online.it/fattura.pdf.exe';
  await home.evaluate((u) => new Promise((ok) => chrome.runtime.sendMessage({ type: 'open_url', url: u, parole: [u] }, ok)), url);
  // Il file col nome di un documento aspetta l'avviso prima di scendere (#965); la domanda sui programmi viene dopo.
  await expect.poll(async () => (await avvisi()).find((a) => a.url === url) || null, { timeout: 8000 }).not.toBeNull();
  const a = (await avvisi()).find((x) => x.url === url);
  expect(a.level).toBe('sospetto');
  expect(a.attiva).toBe(true);
  expect(a.body).toContain('«fattura.pdf.exe»: sembra un documento, ma è un programma');
  const avviso = await vistaAvviso(app);
  await expect(avviso.getByText('File travestito')).toBeVisible({ timeout: 6000 });
  await avviso.screenshot({ path: 'tests/.shots/814-indirizzo-travestito.png' }).catch(() => {});
  // Tenuta solo per l'avviso: andato via l'avviso, la scheda non resta vuota fra le altre.
  const vuote = () => app.evaluate(({ BrowserWindow }) => {
    let n = 0;
    for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
      let u = '';
      try { u = t.view.webContents.getURL(); } catch (_) {}
      if (!u || u === 'about:blank') n++;
    }
    return n;
  });
  await avviso.locator('#avanti').click();
  await expect.poll(() => statoDi(shell, 'fattura.pdf.exe'), { timeout: 10000 }).toBe('pending');
  await expect.poll(vuote, { timeout: 6000 }).toBe(0);
  await expect.poll(async () => (await avvisi()).length, { timeout: 6000 }).toBe(0);

  // Chiesto a parole a Filo, su un dominio di due giorni.
  const giovane = 'https://fatture-nuove.it/scarica/fattura.pdf.exe';
  const r = await home.evaluate((u) => new Promise((ok) => chrome.runtime.sendMessage(
    { type: 'filo_run_action', action: { type: 'NAVIGA', url: u }, parole: ['aprimi la fattura'] }, ok)), giovane);
  expect(r && r.opened).toBe(true);
  // Il clic c'è stato: l'età del dominio arriva all'avviso che ferma il file e lo alza a pericoloso (#814.13).
  await expect.poll(async () => ((await avvisi()).find((x) => x.url === giovane) || {}).level || null, { timeout: 8000 }).toBe('pericoloso');
  expect((await avvisi()).find((x) => x.url === giovane).body).toContain('registrato 2 giorni fa');
  const pericolo = await vistaAvviso(app);
  await pericolo.locator('#indietro').click();
  await expect.poll(vuote, { timeout: 6000 }).toBe(0);
  await expect.poll(async () => (await avvisi()).length, { timeout: 6000 }).toBe(0);
});

// Il gesto che rende voluto uno scaricamento è il clic vero dell'utente, anche sul tasto destro di Filo sopra la pagina;
// mai il clic che Filo dà da sé (il «Salta» delle pubblicità).
test('tasto destro su «Scarica», «Apri in nuova tab»: la pagina di ringraziamento non dà avvisi e arriva al giudizio come link cliccato', async ({ app, shell, openTab }) => {
  await servi(app, {
    'menu-programmi.it/': `<a id="s" href="/grazie" ${PULSANTE}>Scarica</a>`,
    'menu-programmi.it/grazie': '<p>Grazie</p><script>setTimeout(() => { location.href = "/setup.exe"; }, 1000);</script>',
  });
  // La scheda della pagina di ringraziamento si chiude da sola dopo lo scaricamento: si annota cosa ha mostrato.
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__sbMostrati = []; globalThis.__sbOrigini = [];
    const proto = Object.getPrototypeOf(BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs);
    const m = proto._sbMostra;
    proto._sbMostra = function (tab, url, v) { globalThis.__sbMostrati.push([url, (v && v.level) || 'safe']); return m.call(this, tab, url, v); };
    const a = proto._sbAnalizza;
    proto._sbAnalizza = function (url, ctx, cb) { globalThis.__sbOrigini.push([url, ctx && ctx.linkOrigin]); return a.call(this, url, ctx, cb); };
  });
  const p = await openTab('https://menu-programmi.it/');
  await p.locator('#s').click({ button: 'right' });
  const menu = menuDi(p).pannelli;
  await expect(menu).toBeVisible();
  await menu.getByText('Apri in nuova tab', { exact: false }).click();
  await expect.poll(() => statoDi(shell, 'setup.exe'), { timeout: 10000 }).toBe('pending');
  await new Promise((r) => setTimeout(r, 2500));
  const log = await app.evaluate(() => ({ m: globalThis.__sbMostrati, o: globalThis.__sbOrigini }));
  expect(log.m.filter(([u, l]) => /grazie/.test(u) && l !== 'safe')).toEqual([]);
  expect(log.o.filter(([u]) => /grazie/.test(u)).map(([, o]) => o)).toContain('link cliccato sullo stesso sito');
});

test('il clic che Filo dà da sé sul «Salta» di una pubblicità non rende voluto il programma che la pagina fa partire dopo', async ({ app, openTab }) => {
  await servi(app, {
    'salta-pubblicita.it/': `<button id="b" ${PULSANTE}>Salta</button><script>setTimeout(() => { location.href = "/setup.exe"; }, 2500);</script>`,
  });
  const p = await openTab('https://salta-pubblicita.it/');
  const box = await (await p.$('#b')).boundingBox();
  // Come il «Salta» automatico (services/adSkip.js): Filo segna il clic come suo e lo manda come input vero.
  await app.evaluate(({ BrowserWindow }, pt) => {
    const rq = process.mainModule.require;
    const Permessi = rq(rq('node:path').join(process.cwd(), 'src/main/services/permessiPagine.js'));
    for (const w of BrowserWindow.getAllWindows()) {
      for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
        const wc = t.view.webContents;
        if (!/salta-pubblicita/.test(wc.getURL())) continue;
        Permessi.clicDiFilo(wc, [pt]);
        wc.sendInputEvent({ type: 'mouseMove', x: pt.x, y: pt.y });
        wc.sendInputEvent({ type: 'mouseDown', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
        wc.sendInputEvent({ type: 'mouseUp', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      }
    }
  }, { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) });
  const a = await avvisoDi(app, 'salta-pubblicita.it');
  expect(a.level).toBe('sospetto');
  expect(a.body).toContain('ha avviato da sola lo scaricamento di un programma «setup.exe»');
});

// Gli avvisi di ogni scheda, anche quello di un link o di un file non ancora aperto (`url` è quello del link).
const avvisiAperti = (app) => app.evaluate(({ BrowserWindow }) => {
  const out = [];
  for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
    const m = t.sbAvviso && t.sbAvviso.message;
    if (m) out.push({ url: t.sbAvviso.url, level: t.sbAvviso.level, title: m.title, body: m.body });
  }
  return out;
});
const livelloPer = async (app, url) => ((await avvisiAperti(app)).find((x) => x.url === url) || {}).level || null;

// #814.13 — prima del riallineamento di #814 il travestito di un dominio giovane era pericoloso: lo torna anche dopo il clic.
test('un fattura.pdf.exe chiesto a Filo su un dominio di due giorni: pericoloso, «Continua» premuto prima non lo fa scendere, «confermo» sì', async ({ app, shell, openTab }) => {
  await servi(app, { 'fatture-recenti.it/': '<p>Fatture</p>' }, { eta: { 'fatture-recenti.it': 2 }, ritardo: 6000 });
  const home = await openTab('filo://newtab/');
  const url = 'https://fatture-recenti.it/scarica/fattura.pdf.exe';
  const r = await home.evaluate((u) => new Promise((ok) => chrome.runtime.sendMessage(
    { type: 'filo_run_action', action: { type: 'NAVIGA', url: u }, parole: ['aprimi la fattura'] }, ok)), url);
  expect(r && r.opened).toBe(true);
  const avviso = await vistaAvviso(app);
  // L'età del dominio è ancora in arrivo: l'avviso è sospetto e «Continua» si preme.
  const continua = avviso.getByRole('button', { name: 'Continua' });
  await expect(continua).toBeEnabled({ timeout: 6000 });
  expect(await livelloPer(app, url)).toBe('sospetto');
  await continua.click();
  await expect.poll(() => livelloPer(app, url), { timeout: 8000 }).toBe('pericoloso');
  await expect(avviso.locator('#titolo')).toHaveText('File travestito');
  await expect(avviso.locator('#corpo')).toContainText('registrato 2 giorni fa');
  await expect(avviso.locator('#conferma')).toBeVisible();
  await new Promise((ok) => setTimeout(ok, 1500));
  expect(await statoDi(shell, 'fattura.pdf.exe')).toBeNull();
  await avviso.screenshot({ path: 'tests/.shots/1809-travestito-dominio-giovane.png' }).catch(() => {});
  await avviso.locator('#parola').fill('confermo');
  await avviso.locator('#avanti').click();
  await expect.poll(() => statoDi(shell, 'fattura.pdf.exe'), { timeout: 10000 }).toBe('pending');
});

test('il clic in pagina su un fattura.pdf.exe di un dominio di due giorni: pericoloso; lo stesso file da un dominio vecchio resta sospetto', async ({ app, shell, openTab }) => {
  const nuovo = 'https://fatture-appena-nate.it/fattura.pdf.exe';
  const vecchio = 'https://fatture-di-sempre.it/fattura.pdf.exe';
  await servi(app, {
    'posta-esempio.it/': `<a id="nuovo" href="${nuovo}" ${PULSANTE}>Fattura</a><br><a id="vecchio" href="${vecchio}" ${PULSANTE}>Fattura di marzo</a>`,
  }, { eta: { 'fatture-appena-nate.it': 2, 'fatture-di-sempre.it': 900 } });
  const p = await openTab('https://posta-esempio.it/');
  await p.click('#nuovo', { noWaitAfter: true });
  await expect.poll(() => livelloPer(app, nuovo), { timeout: 8000 }).toBe('pericoloso');
  const avviso = await vistaAvviso(app);
  await expect(avviso.locator('#corpo')).toContainText('registrato 2 giorni fa');
  await expect(avviso.getByRole('button', { name: 'Continua' })).toHaveCount(0);
  await avviso.locator('#indietro').click();
  await expect.poll(async () => (await avvisiAperti(app)).length, { timeout: 6000 }).toBe(0);
  expect(await statoDi(shell, 'fattura.pdf.exe')).toBeNull();

  // In una scheda nuova: la navigazione fermata dall'avviso resta in sospeso per Playwright.
  const q = await openTab('https://posta-esempio.it/');
  await q.click('#vecchio', { noWaitAfter: true });
  await expect.poll(() => app.evaluate(() => globalThis.__sbEta.includes('fatture-di-sempre.it')), { timeout: 8000 }).toBe(true);
  await app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
  expect(await livelloPer(app, vecchio)).toBe('sospetto');
  const continua = (await vistaAvviso(app)).getByRole('button', { name: 'Continua' });
  await expect(continua).toBeEnabled({ timeout: 5000 });
  await continua.click();
  await expect.poll(() => statoDi(shell, 'fattura.pdf.exe'), { timeout: 10000 }).toBe('pending');
});

// #1308 — un file di codice mostrato come testo non scarica niente; servito come scaricamento sì.
test('un file di codice col nome a due punti mostrato come testo non dà avvisi; scaricato come allegato sì', async ({ app, openTab }) => {
  const sh = 'https://sito-codice.it/backup.tar.sh';
  await servi(app, {
    'github.com/utente/progetto/blob/main/icone.svg.js': { corpo: 'export const icone = {};', intestazioni: { 'content-type': 'text/plain; charset=utf-8' } },
    'sito-codice.it/dati.json.js': { corpo: 'var dati = {};', intestazioni: { 'content-type': 'text/javascript; charset=utf-8' } },
    'sito-codice.it/backup.tar.sh': {
      corpo: '#!/bin/sh\necho ciao\n',
      intestazioni: { 'content-type': 'application/x-sh', 'content-disposition': 'attachment; filename="backup.tar.sh"' },
    },
  });
  const github = await openTab('https://github.com/utente/progetto/blob/main/icone.svg.js');
  await expect(github.locator('body')).toContainText('export const icone');
  expect((await avvisoDi(app, 'github.com', { ms: 2500 })).level).toBe('safe');
  const codice = await openTab('https://sito-codice.it/dati.json.js');
  await expect(codice.locator('body')).toContainText('var dati');
  expect((await avvisoDi(app, 'sito-codice.it', { ms: 2500 })).level).toBe('safe');

  const home = await openTab('filo://newtab/');
  await home.evaluate((u) => new Promise((ok) => chrome.runtime.sendMessage({ type: 'open_url', url: u, parole: [u] }, ok)), sh);
  await expect.poll(() => livelloPer(app, sh), { timeout: 8000 }).toBe('sospetto');
  expect((await avvisiAperti(app)).find((x) => x.url === sh).body).toContain('«backup.tar.sh»: sembra un documento, ma è un programma');
});

// #1308 — il browser manda cifrato il modulo di una pagina che chiede l'upgrade delle richieste, o verso un sito HSTS.
test('niente «Dati in chiaro» se la pagina chiede l\'upgrade delle richieste (meta o intestazione) o il sito è HSTS; senza, sì', async ({ app, openTab }) => {
  await servi(app, {
    'banca-meta.it/accesso': `<meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests">${MODULO('http://banca-meta.it/entra')}`,
    'banca-intestazione.it/accesso': { corpo: MODULO('http://banca-intestazione.it/entra'), intestazioni: { 'content-security-policy': 'upgrade-insecure-requests' } },
    'banca-hsts.it/accesso': { corpo: MODULO('http://banca-hsts.it/entra'), intestazioni: { 'strict-transport-security': 'max-age=31536000' } },
    'banca-senza.it/accesso': MODULO('http://banca-senza.it/entra'),
  });
  for (const host of ['banca-meta.it', 'banca-intestazione.it', 'banca-hsts.it']) {
    const page = await openTab(`https://${host}/accesso`);
    await expect(page.locator('input[type=password]')).toBeVisible();
    const a = await avvisoDi(app, host, { ms: 3000 });
    expect(a.level, `${host}: ${a.title}`).toBe('safe');
    await page.close().catch(() => {});
  }
  await openTab('https://banca-senza.it/accesso');
  const a = await avvisoDi(app, 'banca-senza.it');
  expect(a.title).toBe('Dati in chiaro');
});

async function sceltaNellAvviso(avviso, nome) {
  const b = avviso.getByRole('button', { name: nome });
  await expect(b).toBeEnabled({ timeout: 5000 });
  await b.click();
}

// #1308 — «Continua» chiude il segnale che l'avviso diceva; la fiducia nel sito (D47) resta com'è.
test('chiuso «Dati in chiaro» con Continua, il programma che la pagina fa partire dopo su un dominio giovane avvisa come pericoloso', async ({ app, openTab }) => {
  await servi(app, { 'banca-giovane.it/accesso': MODULO('http://banca-giovane.it/entra') }, { eta: { 'banca-giovane.it': 3 } });
  const page = await openTab('https://banca-giovane.it/accesso');
  await expect.poll(async () => (await avvisoDi(app, 'banca-giovane.it')).body, { timeout: 9000 }).toContain('registrato 3 giorni fa');
  expect((await avvisoDi(app, 'banca-giovane.it')).title).toBe('Dati in chiaro');
  await sceltaNellAvviso(await vistaAvviso(app), 'Continua');
  await expect.poll(async () => (await avvisoDi(app, 'banca-giovane.it', { ms: 0 })).level).toBe('safe');
  await page.evaluate(() => { location.href = '/aggiorna.exe'; });
  const a = await avvisoDi(app, 'banca-giovane.it', { livello: 'pericoloso' });
  expect(a.level).toBe('pericoloso');
  expect(a.body).toContain('«aggiorna.exe»');
});

test('fuori incognito, dopo il Continua su un avviso del sito, un altro segnale solo sospetto dello stesso sito resta muto', async ({ app, openTab }) => {
  await servi(app, { 'area-giovane.it/': '<title>Area</title><p>Benvenuto</p>' }, { eta: { 'area-giovane.it': 5 } });
  const page = await openTab('http://area-giovane.it/');
  const a = await avvisoDi(app, 'area-giovane.it');
  expect(a.title).toBe('Dominio registrato da poco');
  await sceltaNellAvviso(await vistaAvviso(app), 'Continua');
  await expect.poll(async () => (await avvisoDi(app, 'area-giovane.it', { ms: 0 })).level).toBe('safe');
  await page.evaluate(() => {
    const f = document.createElement('form');
    f.innerHTML = '<label>Password <input type="password" name="pw"></label>';
    document.body.appendChild(f);
  });
  await new Promise((ok) => setTimeout(ok, 3000));
  expect((await avvisoDi(app, 'area-giovane.it', { ms: 0 })).level).toBe('safe');
});

test('in incognito: chiuso «Dati in chiaro» con Continua, il programma partito da solo dopo ha il suo avviso', async ({ app, shell }) => {
  const idIncognito = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoIncognito).map((w) => w.id));
  await shell.evaluate(() => window.filoShell.openIncognito());
  let id = null;
  await expect.poll(async () => { id = (await idIncognito())[0] ?? null; return id; }, { timeout: 15_000 }).not.toBeNull();
  const partizione = await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.fromId(i)._filoTabs.partition, id);
  await servi(app, { 'banca-incognito.it/accesso': MODULO('http://banca-incognito.it/entra') }, { partizione });
  const url = 'https://banca-incognito.it/accesso';
  await app.evaluate(({ BrowserWindow }, a) => { BrowserWindow.fromId(a.id)._filoTabs.openTab(a.url); }, { id, url });
  const avviso = () => app.evaluate(({ BrowserWindow }, a) => {
    const tab = BrowserWindow.fromId(a.id)._filoTabs.tabs.find((x) => /banca-incognito/.test(x.view?.webContents?.getURL?.() || ''));
    const v = tab && tab.sbAvviso;
    return v ? `${v.level}: ${v.message && v.message.title}` : 'nessuno';
  }, { id, url });
  await expect.poll(avviso, { timeout: 15_000 }).toBe('sospetto: Dati in chiaro');
  // Lo stesso «Continua» che dà la vista dell'avviso.
  await app.evaluate(({ BrowserWindow }, a) => {
    const tm = BrowserWindow.fromId(a.id)._filoTabs;
    tm._sbScelta(tm.tabs.find((x) => x.sbAvviso), 'continua');
  }, { id, url });
  await expect.poll(avviso).toBe('nessuno');
  await app.evaluate(({ BrowserWindow }, a) => {
    const tab = BrowserWindow.fromId(a.id)._filoTabs.tabs.find((x) => /banca-incognito/.test(x.view?.webContents?.getURL?.() || ''));
    return tab.view.webContents.executeJavaScript('location.href = "/setup.exe"; true');
  }, { id, url });
  await expect.poll(avviso, { timeout: 10_000 }).toBe('sospetto: Scaricamento partito da solo');
});

// #1809 r1 — l'età del dominio arrivata dopo il «Continua» dice di più sul sito: l'avviso chiuso non torna.
test('«Continua» su «Dati in chiaro» premuto prima che arrivi l\'età del dominio: l\'avviso non torna da solo', async ({ app, openTab }) => {
  await servi(app, { 'banca-fretta.it/accesso': MODULO('http://banca-fretta.it/entra') }, { eta: { 'banca-fretta.it': 3 }, ritardo: 4000 });
  await openTab('https://banca-fretta.it/accesso');
  expect((await avvisoDi(app, 'banca-fretta.it')).title).toBe('Dati in chiaro');
  await sceltaNellAvviso(await vistaAvviso(app), 'Continua');
  await expect.poll(async () => (await avvisoDi(app, 'banca-fretta.it', { ms: 0 })).level).toBe('safe');
  await expect.poll(() => app.evaluate(() => globalThis.__sbEta.includes('banca-fretta.it')), { timeout: 8000 }).toBe(true);
  await app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
  await new Promise((ok) => setTimeout(ok, 1500));
  expect((await avvisoDi(app, 'banca-fretta.it', { ms: 0 })).level).toBe('safe');
});

// #1809 r2 — «Continua» su un link che aspetta l'età del dominio: il tasto mostra subito che il clic è arrivato.
test('«Continua» premuto mentre l\'età del dominio è in arrivo: il tasto aspetta con la rotella, poi il file scende', async ({ app, shell, openTab }) => {
  await servi(app, { 'fatture-lente.it/': '<p>Fatture</p>' }, { eta: { 'fatture-lente.it': 900 }, ritardo: 5000 });
  const home = await openTab('filo://newtab/');
  const url = 'https://fatture-lente.it/scarica/fattura.pdf.exe';
  await home.evaluate((u) => new Promise((ok) => chrome.runtime.sendMessage(
    { type: 'filo_run_action', action: { type: 'NAVIGA', url: u }, parole: ['aprimi la fattura'] }, ok)), url);
  const avviso = await vistaAvviso(app);
  const continua = avviso.getByRole('button', { name: 'Continua' });
  await expect(continua).toBeEnabled({ timeout: 6000 });
  const t0 = Date.now();
  await continua.click();
  await expect(continua).toHaveAttribute('aria-busy', 'true', { timeout: 500 });
  await expect(continua).toBeDisabled();
  console.log(`[1809] segno del clic su Continua in ${Date.now() - t0} ms`);
  await avviso.screenshot({ path: 'tests/.shots/1809-continua-in-attesa.png' }).catch(() => {});
  await expect.poll(() => statoDi(shell, 'fattura.pdf.exe'), { timeout: 15000 }).toBe('pending');
});

// #1809 r4 — il modulo in un riquadro: la pagina che chiede l'upgrade delle richieste lo fa partire cifrato.
test('un modulo password in un riquadro verso http: «Dati in chiaro» senza upgrade, niente avviso se la pagina lo chiede', async ({ app, openTab }) => {
  const riquadro = (host) => `<title>Prova</title><iframe src="https://${host}/modulo" style="width:600px;height:300px"></iframe>`;
  await servi(app, {
    'sites.google.com/view/prova-senza/': riquadro('modulo-senza.it'),
    'sites.google.com/view/prova-upgrade/': { corpo: riquadro('modulo-upgrade.it'), intestazioni: { 'content-security-policy': 'upgrade-insecure-requests' } },
    'modulo-senza.it/modulo': MODULO('http://modulo-senza.it/entra'),
    'modulo-upgrade.it/modulo': MODULO('http://modulo-upgrade.it/entra'),
  });
  const senza = await openTab('https://sites.google.com/view/prova-senza/');
  await expect(senza.frameLocator('iframe').locator('input[type=password]')).toBeVisible();
  expect((await avvisoDi(app, 'sites.google.com', { ms: 9000, livello: 'sospetto' })).title).toBe('Dati in chiaro');
  await senza.close().catch(() => {});
  const con = await openTab('https://sites.google.com/view/prova-upgrade/');
  await expect(con.frameLocator('iframe').locator('input[type=password]')).toBeVisible();
  await new Promise((ok) => setTimeout(ok, 2500));
  expect((await avvisoDi(app, 'sites.google.com', { ms: 0 })).title).not.toBe('Dati in chiaro');
});

// L'invio del modulo, e dove arriva: è il browser a dire se l'avviso aveva ragione.
async function inviaEGuarda(app, page, verso) {
  await page.fill('input[name=utente]', 'mario');
  await page.fill('input[type=password]', 'segreta');
  await page.click('button');
  await new Promise((ok) => setTimeout(ok, 3000));
  console.log('[debug-1809]', page.url(), JSON.stringify(await app.evaluate(() => globalThis.__sbTutte)));
  await expect.poll(() => app.evaluate((v) => globalThis.__sbInvii.filter((u) => u.endsWith(v)), verso), { timeout: 8000 }).not.toEqual([]);
  return app.evaluate((v) => globalThis.__sbInvii.find((u) => u.endsWith(v)), verso);
}

// #1809.1 — il meta della politica fuori dalla testata il browser lo ignora: il modulo parte in chiaro, e l'avviso resta.
test('il meta dell\'upgrade in fondo alla pagina invece che nella testata: «Dati in chiaro», e il modulo arriva in http', async ({ app, openTab }) => {
  await servi(app, {
    'banca-meta-fondo.it/accesso': `<!doctype html><html><head><title>Accedi</title></head><body>${MODULO('http://banca-meta-fondo.it/entra')}`
      + '<meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests"></body></html>',
    'banca-meta-testata.it/accesso': '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests"></head>'
      + `<body>${MODULO('http://banca-meta-testata.it/entra')}</body></html>`,
  });
  const fondo = await openTab('https://banca-meta-fondo.it/accesso');
  expect((await avvisoDi(app, 'banca-meta-fondo.it', { livello: 'sospetto' })).title).toBe('Dati in chiaro');
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      const t = tm && tm.tabs.find((x) => x.sbAvviso && /banca-meta-fondo/.test(x.sbAvviso.url));
      if (t) tm._sbScelta(t, 'continua');
    }
  });
  expect(await inviaEGuarda(app, fondo, '/entra')).toBe('http://banca-meta-fondo.it/entra');

  const testata = await openTab('https://banca-meta-testata.it/accesso');
  await expect(testata.locator('input[type=password]')).toBeVisible();
  expect((await avvisoDi(app, 'banca-meta-testata.it', { ms: 3000 })).level).toBe('safe');
  expect(await inviaEGuarda(app, testata, 'banca-meta-testata.it/entra')).toBe('https://banca-meta-testata.it/entra');
});

// #1809.1 — l'upgrade dell'intestazione è del documento: l'app di una pagina sola che cambia indirizzo da sé lo tiene.
test('un\'app di una pagina sola con l\'upgrade nell\'intestazione passa all\'accesso senza ricaricare: niente «Dati in chiaro», e il modulo arriva in https', async ({ app, openTab }) => {
  const app1 = `<title>App</title><div id="vista">Home</div><script>
    setTimeout(() => {
      history.pushState({}, '', '/accesso');
      document.getElementById('vista').innerHTML = ${JSON.stringify(MODULO('http://app-una-pagina.it/entra'))};
    }, 300);
  </script>`;
  await servi(app, { 'app-una-pagina.it/': { corpo: app1, intestazioni: { 'content-security-policy': 'upgrade-insecure-requests' } } });
  const page = await openTab('https://app-una-pagina.it/');
  await expect(page.locator('input[type=password]')).toBeVisible();
  expect(page.url()).toBe('https://app-una-pagina.it/accesso');
  // Il controllo dei riquadri e il content script hanno visto il modulo: nessuno dei due avvisa.
  await new Promise((ok) => setTimeout(ok, 3000));
  expect((await avvisoDi(app, 'app-una-pagina.it', { ms: 0 })).title).not.toBe('Dati in chiaro');
  expect(await inviaEGuarda(app, page, '/entra')).toBe('https://app-una-pagina.it/entra');
});
