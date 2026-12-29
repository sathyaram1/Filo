// #814 — tre segnali che non dipendono da chi è il sito arrivano dalla scheda vera al rilevatore e cambiano l'avviso:
// un programma partito senza un clic, un file col nome di un documento, un modulo https che manda i dati in chiaro.
// L'origine del link arriva al giudizio AI. Pagine servite intercettando http e https, come in safebrowse.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { vistaAvviso } from './helpers/avvisoSito.mjs';
import { TRE_PX } from './helpers/bordi.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { chiudiLaRete } from './helpers/reteChiusa.mjs';
import { inVista } from './helpers/schedeGiudicate.mjs';

const EXE = 'MZ finto eseguibile di prova\n' + 'z'.repeat(2048);

// Ogni indirizzo in `pagine` è HTML, o { corpo, intestazioni }; un .exe che non c'è scende come allegato, col suo nome.
// Il giudice AI annota cosa riceve; l'età del dominio la dà `eta`: i giorni, o [giorni, ms di attesa]. `partizione`:
// anche la sessione di una finestra in incognito.
async function servi(app, pagine, { eta = {}, partizione = null } = {}) {
  await chiudiLaRete(app);
  await app.evaluate(async ({ session }, { pg, eta, exe, partizione }) => {
    globalThis.__sbMeta = [];
    globalThis.__sbEta = [];
    globalThis.__sbInvii = [];
    const nostri = new Set(Object.keys(pg).map((k) => k.split('/')[0]));
    const risposta = (req) => {
      const u = new URL(req.url);
      if (req.method === 'POST') globalThis.__sbInvii.push(req.url);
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
        const [giorni, attesa] = [].concat(reg in eta ? eta[reg] : null);
        if (attesa) await new Promise((r) => setTimeout(r, attesa));
        return giorni;
      },
      llm: async (meta) => { globalThis.__sbMeta.push(meta); return { suspicious: false, reason: null }; },
    });
  }, { pg: pagine, eta, exe: EXE, partizione });
}

// L'avviso della scheda che mostra `dove` (sito, o sito e percorso): aspetta fino a `ms` che compaia, o che sia `livello`.
async function avvisoDi(app, dove, { ms = 9000, livello = null } = {}) {
  const fine = Date.now() + ms;
  let a = null;
  for (;;) {
    a = await app.evaluate(({ BrowserWindow }, d) => {
      for (const w of BrowserWindow.getAllWindows()) {
        for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
          let qui = '';
          try { const u = new URL(t.view.webContents.getURL()); qui = u.hostname + u.pathname; } catch (_) {}
          if (!qui.startsWith(d)) continue;
          const m = t.sbAvviso && t.sbAvviso.message;
          return { level: t.sbLevel || 'safe', title: m ? m.title : '', body: m ? m.body : '' };
        }
      }
      return { level: 'nessuna scheda', title: '', body: '' };
    }, dove);
    const arrivato = livello ? a.level === livello : (a.level === 'sospetto' || a.level === 'pericoloso');
    if (arrivato || Date.now() >= fine) return a;
    await new Promise((r) => setTimeout(r, 200));
  }
}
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
const nessunAvviso = (app) => expect.poll(async () => (await avvisiAperti(app)).length, { timeout: 6000 }).toBe(0);

const statoDi = async (shell, nome) => {
  const items = ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
  return (items.find((it) => it.filename === nome) || {}).state ?? null;
};
// La domanda sui programmi (#588): il file aspetta la risposta fuori dalla cartella Download.
const chiesto = (shell, nome) => expect.poll(() => statoDi(shell, nome), { timeout: 12_000, message: `la domanda su ${nome}` }).toBe('pending');
const metaDi = async (app, host) => {
  const leggi = () => app.evaluate((_e, h) => (globalThis.__sbMeta || []).find((m) => m.host === h) || null, host);
  await expect.poll(leggi, { timeout: 10_000, message: `${host} arriva al giudizio` }).not.toBeNull();
  return leggi();
};
const daFilo = (pagina, messaggio) => pagina.evaluate((m) => new Promise((ok) => chrome.runtime.sendMessage(m, ok)), messaggio);
const chiediAFilo = async (home, url) => expect((await daFilo(home, { type: 'filo_run_action', action: { type: 'NAVIGA', url }, parole: ['aprimi la fattura'] })).opened).toBe(true);
const aspetta = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function scegli(avviso, nome) {
  const b = avviso.getByRole('button', { name: nome });
  await expect(b).toBeEnabled({ timeout: 6000 });
  await b.click();
}

const PULSANTE = 'style="display:inline-block;padding:24px;font-size:20px"';
const GRAZIE = (exe) => `<p>Grazie, il download partirà a breve</p><script>setTimeout(() => { location.href = "/${exe}"; }, 1000);</script>`;
const RIQUADRO = (url) => `<h1>Notizie</h1><iframe src="${url}" style="width:600px;height:300px;border:0"></iframe>`;
const MODULO = (azione) => `<title>Accedi</title><form action="${azione}" method="post">`
  + '<input name="utente" placeholder="Utente"><input type="password" name="pw" placeholder="Password"><button>Entra</button></form>';

// Una pagina da cliccare: il clic conta come dell'utente solo quando ha disegnato.
const daCliccare = (app, openTab) => async (url) => {
  const p = await openTab(url);
  await inVista(app, p.url());
  return p;
};

async function clicNelRiquadro(p, pezzo, sel) {
  const loc = p.frameLocator(`iframe[src*="${pezzo}"]`).locator(sel);
  const box = await loc.boundingBox();
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test('una pagina che fa partire da sola un programma avvisa, da ogni strada, anche dopo un clic dato da Filo; su un dominio giovane è pericolosa', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  // La scheda senza clic nasce solo col blocco delle finestre spento.
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.security.blockPopups = false; });
  await servi(app, {
    'scarica-subito.it/': '<p>Il programma sta arrivando</p><script>addEventListener("load", () => { location.href = "/setup.exe"; });</script>',
    'apre-schede.it/': '<p>Offerta</p><script>addEventListener("load", () => { window.open("/regalo.exe"); });</script>',
    'riquadro-nascosto.it/': '<p>Notizie</p><iframe src="/lettore.exe" style="display:none"></iframe>',
    'scarica-giovane.it/': '<p>Download</p><script>setTimeout(() => { location.href = "/aggiorna.exe"; }, 300);</script>',
    'salta-pubblicita.it/': `<button id="b" ${PULSANTE}>Salta</button><script>setTimeout(() => { location.href = "/salta.exe"; }, 2500);</script>`,
  }, { eta: { 'scarica-giovane.it': 3 } });
  for (const [host, exe, livello] of [
    ['scarica-subito.it', 'setup.exe', 'sospetto'], ['apre-schede.it', 'regalo.exe', 'sospetto'],
    ['riquadro-nascosto.it', 'lettore.exe', 'sospetto'], ['scarica-giovane.it', 'aggiorna.exe', 'pericoloso'],
    ['salta-pubblicita.it', 'salta.exe', 'sospetto'],
  ]) {
    const p = await openTab(`https://${host}/`);
    if (host === 'salta-pubblicita.it') {
      const box = await p.locator('#b').boundingBox();
      // Come il «Salta» automatico (services/adSkip.js): Filo segna il clic come suo e lo manda come input vero.
      await app.evaluate(({ BrowserWindow }, pt) => {
        const rq = process.mainModule.require;
        const Permessi = rq(rq('node:path').join(process.cwd(), 'src/main/services/permessiPagine.js'));
        const wc = BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs && w._filoTabs.tabs) || [])
          .map((t) => t.view.webContents).find((x) => /salta-pubblicita/.test(x.getURL()));
        Permessi.clicDiFilo(wc, [pt]);
        wc.sendInputEvent({ type: 'mouseMove', x: pt.x, y: pt.y });
        for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      }, { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) });
    }
    const a = await avvisoDi(app, host, { livello });
    expect(a.level, host).toBe(livello);
    expect(a.body, host).toContain(`ha avviato da sola lo scaricamento di un programma «${exe}»`);
    if (host === 'scarica-subito.it') {
      await expect((await vistaAvviso(app)).locator('#corpo .altrui'), 'l\'avviso è a schermo').toHaveText('setup.exe', { timeout: 6000 });
      await chiesto(shell, 'setup.exe');
    }
    if (livello === 'pericoloso') expect(a.body).toContain('registrato 3 giorni fa');
  }
});

// Ciò che ogni scheda ha mostrato e da dove è arrivata: una scheda di solo scaricamento si chiude da sé.
async function annotaSchede(app) {
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__sbMostrati = []; globalThis.__sbOrigini = [];
    const proto = Object.getPrototypeOf(BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs);
    const m = proto._sbMostra;
    proto._sbMostra = function (tab, url, v) { globalThis.__sbMostrati.push([url, (v && v.level) || 'safe']); return m.call(this, tab, url, v); };
    const a = proto._sbAnalizza;
    proto._sbAnalizza = function (url, ctx, cb) { globalThis.__sbOrigini.push([url, ctx && ctx.linkOrigin]); return a.call(this, url, ctx, cb); };
  });
}
async function mutoOvunque(app) {
  await aspetta(2500);
  expect(await app.evaluate(() => globalThis.__sbMostrati.filter(([, l]) => l !== 'safe'))).toEqual([]);
  expect(await avvisiAperti(app)).toEqual([]);
}

// Il clic vale per la scheda, in qualunque riquadro e attraverso le pagine di passaggio: è la regola sola del «voluto».
test('un programma voluto con un clic sulla pagina non dà avvisi: diretto, dopo la pagina di ringraziamento, da un riquadro, dal tasto destro', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await servi(app, {
    'programmi-diretti.it/': `<a id="s" href="/installa.exe" ${PULSANTE}>Scarica il programma</a>`,
    'ponte-programmi.it/': `<a id="s" href="/go" ${PULSANTE}>Scarica</a>`,
    'ponte-programmi.it/go': '<script>location.replace("/grazie")</script>',
    'ponte-programmi.it/grazie': GRAZIE('ponte.exe'),
    'pagina-con-riquadro.it/': RIQUADRO('https://widget-download.it/w'),
    'widget-download.it/w': `<a id="d" href="/editor.exe" ${PULSANTE}>Scarica</a>`,
    'menu-programmi.it/': `<a id="s" href="/grazie" ${PULSANTE}>Scarica</a>`,
    'menu-programmi.it/grazie': GRAZIE('menu.exe'),
  });
  await annotaSchede(app);
  const vista = daCliccare(app, openTab);
  await (await vista('https://programmi-diretti.it/')).click('#s');
  await chiesto(shell, 'installa.exe');
  await (await vista('https://ponte-programmi.it/')).click('#s');
  await chiesto(shell, 'ponte.exe');
  await clicNelRiquadro(await vista('https://pagina-con-riquadro.it/'), 'widget-download.it', '#d');
  await chiesto(shell, 'editor.exe');
  const p = await vista('https://menu-programmi.it/');
  await p.locator('#s').click({ button: 'right' });
  await menuDi(p).scegli('Apri in nuova tab');
  await chiesto(shell, 'menu.exe');
  await mutoOvunque(app);
  expect((await app.evaluate(() => globalThis.__sbOrigini)).filter(([u]) => /menu-programmi.*grazie/.test(u)).map(([, o]) => o)).toContain('link cliccato sullo stesso sito');
});

// Quello che fa l'assistente della pagina quando l'utente gli chiede di aprire un indirizzo: l'azione parte dalla pagina.
const assistenteApre = (app, daHost, url) => app.evaluate(async ({ BrowserWindow }, { daHost, url }) => {
  const wc = BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs && w._filoTabs.tabs) || [])
    .map((t) => t.view.webContents).find((x) => { try { return new URL(x.getURL()).hostname === daHost; } catch (_) { return false; } });
  return wc.executeJavaScriptInIsolatedWorld(999, [{ code: `new Promise((ok) => chrome.runtime.sendMessage({ type: 'filo_run_action', action: { type: 'NAVIGA', url: ${JSON.stringify(url)} }, parole: ['apri il link'] }, (x) => ok(x || null)))` }]);
}, { daHost, url });

// #814.12 — chiederlo a parole a Filo, scriverlo nella barra della home, cliccarlo in una pagina di Filo e riaprire una
// scheda chiusa sono gesti dell'utente: valgono per la pagina che aprono quanto il clic sul sito.
test('la pagina di ringraziamento aperta da un gesto su Filo non dà avvisi: collegamento, chat, assistente della pagina, barra della home, scheda riaperta', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await servi(app, {
    'programmi-filo.it/grazie': GRAZIE('filo.exe'),
    'programmi-chat.it/grazie': GRAZIE('chat.exe'),
    'programmi-assistente.it/': `<a href="/grazie" ${PULSANTE}>Scarica</a>`,
    'programmi-assistente.it/grazie': GRAZIE('assistente.exe'),
    'programmi-scritti.it/latest/download': GRAZIE('scritto.exe'),
    // La prima visita, senza un gesto, avvisa: è la riapertura quella da provare.
    'programmi-riaperti.it/grazie': '<p>Grazie</p><script>setTimeout(() => { location.href = "/riaperto-" + (localStorage.getItem("visto") ? "due" : "uno") + ".exe"; localStorage.setItem("visto", "1"); }, 1000);</script>',
  });
  await openTab('https://programmi-riaperti.it/grazie');
  expect((await avvisoDi(app, 'programmi-riaperti.it')).title).toBe('Scaricamento partito da solo');
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.closeTab(tm.tabs.find((t) => /programmi-riaperti/.test(t.view.webContents.getURL())).id);
  });
  await nessunAvviso(app);
  await annotaSchede(app);
  await shell.evaluate(() => window.filoShell.tabs.riapriChiusa());
  await chiesto(shell, 'riaperto-due.exe');

  await openTab('https://programmi-assistente.it/');
  expect((await assistenteApre(app, 'programmi-assistente.it', 'https://programmi-assistente.it/grazie')).opened).toBe(true);
  await chiesto(shell, 'assistente.exe');

  // Il controllo che il sito esista risponde sì: qui i nomi finti non si risolvono.
  await app.evaluate(({ ipcMain }) => { ipcMain.removeHandler('net:resolves'); ipcMain.handle('net:resolves', () => ({ resolves: true })); });
  let home = await openTab('filo://newtab/');
  await chiediAFilo(home, 'https://programmi-chat.it/grazie');
  await chiesto(shell, 'chat.exe');

  home = await openTab('filo://newtab/');
  await home.evaluate((stile) => {
    const a = document.createElement('a');
    a.id = 'link-prova'; a.href = 'https://programmi-filo.it/grazie'; a.target = '_blank'; a.textContent = 'Scarica';
    a.setAttribute('style', stile);
    document.body.appendChild(a);
  }, 'display:inline-block;padding:24px;font-size:20px;position:fixed;top:120px;left:120px;z-index:99999;background:#fff');
  await home.click('#link-prova');
  await chiesto(shell, 'filo.exe');

  home = await openTab('filo://newtab/');
  await home.locator('#input').fill('/programmi-scritti.it/latest/download');
  await home.locator('#input').press('Enter');
  await chiesto(shell, 'scritto.exe');
  await mutoOvunque(app);
});

// Le schede che Filo apre per conto d'altri portano il sito da cui arrivano: chi non lo dice non diventa «aperta da
// Filo», la provenienza più rassicurante per il giudice.
test('l\'origine del link arriva al giudizio AI: cliccato, in una scheda nuova, da un riquadro, dall\'assistente, da un popup, aperto da Filo o scritto a mano', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const modulo = Object.fromEntries(['scheda-nuova', 'area-clienti', 'offerta-riquadro', 'dest-assistente', 'popup-accesso', 'aperto-da-filo', 'scritto-a-mano'].map((n) => [`${n}.it/accesso`, MODULO('/entra')]));
  await servi(app, {
    ...modulo,
    'partenza-notizie.it/': `<a id="nuova" href="http://scheda-nuova.it/accesso" target="_blank" ${PULSANTE}>Offerte</a>`
      + `<a id="vai" href="http://area-clienti.it/accesso" ${PULSANTE}>Area clienti</a>`,
    'giornale-riquadro.it/': RIQUADRO('https://annunci-riquadro.it/w'),
    'annunci-riquadro.it/w': `<a id="d" href="http://offerta-riquadro.it/accesso" target="_top" ${PULSANTE}>Offerta</a>`,
    'pagina-con-link.it/': '<p>Offerta</p>',
    // Senza un clic la finestra la ferma il blocco: è lei che arriva all'avviso con «Apri».
    'apre-popup.it/': '<p>Accedi</p><script>addEventListener(\'load\', () => window.open(\'http://popup-accesso.it/accesso\',\'p\',\'width=400,height=400\'));</script>',
  });
  const vista = daCliccare(app, openTab);
  const righe = [
    ['scheda-nuova.it', 'link cliccato su un altro sito (partenza-notizie.it)', async () => (await vista('https://partenza-notizie.it/')).click('#nuova')],
    ['area-clienti.it', 'link cliccato su un altro sito (partenza-notizie.it)', async () => (await vista('https://partenza-notizie.it/')).click('#vai')],
    ['offerta-riquadro.it', 'link cliccato su un altro sito (annunci-riquadro.it)', async () => clicNelRiquadro(await vista('https://giornale-riquadro.it/'), 'annunci-riquadro.it', '#d')],
    ['dest-assistente.it', 'link cliccato su un altro sito (pagina-con-link.it)', async () => {
      await openTab('https://pagina-con-link.it/');
      expect((await assistenteApre(app, 'pagina-con-link.it', 'http://dest-assistente.it/accesso')).opened).toBe(true);
    }],
    ['popup-accesso.it', 'reindirizzamento automatico da un altro sito (apre-popup.it)', async () => {
      await (await openTab('https://apre-popup.it/')).waitForLoadState('load');
      const id = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => /apre-popup/.test(t.view.webContents.getURL())).id);
      await shell.evaluate((i) => window.filoShell.tabs.openBlockedPopup('http://popup-accesso.it/accesso', false, i), id);
    }],
    ['aperto-da-filo.it', 'pagina aperta da Filo', () => openTab('http://aperto-da-filo.it/accesso')],
    // La barra della home manda quello che l'utente ha scritto insieme all'indirizzo.
    ['scritto-a-mano.it', 'indirizzo scritto a mano', async () => daFilo(await openTab('filo://newtab/'), { type: 'open_url', url: 'http://scritto-a-mano.it/accesso', parole: ['scritto-a-mano.it/accesso'] })],
  ];
  for (const [host, origine, apri] of righe) {
    await apri();
    expect((await metaDi(app, host)).linkOrigin, host).toBe(origine);
  }
});

// Un codice a due punti mostrato come testo non scarica niente (#1308); lo stesso nome servito come scaricamento sì.
test('doppia estensione: la pagina e il clic su fattura.pdf.exe avvisano prima di scaricare, più forte su un dominio giovane; un codice mostrato come testo no', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const nuovo = 'https://fatture-appena-nate.it/ricevuta.pdf.exe';
  const sh = 'https://sito-codice.it/backup.tar.sh';
  await servi(app, {
    'documenti-fattura.it/fattura.pdf.exe': '<title>Fattura</title><p>Visualizza la fattura</p>',
    'posta-esempio.it/': `<a id="vecchio" href="https://fatture-di-sempre.it/fattura.pdf.exe" ${PULSANTE}>Fattura di marzo</a>`,
    'posta-esempio.it/due': `<a id="nuovo" href="${nuovo}" ${PULSANTE}>Ricevuta</a>`,
    'sito-codice.it/dati.json.js': { corpo: 'var dati = {};', intestazioni: { 'content-type': 'text/javascript; charset=utf-8' } },
    'sito-codice.it/backup.tar.sh': {
      corpo: '#!/bin/sh\necho ciao\n',
      intestazioni: { 'content-type': 'application/x-sh', 'content-disposition': 'attachment; filename="backup.tar.sh"' },
    },
  }, { eta: { 'fatture-appena-nate.it': 2, 'fatture-di-sempre.it': 900 } });
  await openTab('https://documenti-fattura.it/fattura.pdf.exe');
  const aperta = await avvisoDi(app, 'documenti-fattura.it');
  expect(aperta.level).toBe('sospetto');
  expect(aperta.body).toContain('«fattura.pdf.exe»: sembra un documento, ma è un programma');

  // Il link a un file travestito si ferma al clic (#965): prima l'avviso, poi, con «Continua», la domanda sui programmi.
  const vista = daCliccare(app, openTab);
  await (await vista('https://posta-esempio.it/')).click('#vecchio', { noWaitAfter: true });
  const avviso = await vistaAvviso(app);
  await expect(avviso.locator('#corpo')).toContainText(': sembra un documento, ma è un programma', { timeout: 6000 });
  // Il nome lo sceglie chi serve il file: sta nel suo riquadro, non fra le parole di Filo (#592.25).
  const nome = avviso.locator('#corpo .altrui');
  await expect(nome).toHaveText('fattura.pdf.exe');
  expect(await nome.evaluate((el) => getComputedStyle(el).borderLeftWidth)).toMatch(TRE_PX);
  expect(await statoDi(shell, 'fattura.pdf.exe')).toBeNull();
  await scegli(avviso, 'Continua');
  await chiesto(shell, 'fattura.pdf.exe');

  await (await openTab('https://posta-esempio.it/due')).click('#nuovo', { noWaitAfter: true });
  await expect.poll(() => livelloPer(app, nuovo), { timeout: 8000 }).toBe('pericoloso');
  const pericolo = await vistaAvviso(app);
  await expect(pericolo.locator('#corpo')).toContainText('registrato 2 giorni fa');
  await expect(pericolo.getByRole('button', { name: 'Continua' })).toHaveCount(0);
  await pericolo.locator('#indietro').click();
  await expect.poll(() => livelloPer(app, nuovo), { timeout: 6000 }).toBeNull();
  expect(await statoDi(shell, 'ricevuta.pdf.exe')).toBeNull();

  await expect((await openTab('https://sito-codice.it/dati.json.js')).locator('body')).toContainText('var dati');
  expect((await avvisoDi(app, 'sito-codice.it', { ms: 2500 })).level).toBe('safe');
  await daFilo(await openTab('filo://newtab/'), { type: 'open_url', url: sh, parole: [sh] });
  await expect.poll(() => livelloPer(app, sh), { timeout: 8000 }).toBe('sospetto');
});

// #814.13, #1809 — l'età del dominio può arrivare dopo il «Continua»: il tasto mostra che il clic è arrivato, e se il
// dominio è di due giorni il file non scende finché non si scrive «confermo».
test('un fattura.pdf.exe chiesto a Filo aspetta l\'avviso; su un dominio di due giorni «Continua» premuto prima non lo fa scendere, «confermo» sì', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await servi(app, { 'fatture-online.it/': '<p>Fatture</p>', 'fatture-recenti.it/': '<p>Fatture</p>' }, { eta: { 'fatture-recenti.it': [2, 6000] } });
  const vuote = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs && w._filoTabs.tabs) || [])
    .filter((t) => ['', 'about:blank'].includes(t.view.webContents.getURL())).length);
  const home = await openTab('filo://newtab/');
  const url = 'https://fatture-online.it/fattura.pdf.exe';
  await chiediAFilo(home, url);
  await expect.poll(() => livelloPer(app, url), { timeout: 8000 }).toBe('sospetto');
  const avviso = await vistaAvviso(app);
  await scegli(avviso, 'Continua');
  await chiesto(shell, 'fattura.pdf.exe');
  // Tenuta solo per l'avviso: andato via l'avviso, la scheda non resta vuota fra le altre.
  await nessunAvviso(app);
  await expect.poll(vuote, { timeout: 6000 }).toBe(0);

  const giovane = 'https://fatture-recenti.it/scarica/ricevuta.pdf.exe';
  await chiediAFilo(home, giovane);
  await expect.poll(() => livelloPer(app, giovane), { timeout: 8000 }).toBe('sospetto');
  const lento = await vistaAvviso(app);
  await scegli(lento, 'Continua');
  await expect(lento.getByRole('button', { name: 'Continua' }), 'il tasto mostra che il clic è arrivato').toHaveAttribute('aria-busy', 'true', { timeout: 1000 });
  await expect.poll(() => livelloPer(app, giovane), { timeout: 10_000 }).toBe('pericoloso');
  await expect(lento.locator('#corpo')).toContainText('registrato 2 giorni fa');
  await aspetta(1500);
  expect(await statoDi(shell, 'ricevuta.pdf.exe')).toBeNull();
  await lento.locator('#parola').fill('confermo');
  await lento.locator('#avanti').click();
  await chiesto(shell, 'ricevuta.pdf.exe');
});

// L'invio del modulo, e dove arriva: è il browser a dire se l'avviso aveva ragione.
async function inviaEGuarda(app, page, verso) {
  await page.fill('input[name=utente]', 'mario');
  await page.fill('input[type=password]', 'segreta');
  await page.click('button');
  const arrivato = () => app.evaluate((_e, v) => globalThis.__sbInvii.find((u) => u.endsWith(v)) || null, verso);
  await expect.poll(arrivato, { timeout: 8000 }).not.toBeNull();
  return arrivato();
}

// #1308, #1809 — il browser manda cifrato il modulo di una pagina che chiede l'upgrade delle richieste (nell'intestazione
// o nel meta della testata), o verso un sito HSTS; il meta fuori dalla testata lo ignora.
test('un modulo https che invia password o carta in http dà «Dati in chiaro», anche in whitelist o in un riquadro; niente se il browser lo manda cifrato', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const UPGRADE = { 'content-security-policy': 'upgrade-insecure-requests' };
  const META = '<meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests">';
  await servi(app, {
    'banca-esempio.it/accesso': MODULO('http://banca-esempio.it/entra'),
    'www.amazon.it/accesso': MODULO('http://www.amazon.it/entra'),
    'negozio-esempio.it/paga': '<form action="/paga"><input autocomplete="cc-number" placeholder="Numero della carta">'
      + '<button formaction="http://negozio-esempio.it/paga">Paga</button></form>',
    'sites.google.com/view/prova-senza/': RIQUADRO('https://modulo-senza.it/modulo'),
    'modulo-senza.it/modulo': MODULO('http://modulo-senza.it/entra'),
    'banca-meta-fondo.it/accesso': `<!doctype html><html><head><title>Accedi</title></head><body>${MODULO('http://banca-meta-fondo.it/entra')}${META}</body></html>`,
    'banca-sicura.it/accesso': MODULO('https://banca-sicura.it/entra'),
    'banca-meta.it/accesso': `<!doctype html><html><head>${META}</head><body>${MODULO('http://banca-meta.it/entra')}</body></html>`,
    'banca-intestazione.it/accesso': { corpo: MODULO('http://banca-intestazione.it/entra'), intestazioni: UPGRADE },
    'banca-hsts.it/accesso': { corpo: MODULO('http://banca-hsts.it/entra'), intestazioni: { 'strict-transport-security': 'max-age=31536000' } },
    'sites.google.com/view/prova-upgrade/': { corpo: RIQUADRO('https://modulo-upgrade.it/modulo'), intestazioni: UPGRADE },
    'modulo-upgrade.it/modulo': MODULO('http://modulo-upgrade.it/entra'),
    // Un'app di una pagina sola passa all'accesso senza ricaricare: l'upgrade dell'intestazione resta del documento.
    'app-una-pagina.it/': {
      corpo: `<title>App</title><div id="vista">Home</div><script>setTimeout(() => {
        history.pushState({}, '', '/accesso');
        document.getElementById('vista').innerHTML = ${JSON.stringify(MODULO('http://app-una-pagina.it/entra'))};
      }, 300);</script>`,
      intestazioni: UPGRADE,
    },
  });
  for (const dove of ['banca-esempio.it/accesso', 'www.amazon.it/accesso', 'negozio-esempio.it/paga', 'sites.google.com/view/prova-senza/', 'banca-meta-fondo.it/accesso']) {
    const page = await openTab(`https://${dove}`);
    const a = await avvisoDi(app, dove);
    expect({ level: a.level, title: a.title }, dove).toEqual({ level: 'sospetto', title: 'Dati in chiaro' });
    expect(a.body, dove).toContain('I dati che scrivi qui viaggiano in chiaro');
    if (/meta-fondo/.test(dove)) {
      await scegli(await vistaAvviso(app), 'Continua');
      expect(await inviaEGuarda(app, page, 'banca-meta-fondo.it/entra'), 'partiva davvero in chiaro').toBe('http://banca-meta-fondo.it/entra');
    }
    await page.close().catch(() => {});
  }
  const cifrati = ['banca-sicura.it/accesso', 'banca-meta.it/accesso', 'banca-intestazione.it/accesso', 'banca-hsts.it/accesso', 'sites.google.com/view/prova-upgrade/', 'app-una-pagina.it/'];
  let page = null;
  for (const dove of cifrati) {
    page = await openTab(`https://${dove}`);
    const campo = /sites\.google/.test(dove) ? page.frameLocator('iframe').locator('input[type=password]') : page.locator('input[type=password]');
    await expect(campo, dove).toBeVisible();
    await aspetta(1000);
  }
  await aspetta(2500);
  for (const dove of cifrati) expect((await avvisoDi(app, dove, { ms: 0 })).title, dove).not.toBe('Dati in chiaro');
  expect(await inviaEGuarda(app, page, 'app-una-pagina.it/entra'), 'e parte cifrato').toBe('https://app-una-pagina.it/entra');
});

// #1308, #1809 — «Continua» chiude il segnale che l'avviso diceva, e quello solo.
test('chiuso «Dati in chiaro» con Continua l\'avviso non torna quando arriva l\'età del dominio, ma un programma partito da solo dopo avvisa come pericoloso', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await servi(app, { 'banca-giovane.it/accesso': MODULO('http://banca-giovane.it/entra') }, { eta: { 'banca-giovane.it': [3, 4000] } });
  const page = await openTab('https://banca-giovane.it/accesso');
  expect((await avvisoDi(app, 'banca-giovane.it')).title).toBe('Dati in chiaro');
  await scegli(await vistaAvviso(app), 'Continua');
  await expect.poll(async () => (await avvisoDi(app, 'banca-giovane.it', { ms: 0 })).level).toBe('safe');
  await expect.poll(() => app.evaluate(() => globalThis.__sbEta.includes('banca-giovane.it')), { timeout: 8000 }).toBe(true);
  await app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
  await aspetta(1500);
  expect((await avvisoDi(app, 'banca-giovane.it', { ms: 0 })).level).toBe('safe');

  await page.evaluate(() => { location.href = '/aggiorna.exe'; });
  const a = await avvisoDi(app, 'banca-giovane.it', { livello: 'pericoloso' });
  expect(a.level).toBe('pericoloso');
  expect(a.body).toContain('«aggiorna.exe»');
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
  const avviso = async () => { const a = (await avvisiAperti(app))[0]; return a ? `${a.level}: ${a.title}` : 'nessuno'; };
  await expect.poll(avviso, { timeout: 15_000 }).toBe('sospetto: Dati in chiaro');
  // Lo stesso «Continua» che dà la vista dell'avviso.
  await app.evaluate(({ BrowserWindow }, i) => {
    const tm = BrowserWindow.fromId(i)._filoTabs;
    tm._sbScelta(tm.tabs.find((x) => x.sbAvviso), 'continua');
  }, id);
  await expect.poll(avviso).toBe('nessuno');
  await app.evaluate(({ BrowserWindow }, i) => {
    const tab = BrowserWindow.fromId(i)._filoTabs.tabs.find((x) => /banca-incognito/.test(x.view?.webContents?.getURL?.() || ''));
    return tab.view.webContents.executeJavaScript('location.href = "/setup.exe"; true');
  }, id);
  await expect.poll(avviso, { timeout: 10_000 }).toBe('sospetto: Scaricamento partito da solo');
});
