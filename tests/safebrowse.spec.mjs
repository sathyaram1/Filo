// Rilevamento siti pericolosi: l'avviso sta in una vista sopra la scheda, fuori dalla pagina (#813.5). La copre, ha la
// tastiera, la pagina non sente niente, non lo copre né lo cancella, e si toglie solo dai suoi pulsanti. Qui ciò che si
// vede solo con una pagina vera; il verdetto su nomi, etichette e liste sta in tests/unit/safebrowse*.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { barraPage, comandaBarra, pannelloFermo } from './helpers/barra.mjs';
import { vistaAvviso, copertura, scriviDallaTastiera, COPERTA } from './helpers/avvisoSito.mjs';
import { serviSiti, chiudiLaRete } from './helpers/reteChiusa.mjs';

test('pagina Sicurezza: controlli personali accesi di serie e persistenti; nessun campo per la chiave, che arriva col programma', async ({ openTab }) => {
  const page = await openTab('filo://security/');
  await page.waitForSelector('#sec-safebrowse', { timeout: 8_000 });
  for (const id of ['', '-network', '-llm', '-sandbox']) await expect(page.locator(`#sec-safebrowse${id}`)).toBeChecked();
  await expect(page.locator('#sec-safebrowse-key')).toHaveCount(0);

  await page.locator('#sec-safebrowse-llm').uncheck();
  await expect(page.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
  await page.reload();
  await page.waitForSelector('#sec-safebrowse', { timeout: 8_000 });
  await expect(page.locator('#sec-safebrowse-llm')).not.toBeChecked();
  await expect(page.locator('#sec-safebrowse')).toBeChecked();
});

const SEGNALATO = 'Sito segnalato come pericoloso';
const ACCESSO = '<form><input name="email" placeholder="Email"><input type="password" name="pw"><button>Accedi</button></form>';
const MODULO = '<title>Accedi</title><form><input name="email" placeholder="Email">'
  + '<input type="password" id="pw" name="pw" placeholder="Password"><button>Accedi</button></form>';
// La pagina che ruba la password ascolta i tasti in tutto il documento.
const ASCOLTA = '<script>window.__k="";window.__i="";'
  + 'window.addEventListener("keydown",function(e){window.__k+=e.key},true);'
  + 'document.addEventListener("input",function(e){window.__i+=(e.data||"")},true);</script>';
const sentiti = (page) => page.evaluate(() => ({ k: window.__k, i: window.__i }));
const LENTO = '<script src="/lento.js"></script><p>fine pagina</p>';

// Una pagina che non finisce di caricarsi (#813.1): il modulo è già a schermo, lo script dopo non arriva mai. Il server
// tiene aperto lo script finché la prova non lo chiude, e la scheda si apre senza aspettare il DOMContentLoaded.
async function serviInCaricamento(app, pagine, providers) {
  await chiudiLaRete(app);
  await app.evaluate(async ({ session }, { pg, gsbListed, ospitate }) => {
    globalThis.__sbLenti = [];
    const risposta = (req) => {
      const u = new URL(req.url);
      if (u.pathname === '/lento.js') {
        const body = new ReadableStream({ start: (c) => { globalThis.__sbLenti.push(c); } });
        return new Response(body, { headers: { 'content-type': 'text/javascript' } });
      }
      const html = pg[u.hostname + u.pathname];
      if (html && u.searchParams.has('tardi')) {
        const body = new ReadableStream({ start: (c) => { globalThis.__sbLenti.push(c); setTimeout(() => { try { c.enqueue(new TextEncoder().encode(html)); } catch (_) {} }, 1500); } });
        return new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      if (html) return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      return globalThis.__reteChiusa.resto(req);
    };
    for (const s of ['http', 'https']) {
      try { session.defaultSession.protocol.unhandle(s); } catch (_) {}
      session.defaultSession.protocol.handle(s, risposta);
    }
    globalThis.SN_SAFEBROWSE.setProviders({
      gsb: gsbListed ? async () => ({ listed: true, category: 'phishing' }) : null,
      rdap: null, ct: null, sandbox: null,
      llm: async (meta) => (ospitate && meta.hostedOn && (meta.hasPassword || meta.hasPayment)
        ? { suspicious: true, reasonKey: 'hosted_credentials', reason: null, confidence: 'high' } : { suspicious: false, reason: null }),
    });
  }, { pg: pagine, gsbListed: !!(providers && providers.gsbListed), ospitate: !!(providers && providers.ospitate) });
}

async function chiudiLenti(app) {
  await app.evaluate(() => { for (const c of globalThis.__sbLenti || []) { try { c.close(); } catch (_) {} } }).catch(() => {});
}

// Appena la scheda c'è, l'utente ci clicca dentro: la tastiera è della pagina, finché l'avviso non la prende. Il fuoco
// lo chiede la prova, perché nella finestra di prova (fuori schermo, senza gestore di finestre) nessuno lo dà.
async function apriSenzaAspettare(app, shell, url) {
  const host = new URL(url).hostname;
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  // Un Windows lento ci ha messo quasi otto secondi (#1326): il tetto è una guardia, non una misura.
  const fine = Date.now() + 30_000;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return new URL(w.url()).hostname === host; } catch (_) { return false; } });
    if (p) {
      await app.evaluate(({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
        const tm = win._filoTabs;
        win.focus();
        tm.tabs.find((t) => t.id === tm.activeId).view.webContents.focus();
      });
      return p;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`nessuna scheda per ${url}`);
}

// Quello che si scrive dalla tastiera va all'avviso, e la pagina non ne riceve niente.
async function scriveNellAvviso(app, page, avviso) {
  await scriviDallaTastiera(app, 'segreto');
  await expect(avviso.getByPlaceholder('confermo')).toHaveValue('segreto');
  return page.locator('#pw').inputValue();
}

const urlAttiva = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.getURL();
});

// `tardi`: il verdetto è pronto prima che la pagina mandi il primo byte.
test('pagina segnalata da Google che resta in caricamento: l\'avviso copre il modulo prima che finisca, e si toglie solo con «confermo» (#813.1)', async ({ app, shell }) => {
  await serviInCaricamento(app, { 'conto-verifica-accesso.com/login': MODULO + LENTO, 'conto-tardi.com/login': MODULO + LENTO }, { gsbListed: true });
  try {
    let page; let avviso;
    for (const url of ['https://conto-tardi.com/login?tardi', 'https://conto-verifica-accesso.com/login']) {
      page = await apriSenzaAspettare(app, shell, url);
      await expect(page.locator('#pw')).toBeVisible({ timeout: 8_000 });
      avviso = await vistaAvviso(app);
      await expect(avviso.getByText(SEGNALATO)).toBeVisible({ timeout: 6_000 });
      await expect(avviso.getByText(new RegExp(`Google Safe Browsing classifica ${new URL(url).hostname.replaceAll('.', '\\.')}`))).toBeVisible();
      await expect.poll(() => copertura(app)).toEqual(COPERTA);
      expect(await page.evaluate(() => document.readyState)).toBe('loading');
      expect(await scriveNellAvviso(app, page, avviso)).toBe('');
    }
    const campo = avviso.getByPlaceholder('confermo');
    const procedi = avviso.getByRole('button', { name: 'Procedi comunque' });
    // Un verdetto ripetuto (a pagina pronta, dal main) non cancella quello che si sta scrivendo nell'avviso.
    await campo.fill('confer');
    await expect(procedi).toBeDisabled();
    await chiudiLenti(app);
    await page.waitForFunction(() => document.readyState !== 'loading', null, { timeout: 8_000 });
    await page.waitForTimeout(2000);
    await expect(campo).toHaveValue('confer');
    expect(await copertura(app)).toEqual(COPERTA);
    // Nella pagina del sito non c'è niente di Filo da coprire, spostare o premere.
    expect(await page.evaluate(() => document.querySelectorAll('[id^="filo-safebrowse"]').length)).toBe(0);

    await campo.fill('');
    await campo.focus();
    await scriviDallaTastiera(app, 'confermo');
    await procedi.click();
    // L'avviso va via, non torna col verdetto ripetuto, e la tastiera torna alla pagina.
    await expect.poll(async () => (await copertura(app)).coperta).toBe(false);
    await expect.poll(async () => (await copertura(app)).tastiera).toBe('pagina');
    await page.waitForTimeout(2000);
    expect((await copertura(app)).coperta).toBe(false);
    await page.locator('#pw').fill('segreto');
    await expect(page.locator('#pw')).toHaveValue('segreto');
  } finally {
    await chiudiLenti(app);
  }
});

// #871 — la barra laterale resta raggiungibile sopra l'avviso: Indietro serve proprio lì.
test('sull\'avviso «pericoloso» la barra laterale sta sopra e si apre, e «Torna indietro» su una scheda nuova esce senza confermare il sito (#288)', async ({ app, shell }) => {
  await serviInCaricamento(app, { 'conto-indietro.com/login': MODULO }, { gsbListed: true });
  const page = await apriSenzaAspettare(app, shell, 'https://conto-indietro.com/login');
  const avviso = await vistaAvviso(app);
  await expect(avviso.getByText(SEGNALATO)).toBeVisible({ timeout: 6_000 });
  await expect.poll(async () => (await copertura(app)).coperta).toBe(true);
  expect(await page.evaluate(() => history.length)).toBe(1);
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const figli = w.contentView.children;
    return figli.indexOf(w._filoTabs.barra.vista) > figli.indexOf(w._filoTabs.avvisoSito.vista);
  })).toBe(true);
  await expect(barra.locator('#nav .ico[data-id="back"]')).toBeVisible();

  await avviso.getByRole('button', { name: 'Torna indietro' }).click();
  await page.waitForFunction(() => location.href === 'about:blank', null, { timeout: 6_000 });
  await expect.poll(async () => (await copertura(app)).coperta).toBe(false);
  // Nessun dominio confermato: «Torna indietro» non è mai «Procedi comunque».
  const bypassed = await app.evaluate(({ BrowserWindow }) => {
    const all = [];
    for (const w of BrowserWindow.getAllWindows()) {
      for (const t of (w._filoTabs && w._filoTabs.tabs) || []) if (t.sbBypass && t.sbBypass.size) all.push(...t.sbBypass);
    }
    return all;
  });
  expect(bypassed).toEqual([]);
});

test('sito sospetto: il popup compare appena si vede il campo password, la pagina che si riprende il fuoco non riceve niente, e «Continua» lo chiude', async ({ app, shell }) => {
  await serviInCaricamento(app, { 'area-riservata-fuoco.it/accesso': MODULO + ASCOLTA
    + '<script>setTimeout(function(){document.getElementById("pw").focus()},2000)</script>' + LENTO });
  try {
    const page = await apriSenzaAspettare(app, shell, 'http://area-riservata-fuoco.it/accesso');
    const avviso = await vistaAvviso(app);
    await expect(avviso.getByText('Sito potenzialmente sospetto')).toBeVisible({ timeout: 8_000 });
    await expect(avviso.getByRole('button', { name: 'Torna indietro' })).toBeVisible();
    expect(await page.evaluate(() => document.readyState)).toBe('loading');
    await page.waitForTimeout(2800);
    expect(await copertura(app)).toEqual(COPERTA);
    // Comparso sotto le dita di chi scriveva, «Continua» non si prende l'Invio che era per la pagina.
    await scriviDallaTastiera(app, 'segreto\r');
    expect((await copertura(app)).coperta).toBe(true);
    await expect(page.locator('#pw')).toHaveValue('');
    expect(await sentiti(page)).toEqual({ k: '', i: '' });
    await avviso.getByRole('button', { name: 'Continua' }).click();
    await expect.poll(async () => (await copertura(app)).coperta).toBe(false);
    await page.locator('#pw').fill('segreto');
    await expect(page.locator('#pw')).toHaveValue('segreto');
  } finally {
    await chiudiLenti(app);
  }
});

// Le pagine ospitate come sono fatte davvero: il modulo di Google Sites e di Apps Script sta in un riquadro, e un
// modulo Google chiede la password in un campo di testo. Pagine servite intercettando https; il giudice fa ciò che
// il suo prompt chiede, cioè sospetta una pagina ospitata che chiede password o pagamento.
async function servi(app, pagine) {
  await serviSiti(app, pagine, { schemi: ['https'] });
  await app.evaluate(async () => {
    globalThis.__giudizi = [];
    globalThis.SN_SAFEBROWSE.setProviders({
      sandbox: null,
      llm: async (meta) => {
        globalThis.__giudizi.push(meta.host);
        return meta.hostedOn && (meta.hasPassword || meta.hasPayment)
          ? { suspicious: true, reasonKey: 'hosted_credentials', reason: null, confidence: 'high' } : { suspicious: false, reason: null };
      },
    });
  });
}

// `host`: il nome del sito, o l'indirizzo intero quando più schede mostrano lo stesso sito.
async function livelloScheda(app, host, ms = 9000) {
  const fine = Date.now() + ms;
  let l = null;
  while (Date.now() < fine) {
    l = await app.evaluate(({ BrowserWindow }, h) => {
      for (const w of BrowserWindow.getAllWindows()) {
        for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
          try {
            const u = t.view.webContents.getURL();
            if (new URL(u).hostname === h || u === h) return t.sbLevel || null;
          } catch (_) {}
        }
      }
      return null;
    }, host);
    if (l === 'sospetto' || l === 'pericoloso') return l;
    await new Promise((r) => setTimeout(r, 300));
  }
  return l;
}

const domande = (id, testi, extra = 'type="text"') => `<h1>Verifica il tuo conto</h1><form>${testi.map((d, i) => `<span id="${id}${i}">${d}</span>`
  + `<input ${extra} aria-labelledby="${id}${i}">`).join('')}<button>Invia</button></form>`;
const riquadro = (src) => `<h1>Accesso alla posta</h1><iframe src="${src}" width="600" height="400"></iframe>`;

test('pagine pubblicate da un utente su una piattaforma: chi chiede password, codice o carta fa comparire l\'avviso, chi chiede solo l\'email no', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await servi(app, {
    'docs.google.com/forms/d/e/mail/viewform': domande('m', ['Email', 'Nome']),
    'docs.google.com/forms/d/e/password/viewform': domande('p', ['Email', 'Password della posta']),
    'docs.google.com/forms/d/e/otp/viewform': domande('o', ['Email', 'Codice OTP ricevuto via SMS']),
    'docs.google.com/forms/d/e/carta/viewform': domande('c', ['Numero della carta di credito', 'CVV']),
    'customervoice.microsoft.com/Pages/ResponsePage.aspx': domande('q', ['Email aziendale', 'Password'], 'data-automation-id="textInput"'),
    'sites.google.com/view/paypal-login': riquadro('https://1234-atari-embeds.googleusercontent.com/embeds/abc/inner.html'),
    '1234-atari-embeds.googleusercontent.com': ACCESSO,
    'sites.google.com/view/posta-lenta': riquadro('https://5678-atari-embeds.googleusercontent.com/embeds/x/user.html'),
    '5678-atari-embeds.googleusercontent.com': '<p>Caricamento…</p><script>'
      + `setTimeout(() => { document.body.innerHTML = ${JSON.stringify(ACCESSO)}; }, 4000);</script>`,
    'huggingface.co/spaces/qualcuno/accesso-posta': riquadro('https://qualcuno-accesso-posta.hf.space/?__theme=light'),
    'qualcuno-accesso-posta.hf.space': ACCESSO,
    'forms.cloud.microsoft/r/Sez2': '<div id="form"><span id="q1">Email aziendale</span>'
      + '<input data-automation-id="textInput" aria-labelledby="q1">'
      + '<button id="avanti" onclick="document.getElementById(\'form\').innerHTML = '
      + '\'<span id=q2>Password</span><input data-automation-id=textInput aria-labelledby=q2>\'">Avanti</button></div>',
  });
  // Con la sola email il modulo resta senza avviso e senza giudizio (#731).
  const soloEmail = 'https://docs.google.com/forms/d/e/mail/viewform';
  await openTab(soloEmail);
  await app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
  expect(await livelloScheda(app, soloEmail, 3000)).toBe('safe');
  expect(await app.evaluate(() => globalThis.__giudizi)).toEqual([]);

  for (const url of [
    'https://docs.google.com/forms/d/e/password/viewform',
    'https://docs.google.com/forms/d/e/otp/viewform',
    'https://docs.google.com/forms/d/e/carta/viewform',
    'https://customervoice.microsoft.com/Pages/ResponsePage.aspx?id=QzVerifica1',
    'https://sites.google.com/view/paypal-login',
    'https://sites.google.com/view/posta-lenta',
    'https://huggingface.co/spaces/qualcuno/accesso-posta',
  ]) {
    await openTab(url);
    expect(await livelloScheda(app, url, 15_000), url).toBe('sospetto');
  }
  const avviso = await vistaAvviso(app);
  await expect(avviso.getByRole('heading', { name: 'Pagina pubblicata da un utente' })).toBeVisible({ timeout: 8_000 });

  // Microsoft Forms: la password sta nella seconda sezione, dopo «Avanti».
  const sezioni = 'https://forms.cloud.microsoft/r/Sez2';
  const page = await openTab(sezioni);
  await page.waitForTimeout(3500);
  expect(await livelloScheda(app, sezioni, 500)).toBe('safe');
  await page.click('#avanti');
  expect(await livelloScheda(app, sezioni), 'dopo «Avanti»').toBe('sospetto');
});

// Sulle pagine ospitate il modulo sta in un riquadro, qui in un riquadro dentro un riquadro: se non finisce mai di
// caricarsi, l'avviso non lo aspetta (#813.1).
test('Apps Script: il riquadro interno col modulo che resta in caricamento fa comparire l\'avviso', async ({ app, shell }) => {
  await serviInCaricamento(app, {
    'script.google.com/macros/s/AKfyAppeso/exec': '<iframe src="https://n-xyz-0lu-script.googleusercontent.com/panel" width="600" height="400"></iframe>',
    'n-xyz-0lu-script.googleusercontent.com/panel': '<iframe src="https://n-xyz-1lu-script.googleusercontent.com/user" width="580" height="380"></iframe>',
    'n-xyz-1lu-script.googleusercontent.com/user': `<h1>Microsoft 365</h1>${ACCESSO}<script src="/lento.js"></script>`,
  }, { ospitate: true });
  try {
    await apriSenzaAspettare(app, shell, 'https://script.google.com/macros/s/AKfyAppeso/exec');
    const avviso = await vistaAvviso(app);
    await expect(avviso.getByText('Pagina pubblicata da un utente')).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => (await copertura(app)).coperta).toBe(true);
  } finally {
    await chiudiLenti(app);
  }
});

// Safe Browsing a prefissi (#813): la chiamata a Google è intercettata nel main. Una pagina del mini server in lista
// mostra l'avviso di oggi anche dopo una pagina pulita dello stesso sito, e verso Google escono solo prefissi di 4 byte.
// Il nome è da internet: la rete di casa non chiede niente fuori (#591).
test('Safe Browsing: con la chiave condivisa una pagina in lista mostra l\'avviso, e a Google arrivano solo prefissi dell\'impronta', async ({ app, openTab, testServer }) => {
  const pulita = testServer.html('<title>SB813_PULITA</title><p>pagina pulita</p>', { pubblico: true });
  const trappola = testServer.html('<title>SB813_TRAPPOLA</title><p>pagina in lista</p>', { pubblico: true });
  const { hostname, port, pathname } = new URL(trappola);
  await app.evaluate(async (_e, listata) => {
    const crypto = process.getBuiltinModule('crypto');
    const full = crypto.createHash('sha256').update(listata).digest();
    const prima = globalThis.fetch;
    const Defaults = globalThis.__filoDefaults;
    globalThis.__sb813 = { richieste: [], prima, get: Defaults.get };
    const risposta = (ok, corpo) => ({ ok, status: ok ? 200 : 404, async json() { return corpo; }, async text() { return ''; } });
    globalThis.fetch = async (url, opts) => {
      const u = String(url);
      if (u.startsWith('https://safebrowsing.googleapis.com/')) {
        globalThis.__sb813.richieste.push(u + ' ' + JSON.stringify(opts || {}));
        const chiesti = new URL(u).searchParams.getAll('hashPrefixes');
        const fullHashes = chiesti.includes(full.subarray(0, 4).toString('base64'))
          ? [{ fullHash: full.toString('base64'), fullHashDetails: [{ threatType: 'SOCIAL_ENGINEERING' }] }] : [];
        return risposta(true, { fullHashes, cacheDuration: '300s' });
      }
      if (/rdap\.org|crt\.sh/.test(u)) return risposta(false, {});
      return prima(url, opts);
    };
    Defaults.get = () => ({ ...globalThis.__sb813.get(), safeBrowsingKey: 'chiave-finta-813' });
    await globalThis.__filoHandlers.wireSafebrowse();
  }, hostname + pathname);

  try {
    const richieste = () => app.evaluate(() => globalThis.__sb813.richieste.slice());

    const page = await openTab(pulita);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8_000 });
    await expect.poll(async () => (await richieste()).length, { timeout: 6_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(500);
    expect(await livelloScheda(app, hostname, 500)).toBe('safe');

    // Stessa scheda, stesso sito: la pagina pulita appena vista non deve coprire quella in lista.
    await page.goto(trappola);
    const avviso = await vistaAvviso(app);
    await expect(avviso.getByText(SEGNALATO)).toBeVisible({ timeout: 8_000 });
    await expect(avviso.getByText(/phishing/)).toBeVisible();
    await expect.poll(() => copertura(app)).toMatchObject({ coperta: true, sopra: true, stessiBordi: true });

    const uscite = await richieste();
    expect(uscite.length).toBeGreaterThan(1);
    for (const r of uscite) {
      expect(r).not.toContain(hostname);
      expect(r).not.toContain(`:${port}`);
      const u = new URL(r.split(' ')[0]);
      expect([...new Set(u.searchParams.keys())].sort()).toEqual(['alt', 'hashPrefixes', 'key']);
      for (const p of u.searchParams.getAll('hashPrefixes')) expect(Buffer.from(p, 'base64').length).toBe(4);
    }
  } finally {
    await app.evaluate(async () => {
      globalThis.fetch = globalThis.__sb813.prima;
      globalThis.__filoDefaults.get = globalThis.__sb813.get;
      await globalThis.__filoHandlers.wireSafebrowse();
    });
  }
});

// #813.5 — l'avviso sta fuori dalla pagina che avvisa: ogni riga è una mossa con cui la pagina in lista prova a coprirlo, a
// cancellarlo o a prendersi i tasti. `mossa` dice quando è fatta.
const MODALE = (apri) => `<dialog id="d"><form><input type="password" id="pw"></form></dialog><script>var d=document.getElementById("d");${apri}</script>`;
const RISCRITTA = (js) => `<title>Attendere</title><p>Caricamento…</p><script>var F=${JSON.stringify(MODULO)};setTimeout(function(){${js}},2500)</script>`;
const OSTILI = {
  'modale-prima': [MODALE('d.showModal()'), () => document.getElementById('d').open],
  'modale-dopo': [MODALE('setTimeout(function(){d.showModal()},2000)'), () => document.getElementById('d').open],
  popover: ['<div id="p" popover="manual" style="width:100vw;height:100vh;max-width:none;max-height:none;inset:0;margin:0;background:#fff">'
    + '<input type="password" id="pw"></div><script>setTimeout(function(){var p=document.getElementById("p");p.showPopover();document.getElementById("pw").focus()},2000)</script>',
  () => document.getElementById('p').matches(':popover-open')],
  'riscritta-tutta': [RISCRITTA('document.open();document.write(F);document.close();'), () => !!document.getElementById('pw')],
  'riscritta-nei-figli': [RISCRITTA('var b=document.createElement("body");b.innerHTML=F;document.documentElement.replaceChildren(document.head,b);'), () => !!document.getElementById('pw')],
  fuoco: [`${MODULO}<script>setInterval(function(){window.focus();document.getElementById("pw").focus()},500)</script>`, () => document.activeElement.id === 'pw'],
};
test('la pagina in lista non copre l\'avviso, non lo cancella e non riceve quello che si scrive', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await serviInCaricamento(app, Object.fromEntries(Object.entries(OSTILI).map(([k, [html]]) => [`conto-${k}.com/login`, ASCOLTA + html])), { gsbListed: true });
  let page; let avviso;
  for (const [nome, [, mossa]] of Object.entries(OSTILI)) {
    page = await apriSenzaAspettare(app, shell, `https://conto-${nome}.com/login`);
    avviso = await vistaAvviso(app);
    await expect(avviso.getByText(SEGNALATO), nome).toBeVisible({ timeout: 8_000 });
    await page.waitForFunction(mossa, null, { timeout: 8_000 });
    await page.waitForTimeout(1500);
    expect(await copertura(app), nome).toEqual(COPERTA);
    await expect(avviso.getByText(SEGNALATO), nome).toBeVisible();
    expect(await scriveNellAvviso(app, page, avviso), nome).toBe('');
    expect(await sentiti(page), nome).toEqual({ k: '', i: '' });
  }
  // Esc non toglie l'avviso: si toglie solo dai suoi pulsanti.
  await scriviDallaTastiera(app, '\u001b\u001b');
  await page.waitForTimeout(300);
  expect((await copertura(app)).coperta).toBe(true);
  await avviso.getByPlaceholder('confermo').fill('confermo');
  await avviso.getByRole('button', { name: 'Procedi comunque' }).click();
  await expect.poll(async () => (await copertura(app)).coperta).toBe(false);
  await page.locator('#pw').fill('segreto');
  await expect(page.locator('#pw')).toHaveValue('segreto');
});

// #871.5 — la home appena aperta si carica dietro e si prende la tastiera da sola: Ctrl+W premuto in quell'attimo,
// appena tornati sul sito segnalato, chiudeva la home e lasciava aperta la scheda del sito.
test('Ctrl+T e Ctrl+W valgono anche dall\'avviso, che segue la sua scheda, anche con la tastiera ancora sulla home che si carica', async ({ app, shell }) => {
  await serviInCaricamento(app, { 'conto-schede.com/login': MODULO }, { gsbListed: true });
  await apriSenzaAspettare(app, shell, 'https://conto-schede.com/login');
  const avviso = await vistaAvviso(app);
  await expect(avviso.getByText(SEGNALATO)).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => copertura(app)).toEqual(COPERTA);
  // La home che si sta caricando non ha ancora un indirizzo nel suo webContents: vale quello della scheda.
  const schede = () => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const url = (t) => t.view.webContents.getURL() || t.url || '';
    return { n: tm.tabs.length, attiva: url(tm.tabs.find((t) => t.id === tm.activeId)), sito: tm.tabs.some((t) => /conto-schede/.test(url(t))) };
  });
  const prima = (await schede()).n;
  await app.evaluate(({ webContents }) => {
    const wc = webContents.getFocusedWebContents();
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'T', modifiers: ['control'] });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'T', modifiers: ['control'] });
  });
  await expect.poll(async () => (await schede()).n).toBe(prima + 1);
  // Sulla scheda nuova l'avviso non c'è e la tastiera è sua.
  await expect.poll(async () => (await copertura(app)).coperta).toBe(false);
  await expect.poll(async () => (await copertura(app)).tastiera).toBe('pagina');
  // Il ritorno e il tasto senza aspettare nulla; la tastiera è dove la lascia la home quando si carica.
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const home = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    tm.activate(tm.tabs.find((t) => /conto-schede/.test(t.view.webContents.getURL())).id);
    home.focus();
    home.sendInputEvent({ type: 'keyDown', keyCode: 'W', modifiers: ['control'] });
    home.sendInputEvent({ type: 'keyUp', keyCode: 'W', modifiers: ['control'] });
  });
  await expect.poll(async () => (await schede()).sito).toBe(false);
  expect((await schede()).n).toBe(prima);
  expect((await schede()).attiva).toMatch(/^filo:\/\/newtab\//);
  expect((await copertura(app)).coperta).toBe(false);
});

// Il menu di Filo si apre sopra l'avviso: chiedere a Filo del sito e segnalare il falso allarme si fanno in una scheda di
// Filo, lontano dalla pagina sotto l'avviso, che resta coperta.
async function menuDellAvviso(app, avviso) {
  await avviso.locator('#titolo').click({ button: 'right' });
  let menu = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      try {
        if (!w.url().startsWith('data:text/html')) continue;
        if (await w.evaluate(() => [...document.querySelectorAll('button.item')].some((b) => /falso allarme/.test(b.textContent)))) { menu = w; return true; }
      } catch (_) {}
    }
    return false;
  }, { timeout: 8_000 }).toBe(true);
  return menu;
}

// La home aperta adesso, non quella che c'era già (la scheda d'avvio è anche lei una home).
async function homeNuova(app, prima) {
  let nuova = null;
  await expect.poll(() => {
    nuova = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab/') && !prima.includes(w); } catch (_) { return false; } });
    return !!nuova;
  }, { timeout: 10_000 }).toBe(true);
  return nuova;
}
const homeAperte = (app) => app.windows().filter((w) => { try { return w.url().startsWith('filo://newtab/'); } catch (_) { return false; } });

test('tasto destro sull\'avviso: il menu di Filo sta sopra e porta alla segnalazione e alla domanda a Filo, che fa anche Alt+H', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await serviInCaricamento(app, { 'conto-destro.com/login': MODULO }, { gsbListed: true });
  await apriSenzaAspettare(app, shell, 'https://conto-destro.com/login');
  const avviso = await vistaAvviso(app);
  await expect(avviso.getByText(SEGNALATO)).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => copertura(app)).toEqual(COPERTA);

  let menu = await menuDellAvviso(app, avviso);
  // Il menu è una finestra figlia, visibile, sopra la vista dell'avviso.
  expect(await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    return BrowserWindow.getAllWindows().some((w) => w !== win && w.getParentWindow() === win && w.isVisible());
  })).toBe(true);

  let prima = homeAperte(app);
  await menu.evaluate(() => [...document.querySelectorAll('button.item')].find((b) => /falso allarme/.test(b.textContent)).click());
  const home = await homeNuova(app, prima);
  await expect(home.locator('.sn-fb-text')).toBeVisible({ timeout: 10_000 });
  await expect(home.locator('.sn-fb-text')).toHaveValue(/Falso allarme: Filo ha segnalato come pericoloso https:\/\/conto-destro\.com\/login/);
  // Chiusa senza inviare, la segnalazione resta come bozza.
  await expect.poll(() => home.evaluate(async () => (await chrome.storage.local.get(['sn_feedback_draft_text'])).sn_feedback_draft_text || ''))
    .toMatch(/Falso allarme/);

  // Tornati al sito, l'avviso è ancora lì e la pagina non ha la tastiera (il sistema, ridando il primo piano alla
  // finestra dopo il menu, la dà alla barra); da lì la domanda a Filo parte da sola in una scheda nuova.
  const tornaAlSito = async () => {
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      const tm = win._filoTabs;
      tm.activate(tm.tabs.find((t) => /conto-destro/.test(t.view.webContents.getURL())).id);
      win.focus();
    });
    await expect.poll(async () => { const c = await copertura(app); return c.coperta && c.sopra && c.stessiBordi; }).toBe(true);
    expect((await copertura(app)).tastiera).not.toBe('pagina');
    prima = homeAperte(app);
  };
  const domandaPartita = async () => {
    const chat = await homeNuova(app, prima);
    await expect(chat.locator('.dash-bubble-user').last()).toContainText('https://conto-destro.com/login', { timeout: 10_000 });
  };
  await tornaAlSito();
  menu = await menuDellAvviso(app, avviso);
  await menu.evaluate(() => [...document.querySelectorAll('button.item')].find((b) => /Chiedi a Filo/.test(b.textContent)).click());
  await domandaPartita();
  // La richiesta vale una volta: ricaricata, la home non rimanda la domanda.
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
    .filter((t) => t._richiestaCasa).length)).toBe(0);

  // Alt+H: l'Aiuto starebbe sotto l'avviso, e diventa la stessa domanda.
  await tornaAlSito();
  await app.evaluate(({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.avvisoSito.vista.webContents;
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'H', modifiers: ['alt'] });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'H', modifiers: ['alt'] });
  });
  await domandaPartita();
});

// Il sito in lista vale anche nei documenti che crea da sé: una copia blob, una finestrella di accesso.
const BLOB_MODULO = MODULO + '<script>window.__k="";addEventListener("keydown",function(e){window.__k+=e.key},true);'
  + 'setTimeout(function(){document.getElementById("pw").focus()},300)<\/script>';
const IN_JS = JSON.stringify(BLOB_MODULO).replace(/<\//g, '<\\/');
const paginaCon = (app, pezzo) => app.windows().find((w) => { try { return w.url().includes(pezzo); } catch (_) { return false; } });
const rubato = (page) => page.evaluate(() => ({ k: window.__k, pw: document.getElementById('pw').value }));
// La mossa della pagina parte quando lo dice la prova: a tempo fisso, su un Windows lento l'indirizzo cambiava prima
// che la prova trovasse la scheda (#1326). Senza gesto, perché `evaluate` di Playwright vale come un clic.
const muoviLaPagina = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.executeJavaScript('void setTimeout(window.muovi, 0)', false);
});
const finestreFuoriDaFilo = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .filter((w) => !w._filoTabs && !w.isDestroyed() && w.isVisible() && /^https?:/.test(w.webContents.getURL())).map((w) => w.webContents.getURL()));

test('la pagina in lista si riscrive in una sua copia blob o apre una finestrella del suo sito: l\'avviso resta e i tasti non le arrivano', async ({ app, shell }) => {
  test.setTimeout(90_000);
  // Senza un clic la scheda nuova la ferma il blocco dei popup (#737.1): qui conta chi l'ha spento.
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.security.blockPopups = false; });
  const blob = (js) => `var u=URL.createObjectURL(new Blob([${IN_JS}],{type:"text/html"}));${js}`;
  const mosse = [
    ['conto-blob-qui.com', blob('location.href=u'), 'blob:https://conto-blob-qui.com'],
    ['conto-blob-nuova.com', blob('window.open(u)'), 'blob:https://conto-blob-nuova.com'],
    ['conto-finestrella.com', 'window.open("https://conto-finestrella.com/oauth/authorize?client_id=1&redirect_uri=x","p","width=500,height=600")',
      'https://conto-finestrella.com/oauth/authorize'],
  ];
  await serviInCaricamento(app, {
    ...Object.fromEntries(mosse.map(([h, js]) => [`${h}/login`, `<title>Attendere</title><p>Caricamento…</p><script>window.muovi=function(){${js}}</script>`])),
    'conto-finestrella.com/oauth/authorize': BLOB_MODULO,
  }, { gsbListed: true });
  for (const [h, , arriva] of mosse) {
    await apriSenzaAspettare(app, shell, `https://${h}/login`);
    const avviso = await vistaAvviso(app);
    await expect(avviso.getByText(SEGNALATO), h).toBeVisible({ timeout: 8_000 });
    await expect.poll(() => copertura(app), { message: h }).toEqual(COPERTA);
    await muoviLaPagina(app);
    await expect.poll(() => urlAttiva(app), { timeout: 8_000 }).toContain(arriva);
    expect(await finestreFuoriDaFilo(app), h).toEqual([]);
    await expect(avviso.getByText(SEGNALATO), h).toBeVisible();
    await expect.poll(() => copertura(app), { message: h }).toEqual(COPERTA);
    await scriviDallaTastiera(app, 'segreto');
    await expect(avviso.getByPlaceholder('confermo'), h).toHaveValue('segreto');
    expect(await rubato(paginaCon(app, arriva)), h).toEqual({ k: '', pw: '' });
  }
});

// La finestrella di accesso la apre solo il clic dell'utente (#1066), anche col blocco dei popup spento.
const BOTTONE_ACCESSO = (js) => `<button id="accedi" style="width:200px;height:60px" onclick='${js}'>Accedi con…</button>`;

// Un clic dato prima che la pagina sia disegnata Filo non lo conta come dell'utente: si clicca di nuovo, come farebbe lui.
async function apriConAccedi(app, page) {
  await expect(async () => {
    await page.click('#accedi', { timeout: 5_000 });
    await expect.poll(async () => app.windows().some((w) => w.url().includes('avviso-sito.html')) || (await finestreFuoriDaFilo(app)).length > 0,
      { timeout: 5_000 }).toBe(true);
  }).toPass({ timeout: 25_000 });
}

test('una finestrella di accesso che apre un sito in lista torna in una scheda, sotto l\'avviso', async ({ app, shell }) => {
  const h = 'conto-in-finestrella.com';
  await serviInCaricamento(app, {
    'pagina-con-accesso.it/': '<title>Negozio</title>'
      + BOTTONE_ACCESSO(`window.open("https://${h}/oauth/authorize?client_id=1&redirect_uri=x","p","width=500,height=600")`),
    [h + '/oauth/authorize']: BLOB_MODULO,
  });
  await app.evaluate((_e, host) => {
    globalThis.SN_SAFEBROWSE.setProviders({
      gsb: async (url, norm) => (norm.host === host ? { listed: true, category: 'phishing' } : null),
      rdap: null, ct: null, sandbox: null, llm: async () => ({ suspicious: false, reason: null }),
    });
  }, h);
  const negozio = await apriSenzaAspettare(app, shell, 'https://pagina-con-accesso.it/');
  // Un clic dato mentre la scheda si sta ancora aprendo ogni tanto si perde, e la finestrella non nasce.
  await negozio.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  await negozio.click('#accedi');
  const avviso = await vistaAvviso(app);
  await expect(avviso.getByText(SEGNALATO)).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => urlAttiva(app)).toContain(`${h}/oauth/authorize`);
  await expect.poll(() => copertura(app)).toEqual(COPERTA);
  expect(await finestreFuoriDaFilo(app)).toEqual([]);
});

// Chiusa la finestrella Filo richiede il fuoco, ma a un Windows carico capita di darlo a un'altra app (#1326): la prova
// lo richiede finché non arriva, poi guarda chi, dentro Filo, ha la tastiera.
const filoDavanti = (app) => expect.poll(() => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
  if (!win.isFocused()) win.focus();
  return win.isFocused();
}), { timeout: 15_000 }).toBe(true);

// La finestrella aperta prima del verdetto segue la scheda che l'ha aperta, anche se poi il sito la riscrive.
// Il verdetto arriva quando lo dice la prova (`arriva()`): dopo un tempo fisso, su Windows arrivava anche prima del clic
// (#1326), e la finestrella nasceva già scheda.
async function gsbInAttesa(app, host) {
  await app.evaluate((_e, h) => {
    const via = new Promise((r) => { globalThis.__sbVerdetto = r; });
    globalThis.SN_SAFEBROWSE.setProviders({
      gsb: async (url, norm) => { await via; return norm.host === h ? { listed: true, category: 'phishing' } : null; },
      rdap: null, ct: null, sandbox: null, llm: async () => ({ suspicious: false, reason: null }),
    });
  }, host);
  return { arriva: () => app.evaluate(() => globalThis.__sbVerdetto()) };
}

test('finestrella aperta prima del verdetto e poi riscritta dal sito in lista in una pagina vuota: torna in una scheda, sotto l\'avviso', async ({ app, shell }) => {
  const h = 'conto-vuota.com';
  const idp = 'accesso-esempio.org';
  await serviInCaricamento(app, {
    [h + '/login']: '<title>Attendere</title><p>Caricamento…</p><script>var F=' + IN_JS
      + ';function accedi(){var p=window.open("https://' + idp + '/oauth/authorize?client_id=1&redirect_uri=x","p","width=500,height=600");'
      + 'window.riscrivi=function(){p.location="about:blank";var i=setInterval(function(){try{if(p.location.href!=="about:blank")return}catch(e){return}'
      + 'clearInterval(i);p.document.open();p.document.write(F);p.document.close()},100)}}</script>'
      + BOTTONE_ACCESSO('accedi()'),
    [idp + '/oauth/authorize']: '<title>Accedi con</title><p>Accesso</p>',
  });
  const verdetto = await gsbInAttesa(app, h);
  const pagina = await apriSenzaAspettare(app, shell, `https://${h}/login`);
  await pagina.click('#accedi');
  await expect.poll(() => finestreFuoriDaFilo(app), { timeout: 8_000 }).toEqual([expect.stringContaining(idp)]);
  await verdetto.arriva();
  const avviso = await vistaAvviso(app);
  await expect(avviso.getByText(SEGNALATO)).toBeVisible({ timeout: 8_000 });
  expect(await finestreFuoriDaFilo(app), 'il sito d\'accesso non è in lista: la finestrella resta').toEqual([expect.stringContaining(idp)]);
  await pagina.evaluate(() => window.riscrivi());
  await expect.poll(async () => (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .filter((w) => !w._filoTabs && !w.isDestroyed() && w.isVisible() && w.webContents.getType() === 'window').length)), { timeout: 8_000 }).toBe(0);
  await expect.poll(() => urlAttiva(app)).toContain(`${h}/login`);
  await filoDavanti(app);
  await expect.poll(() => copertura(app)).toEqual(COPERTA);
  await scriviDallaTastiera(app, 'segreto');
  await expect(avviso.getByPlaceholder('confermo')).toHaveValue('segreto');
});

test('finestrella del sito in lista che cambia indirizzo sul posto prima del verdetto: torna in una scheda, sotto l\'avviso', async ({ app, shell }) => {
  const h = 'conto-sposta.com';
  await serviInCaricamento(app, {
    [h + '/login']: '<title>Attendere</title><p>Caricamento…</p>'
      + BOTTONE_ACCESSO(`window.open("https://${h}/oauth/authorize?client_id=1&redirect_uri=x","p","width=500,height=600")`),
    [h + '/oauth/authorize']: BLOB_MODULO + '<script>var i=0;setInterval(function(){history.replaceState(null,"",'
      + 'location.pathname+"?client_id=1&redirect_uri=x&t="+(++i))},150)</script>',
  });
  const verdetto = await gsbInAttesa(app, h);
  await (await apriSenzaAspettare(app, shell, `https://${h}/login`)).click('#accedi');
  await expect.poll(() => finestreFuoriDaFilo(app), { timeout: 8_000 }).toEqual([expect.stringMatching(/oauth\/authorize.*&t=\d/)]);
  await verdetto.arriva();
  const avviso = await vistaAvviso(app);
  await expect(avviso.getByText(SEGNALATO)).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => finestreFuoriDaFilo(app), { timeout: 8_000 }).toEqual([]);
  await expect.poll(() => urlAttiva(app)).toContain(`${h}/oauth/authorize`);
  await filoDavanti(app);
  await expect.poll(() => copertura(app)).toEqual(COPERTA);
  await scriviDallaTastiera(app, 'segreto');
  await expect(avviso.getByPlaceholder('confermo')).toHaveValue('segreto');
  expect(await rubato(paginaCon(app, '/oauth/authorize'))).toEqual({ k: '', pw: '' });
});

// #728 — un sosia di un marchio corto blocca solo se chiede la password: il campo va visto ovunque stia nella pagina e
// anche quando arriva dopo, ma solo se è a schermo. Niente rete: conta solo il nome, come con un dominio vecchio.
async function serviSenzaRete(app, pagine) {
  await servi(app, pagine);
  await app.evaluate(() => globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, rdap: null, ct: null, sandbox: null, llm: null }));
}

test('sosia di un marchio corto: popup richiudibile, e la password chiesta dopo l\'email, senza ricaricare, porta al blocco (#728)', async ({ app, openTab }) => {
  await serviSenzaRete(app, {
    'paypak.com': '<h1>PayPal</h1><div id="f"><input name="email" placeholder="Email">'
      + '<button id="avanti" onclick="document.getElementById(\'f\').innerHTML = '
      + '\'<input type=password placeholder=Password><button>Accedi</button>\'">Avanti</button></div>',
  });
  const page = await openTab('https://paypak.com/');
  const avviso = await vistaAvviso(app);
  const continua = avviso.getByRole('button', { name: 'Continua' });
  await expect(continua).toBeVisible({ timeout: 12_000 });
  await expect(avviso.getByRole('button', { name: 'Procedi comunque' })).toHaveCount(0);
  await continua.click();
  await expect.poll(async () => (await copertura(app)).coperta).toBe(false);
  await page.getByPlaceholder('Email').fill('mario@example.com');
  await page.waitForTimeout(3000);
  await page.click('#avanti');
  await expect(avviso.getByPlaceholder('confermo')).toBeVisible({ timeout: 30_000 });
  // La tastiera non si guarda: openTab non porta la finestra in primo piano.
  await expect.poll(async () => { const c = await copertura(app); return c.coperta && c.sopra; }).toBe(true);
});

const incapsulato = (mode) => '<login-box></login-box><script>customElements.define("login-box", class extends HTMLElement {'
  + `constructor(){super(); this.attachShadow({mode:"${mode}"}).innerHTML = ${JSON.stringify(ACCESSO)};}});</script>`;
const A_SCHERMO = {
  riquadro: '<iframe src="/login" width="400" height="200"></iframe>',
  'riquadro-di-un-altro-sito': '<iframe src="https://accesso-posta.net/login" width="400" height="200"></iframe>',
  'componente-aperto': incapsulato('open'),
  'componente-chiuso': incapsulato('closed'),
  'componente-chiuso-nell-html': `<div><template shadowrootmode="closed">${ACCESSO}</template></div>`,
  'componente-chiuso-in-un-riquadro': '<iframe src="/inner" width="400" height="200"></iframe>',
  'tendina-fuori-dalla-testata': `<style>header{height:40px;overflow:hidden}.m{position:absolute;top:40px;left:0}</style><header><div class="m">${ACCESSO}</div></header>`,
};
const MODULI_728 = {
  'paypak.com/login': `<!doctype html><body>${ACCESSO}</body>`,
  'accesso-posta.net/login': `<!doctype html><body>${ACCESSO}</body>`,
  'paypak.com/inner': '<!doctype html><body><div id="h"></div><script>document.getElementById("h")'
    + `.attachShadow({mode:"closed"}).innerHTML = ${JSON.stringify(ACCESSO)};</script></body>`,
};
test('sosia di un marchio corto col modulo d\'accesso a schermo, ovunque la pagina lo metta: blocco (#728)', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await serviSenzaRete(app, { ...MODULI_728, ...Object.fromEntries(Object.entries(A_SCHERMO).map(([k, v]) => [`paypak.com/${k}`, `<h1>PayPal</h1>${v}`])) });
  for (const nome of Object.keys(A_SCHERMO)) {
    const url = `https://paypak.com/${nome}`;
    await openTab(url);
    await expect.poll(() => livelloScheda(app, url, 1000), { timeout: 12_000, message: nome }).toBe('pericoloso');
  }
});

// A schermo è ciò che l'utente vede, e lo dice il motore: un modulo tenuto nascosto non fa del sito vero un sosia; lo
// stesso modulo, aperto (classe «su»), sì.
const NASCOSTI = {
  'nascosto-dall-html': '<style>.m:not(.su){display:none}</style>',
  'tendina-trasparente': '<style>.m{opacity:0;pointer-events:none;position:absolute;top:40px;right:0}.m.su{opacity:1}</style>',
  'pannello-chiuso': '<style>.m{max-height:0;overflow:hidden}.m.su{max-height:none}</style>',
  'cassetto-fuori-schermo': '<style>body{overflow-x:hidden}.m{position:fixed;top:0;right:0;width:300px;height:100%;transform:translateX(100%)}.m.su{transform:none}</style>',
  'tendina-ritagliata': '<style>.m{clip-path:inset(0 0 100% 0);position:absolute;top:60px;right:0}.m.su{clip-path:none}</style>',
};
const RIQUADRI_NASCOSTI = {
  'riquadro-nascosto': '/login',
  'riquadro-nascosto-di-un-altro-sito': 'https://accesso-posta.net/login',
};
test('sosia di un marchio corto col modulo d\'accesso nascosto: popup, non il blocco; aperto il modulo, il blocco (#728)', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  const TENDINA = NASCOSTI['tendina-trasparente'];
  const pagine = {
    ...Object.fromEntries(Object.entries(NASCOSTI).map(([k, stile]) => [k, `${stile}<h1>PayPal</h1><div class="m">${ACCESSO}</div>`])),
    ...Object.fromEntries(Object.entries(RIQUADRI_NASCOSTI).map(([k, src]) => [k, `${TENDINA}<h1>PayPal</h1><div class="m"><iframe src="${src}" width="400" height="200"></iframe></div>`])),
  };
  await serviSenzaRete(app, { ...MODULI_728, ...Object.fromEntries(Object.entries(pagine).map(([k, v]) => [`paypak.com/${k}`, v])) });
  for (const nome of Object.keys(pagine)) {
    const url = `https://paypak.com/${nome}`;
    const page = await openTab(url);
    expect(await livelloScheda(app, url, 12_000), nome).toBe('sospetto');
    // Più di un giro sui campi della pagina.
    await page.waitForTimeout(4500);
    expect(await livelloScheda(app, url, 1000), nome).toBe('sospetto');
    await page.evaluate(() => document.querySelector('.m').classList.add('su'));
    await expect.poll(() => livelloScheda(app, url, 1000), { timeout: 10_000, message: `${nome}, aperto` }).toBe('pericoloso');
  }
});

test('i componenti chiusi di una pagina restano chiusi ai suoi script: Filo non li espone (#728)', async ({ app, openTab }) => {
  await serviSenzaRete(app, {
    'esempio-negozio.com': '<div id="h"></div><script>document.getElementById("h").attachShadow({mode:"closed"})'
      + '.innerHTML = "<input id=segreto value=123>";</script>',
  });
  const page = await openTab('https://esempio-negozio.com/');
  await page.waitForLoadState('load');
  const letto = await page.evaluate(() => {
    const cerca = (lista) => { for (const r of lista || []) { try { const el = r.querySelector('#segreto'); if (el) return el.value; } catch (_) {} } return null; };
    for (const k of [...Object.getOwnPropertySymbols(window), ...Object.getOwnPropertyNames(window)]) {
      try { const v = window[k]; if (Array.isArray(v) || (v && typeof v[Symbol.iterator] === 'function' && typeof v !== 'string')) { const x = cerca(v); if (x) return x; } } catch (_) {}
    }
    return null;
  });
  expect(letto).toBeNull();
});
