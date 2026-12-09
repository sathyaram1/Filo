// Banner dei cookie (#754): rifiuto anche dentro i riquadri, regole Consent-O-Matic, banner senza «rifiuta»
// nascosti con la pagina sbloccata, e il segno nel menu della scheda con la strada per rivedere il banner.
// Le prove di base (GPC, OneTrust, YouTube, tracker) stanno in cookies.spec.mjs.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { CONFIRM_HOST } from './helpers/confirm.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function setMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="cookie-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="cookie-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
  return sec;
}

async function tabCookies(shell) {
  return shell.evaluate(async () => {
    const snap = await window.filoShell.tabs.snapshot();
    const t = snap.tabs.find((x) => x.id === snap.activeId);
    return t ? t.cookies : undefined;
  });
}

// ── riquadro nella forma Sourcepoint, da un altro sito ─────────────────────────

function sourcepointPage(testServer) {
  const frame = testServer.html(`<title>SP_FRAME</title>
    <div class="message-container"><div class="message type-modal" style="padding:20px">
      <p>Usiamo i cookie per personalizzare la pubblicità.</p>
      <button class="message-component message-button sp_choice_type_11" title="Accept"
        onclick="parent.postMessage('sp:accept','*')">Accetta</button>
      <button class="message-component message-button sp_choice_type_13" title="Reject All"
        onclick="parent.postMessage('sp:reject','*')">Rifiuta</button>
    </div></div>`).replace('127.0.0.1', 'blocked.test');
  return `<title>SP_TOP</title>
    <div id="sp_message_container_1" class="sp_message_container_1"
      style="position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:99;display:flex;align-items:center;justify-content:center">
      <iframe id="sp_message_iframe_1" src="${frame}" style="width:520px;height:320px;border:0;background:#fff"></iframe>
    </div>
    <p>contenuto</p>
    <script>
      addEventListener('message', (e) => {
        if (e.data !== 'sp:reject' && e.data !== 'sp:accept') return;
        window.__sp = e.data;
        if (e.data === 'sp:accept') document.cookie = 'tracking=1; path=/';
        document.getElementById('sp_message_container_1').remove();
      });
    </script>`;
}

test('banner dentro un riquadro (forma Sourcepoint, altro sito): Filo preme «Rifiuta» lì dentro', async ({ openTab, testServer, shell }) => {
  const page = await testServer.openReady(openTab, sourcepointPage(testServer));
  await page.waitForFunction(() => !document.getElementById('sp_message_container_1'), null, { timeout: 12_000 });
  expect(await page.evaluate(() => window.__sp)).toBe('sp:reject');
  expect(await page.evaluate(() => document.cookie)).not.toContain('tracking');
  await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 8_000 }).toBe(true);
});

test('banner dentro un riquadro, modalità Manuale: resta dov\'è (controprova)', async ({ openTab, testServer }) => {
  await setMode(openTab, 'manual');
  const page = await testServer.openReady(openTab, sourcepointPage(testServer));
  await sleep(2500);
  expect(await page.evaluate(() => !!document.getElementById('sp_message_container_1'))).toBe(true);
  expect(await page.evaluate(() => window.__sp)).toBeUndefined();
});

// ── piattaforma che c'è solo fra le regole Consent-O-Matic (Truendo) ───────────

test('CMP presente solo nelle regole Consent-O-Matic: le categorie si spengono e la scelta si salva', async ({ openTab, testServer, shell }) => {
  const html = `<title>TRUENDO</title>
    <div id="truendo_container"><div class="truendo_panel">
      <div class="tru_cookie-dialog-main" style="position:fixed;left:0;right:0;bottom:0;min-height:140px;background:#333;color:#fff;padding:12px">
        <p>We use cookies.</p>
        <button id="tru_accept_btn" onclick="window.__accepted=true;document.cookie='tracking=1; path=/';document.getElementById('truendo_container').remove()">Accept all</button>
        <button id="tru_options_btn" onclick="document.getElementById('opts').style.display='block'">Options</button>
        <div id="opts" style="display:none">
          <div class="tru-expand"><span>Marketing</span> <input type="checkbox" id="mkt" checked></div>
          <div class="tru-expand"><span>Social Sharing</span> <input type="checkbox" id="soc" checked></div>
          <button data-cy="action-button-save"
            onclick="window.__saved={mkt:mkt.checked,soc:soc.checked};document.getElementById('truendo_container').remove()">Save</button>
        </div>
      </div>
    </div></div>
    <p>contenuto</p>`;
  const page = await testServer.openReady(openTab, html);
  await page.waitForFunction(() => !document.getElementById('truendo_container'), null, { timeout: 12_000 });
  expect(await page.evaluate(() => window.__saved)).toEqual({ mkt: false, soc: false });
  expect(await page.evaluate(() => window.__accepted)).toBeUndefined();
  expect(await page.evaluate(() => document.cookie)).not.toContain('tracking');
  await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 8_000 }).toBe(true);
});

// ── banner col solo «Accetta» (o «rifiuta e abbonati»): si nasconde ────────────

const SOLO_ACCETTA = `<title>SOLO_ACCETTA</title>
  <style>body{margin:0;overflow:hidden} .page{height:4000px;background:linear-gradient(#fff,#bbb)}</style>
  <div class="page">contenuto lungo</div>
  <div class="velo" style="position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:1000"></div>
  <div id="cookie-notice" style="position:fixed;left:0;right:0;bottom:0;height:160px;background:#fff;z-index:1001;padding:16px">
    <p>Questo sito usa i cookie per la pubblicità: accetta, oppure abbonati.</p>
    <button onclick="document.cookie='tracking=1; path=/';window.__accepted=true">Accetta e continua</button>
    <button onclick="window.__subscribe=true">Rifiuta e abbonati</button>
  </div>`;

test('banner senza «rifiuta»: nascosto, pagina di nuovo scorrevole, nessun cookie di tracciamento', async ({ app, openTab, testServer, shell }) => {
  await app.evaluate(() => globalThis.__filoCookieBanners.setListForTest('###cookie-notice'));
  const page = await testServer.openReady(openTab, SOLO_ACCETTA);
  await page.waitForFunction(() => getComputedStyle(document.getElementById('cookie-notice')).display === 'none', null, { timeout: 10_000 });
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.velo')).display), { timeout: 6_000 }).toBe('none');
  await expect.poll(() => page.evaluate(() => { window.scrollTo(0, 600); return window.scrollY; }), { timeout: 6_000 }).toBeGreaterThan(300);
  expect(await page.evaluate(() => document.cookie)).not.toContain('tracking');
  expect(await page.evaluate(() => [window.__accepted, window.__subscribe])).toEqual([undefined, undefined]);
  await expect.poll(async () => (await tabCookies(shell))?.hidden, { timeout: 8_000 }).toBe(true);
});

test('banner senza «rifiuta» su un sito con CSP stretta sugli stili: si nasconde lo stesso', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.__filoCookieBanners.setListForTest('###cookie-notice'));
  const page = await testServer.openReady(openTab, `<meta http-equiv="Content-Security-Policy" content="style-src 'self'">
    <title>CSP</title><p>contenuto</p>
    <div id="cookie-notice"><p>Usiamo i cookie.</p><button onclick="window.__accepted=true">Accetta</button></div>`);
  await page.waitForFunction(() => getComputedStyle(document.getElementById('cookie-notice')).display === 'none', null, { timeout: 10_000 });
  expect(await page.evaluate(() => window.__accepted)).toBeUndefined();
});

test('banner senza «rifiuta», modalità Manuale: resta visibile (controprova)', async ({ app, openTab, testServer }) => {
  await setMode(openTab, 'manual');
  await app.evaluate(() => globalThis.__filoCookieBanners.setListForTest('###cookie-notice'));
  const page = await testServer.openReady(openTab, SOLO_ACCETTA);
  await sleep(2000);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('cookie-notice')).display)).not.toBe('none');
});

// ── TCF: «rifiutati» si dice solo se il CMP l'ha registrato ────────────────────

function tcfPage(recordsReject) {
  return `<title>TCF</title>
    <div id="onetrust-banner-sdk" style="position:fixed;bottom:0;left:0;right:0;height:120px;background:#222;color:#fff">
      <button id="onetrust-reject-all-handler" style="width:140px;height:40px"
        onclick="${recordsReject ? 'window.__given=false;' : ''}document.getElementById('onetrust-banner-sdk').remove()">Rifiuta tutto</button>
    </div>
    <iframe name="__tcfapiLocator" style="display:none"></iframe>
    <script>
      window.__given = true;
      window.__tcfapi = function (cmd, v, cb) {
        if (cmd === 'getTCData') cb({ eventStatus: 'useractioncomplete', purpose: { consents: { 1: window.__given, 2: window.__given } } }, true);
        else if (cmd === 'ping') cb({ cmpLoaded: true, displayStatus: 'visible' }, true);
        else cb(null, false);
      };
      addEventListener('message', (e) => {
        const c = e.data && e.data.__tcfapiCall;
        if (!c) return;
        window.__asked = (window.__asked || 0) + 1;
        window.__tcfapi(c.command, c.version, (rv, ok) => e.source.postMessage({ __tcfapiReturn: { returnValue: rv, success: ok, callId: c.callId } }, '*'), c.parameter);
      });
    </script>`;
}

test('TCF: dopo il rifiuto Filo chiede al CMP se è registrato, e lo dice solo se lo è', async ({ openTab, testServer, shell }) => {
  const ok = await testServer.openReady(openTab, tcfPage(true));
  await ok.waitForFunction(() => !document.getElementById('onetrust-banner-sdk'), null, { timeout: 8_000 });
  await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 8_000 }).toBe(true);
  expect(await ok.evaluate(() => window.__asked)).toBeGreaterThan(0);

  const ko = await testServer.openReady(openTab, tcfPage(false));
  await ko.waitForFunction(() => !document.getElementById('onetrust-banner-sdk'), null, { timeout: 8_000 });
  await expect.poll(() => ko.evaluate(() => window.__asked || 0), { timeout: 8_000 }).toBeGreaterThan(1);
  await sleep(1500);
  expect((await tabCookies(shell))?.rejected).toBe(false);
});

// ── il segno nel menu della scheda, e «Mostra il banner dei cookie» ─────────────

async function rightClickTab(shell) {
  await shell.evaluate(() => {
    const el = document.querySelector('.tab.active') || document.querySelector('.tab');
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true,
      clientX: Math.round(r.left + r.width / 2), clientY: Math.round(r.top + r.height / 2),
    }));
  });
}

async function readMenuOnce(app, needle) {
  for (const w of app.windows()) {
    try {
      // Il menu della linguetta è a icone (#2555): i nomi stanno nel documento, non disegnati.
      const t = await w.evaluate((n) => (document.body && document.body.textContent.includes(n) ? document.body.textContent : null), needle);
      if (t != null) return t;
    } catch (_) {}
  }
  return null;
}

async function openAndRead(app, doOpen, needle, timeout = 15_000) {
  let text = null;
  await expect.poll(async () => {
    text = await readMenuOnce(app, needle);
    if (text != null) return true;
    await doOpen();
    await sleep(150);
    text = await readMenuOnce(app, needle);
    return text != null;
  }, { timeout, intervals: [150, 250, 400, 600, 800, 1000] }).toBe(true);
  return text;
}

async function tryClick(app, needle, labelRe) {
  for (const w of app.windows()) {
    try {
      const r = await w.evaluate(({ n, l }) => {
        if (!document.body || !document.body.textContent.includes(n)) return 'no';
        const btn = [...document.querySelectorAll('button.item')].find((b) => new RegExp(l).test(b.textContent));
        if (!btn) return 'no';
        btn.click();
        return 'yes';
      }, { n: needle, l: labelRe });
      if (r === 'yes') return true;
    } catch (_) {}
  }
  return false;
}

async function clickUntil(app, { open, needle, labelRe, until, timeout = 25_000 }) {
  await expect.poll(async () => {
    if (await until()) return true;
    await open();
    for (let i = 0; i < 15; i++) { if (await tryClick(app, needle, labelRe)) break; await sleep(40); }
    await sleep(200);
    return await until();
  }, { timeout, intervals: [200, 300, 450, 600, 800, 1000, 1200] }).toBe(true);
}

// La pagina ricorda la risposta in un cookie di consenso, come fanno i CMP veri: il banner torna solo se Filo lo dimentica.
const RICORDA = `<title>RICORDA</title>
  <div id="onetrust-banner-sdk" style="position:fixed;bottom:0;left:0;right:0;height:120px;background:#222;color:#fff">
    <button id="onetrust-accept-btn-handler" style="width:140px;height:40px"
      onclick="document.cookie='OptanonConsent=accettato; path=/; max-age=86400';document.getElementById('onetrust-banner-sdk').remove()">Accetta tutto</button>
    <button id="onetrust-reject-all-handler" style="width:140px;height:40px"
      onclick="document.cookie='OptanonConsent=rifiutato; path=/; max-age=86400';document.getElementById('onetrust-banner-sdk').remove()">Rifiuta tutto</button>
  </div>
  <script>
    document.cookie = 'sessione=utente; path=/; max-age=86400';
    if (document.cookie.includes('OptanonConsent=')) document.getElementById('onetrust-banner-sdk').remove();
  </script>`;

test('menu della scheda: «Cookie non necessari rifiutati», e «Mostra il banner dei cookie» lo riporta (e si torna indietro)', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, RICORDA);
  await page.waitForFunction(() => !document.getElementById('onetrust-banner-sdk'), null, { timeout: 8_000 });

  const menu = await openAndRead(app, () => rightClickTab(shell), 'Cookie non necessari rifiutati');
  expect(menu).toContain('Mostra il banner dei cookie');

  await clickUntil(app, {
    open: () => rightClickTab(shell),
    needle: 'Mostra il banner dei cookie', labelRe: 'Mostra il banner dei cookie',
    until: async () => (await tabCookies(shell))?.shown === true,
  });
  // Dopo il ricaricamento il banner c'è e resta: il sito ha dimenticato la risposta, Filo non la ridà.
  await expect.poll(() => page.evaluate(() => !!document.getElementById('onetrust-banner-sdk')).catch(() => false), { timeout: 10_000 }).toBe(true);
  await sleep(2000);
  expect(await page.evaluate(() => !!document.getElementById('onetrust-banner-sdk'))).toBe(true);
  expect(await page.evaluate(() => document.cookie)).toContain('sessione=utente');

  const sites = await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cookies.bannerSites);
  expect(sites).toEqual(['127.0.0.1']);
  // L'utente, col banner davanti, accetta. Tornando all'automatico Filo deve rifiutare lo stesso.
  await page.click('#onetrust-accept-btn-handler');
  expect(await page.evaluate(() => document.cookie)).toContain('OptanonConsent=accettato');

  const menu2 = await openAndRead(app, () => rightClickTab(shell), 'Rifiuta i cookie in automatico qui');
  expect(menu2).not.toContain('Cookie non necessari rifiutati');
  await clickUntil(app, {
    open: () => rightClickTab(shell),
    needle: 'Rifiuta i cookie in automatico qui', labelRe: 'Rifiuta i cookie in automatico qui',
    until: async () => (await tabCookies(shell))?.shown === false,
  });
  await expect.poll(() => page.evaluate(() => document.cookie).catch(() => ''), { timeout: 10_000 }).toContain('OptanonConsent=rifiutato');
  expect(await page.evaluate(() => !!document.getElementById('onetrust-banner-sdk'))).toBe(false);
  expect(await page.evaluate(() => document.cookie)).toContain('sessione=utente');
  await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 8_000 }).toBe(true);
});

test('Sicurezza: il sito coi banner compare nell\'elenco, anche a pagina già aperta, e si toglie', async ({ app, openTab }) => {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="cookie-mode"]', { timeout: 8_000 });
  await expect(sec.locator('#sec-cookies-banners')).toBeHidden();
  await app.evaluate(async () => {
    await globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { bannerSites: ['esempio.it'] } } });
  });
  await expect(sec.locator('#cookie-banners-list li')).toHaveText([/esempio\.it/], { timeout: 6_000 });
  await sec.locator('#cookie-banners-list button').click();
  await expect(sec.locator('#sec-cookies-banners')).toBeHidden();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cookies.bannerSites), { timeout: 6_000 }).toEqual([]);
});

// ── il sito ricorda il rifiuto: il segno e «Mostra il banner» restano per il sito, non per la scheda ────────

async function aspettaChiusa(page) {
  await expect.poll(() => page.isClosed(), { timeout: 8_000 }).toBe(true);
}

test('in una scheda nuova dello stesso sito, senza più il banner, il menu dice ancora cosa è successo e offre di rivederlo', async ({ app, shell, openTab, testServer }) => {
  const a = await testServer.openReady(openTab, RICORDA);
  await a.waitForFunction(() => document.cookie.includes('OptanonConsent=rifiutato'), null, { timeout: 8_000 });
  const { activeId } = await shell.evaluate(() => window.filoShell.tabs.snapshot());
  await shell.evaluate((id) => window.filoShell.tabs.close(id), activeId);
  await aspettaChiusa(a);

  const b = await testServer.openReady(openTab, RICORDA);
  await sleep(1500);
  // Il sito si ricorda il rifiuto e il banner non compare: proprio per questo è il menu che deve dirlo.
  expect(await b.evaluate(() => !!document.getElementById('onetrust-banner-sdk'))).toBe(false);
  const menu = await openAndRead(app, () => rightClickTab(shell), 'Cookie non necessari rifiutati');
  expect(menu).toContain('Mostra il banner dei cookie');
});

// Filo con una cartella dati che resta fra un avvio e l'altro: per le prove che riaprono l'app.
async function avviaFilo(userData) {
  const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_DOWNLOAD_DIR: join(userData, 'downloads'), NODE_ENV: 'test' },
  });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  const open = async (url) => {
    const prima = new Set(app.windows());
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    let page = null;
    await expect.poll(() => { page = app.windows().find((w) => w.url() === url && !prima.has(w)); return !!page; }, { timeout: 10_000 }).toBe(true);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8_000 });
    return page;
  };
  return { app, shell, open };
}

test('dopo aver riaperto Filo il menu della scheda offre ancora «Mostra il banner dei cookie» sul sito rifiutato', async ({ testServer }) => {
  test.setTimeout(90_000);
  const userData = cartellaTemporanea('filo-test-');
  const avvia = () => avviaFilo(userData);
  const url = testServer.html(RICORDA);
  try {
    let run = await avvia();
    try {
      const a = await run.open(url);
      await a.waitForFunction(() => document.cookie.includes('OptanonConsent=rifiutato'), null, { timeout: 8_000 });
      await openAndRead(run.app, () => rightClickTab(run.shell), 'Cookie non necessari rifiutati');
      await run.app.evaluate(async ({ session }) => { await session.defaultSession.cookies.flushStore(); });
      await sleep(1200);
    } finally {
      await chiudiApp(run.app);
    }
    run = await avvia();
    try {
      const b = await run.open(url);
      await sleep(1500);
      expect(await b.evaluate(() => !!document.getElementById('onetrust-banner-sdk'))).toBe(false);
      const menu = await openAndRead(run.app, () => rightClickTab(run.shell), 'Cookie non necessari rifiutati');
      expect(menu).toContain('Mostra il banner dei cookie');
    } finally {
      await chiudiApp(run.app);
    }
  } finally {
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

// ── banner senza «rifiuta» dentro un riquadro (Sourcepoint «accetta o abbonati») ─────────────────────────

// Righe vere di EasyList Cookie: la lista non nomina il contenitore di Sourcepoint, se non sito per sito.
const ESTRATTO_EASYLIST_COOKIE = [
  '###cookie-banner',
  '###didomi-notice',
  '##.qc-cmp2-container',
  'kooora.com##div[id^="sp_message_container_"]',
].join('\n');

function spAbbonatiFrame(testServer) {
  return testServer.html(`<title>SP_PAY_FRAME</title>
    <div class="message-container"><div id="notice" class="message type-modal" style="padding:20px">
      <div class="message-component message-row"><p class="message-component">Accetta i cookie per la pubblicità, oppure abbonati.</p></div>
      <div class="message-component message-row">
        <button class="message-component message-button no-children focusable sp_choice_type_11" title="Accetta e continua"
          onclick="parent.postMessage('sp:accept','*')">Accetta e continua</button>
        <button class="message-component message-button no-children focusable sp_choice_type_9" title="Abbonati"
          onclick="parent.postMessage('sp:subscribe','*')">Abbonati</button>
      </div>
    </div></div>`).replace('127.0.0.1', 'blocked.test');
}

test('banner «accetta o abbonati» dentro un riquadro (forma Sourcepoint): nascosto, la pagina scorre, niente accettato', async ({ app, openTab, testServer, shell }) => {
  await app.evaluate((_e, txt) => globalThis.__filoCookieBanners.setListForTest(txt), ESTRATTO_EASYLIST_COOKIE);
  const page = await testServer.openReady(openTab, `<title>SP_PAY_TOP</title>
    <style>html.sp-message-open{overflow:hidden!important} body{height:4000px;margin:0}</style>
    <div id="sp_message_container_1"
      style="position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:2147483647;display:flex;align-items:center;justify-content:center">
      <iframe id="sp_message_iframe_1" src="${spAbbonatiFrame(testServer)}" style="width:560px;height:300px;border:0;background:#fff"></iframe>
    </div>
    <h1>Articolo</h1><p>contenuto</p>
    <script>
      document.documentElement.classList.add('sp-message-open');
      addEventListener('message', (e) => {
        if (typeof e.data !== 'string' || !e.data.startsWith('sp:')) return;
        window.__sp = e.data;
        if (e.data === 'sp:accept') document.cookie = 'tracking=1; path=/';
      });
    </script>`);
  await expect.poll(() => page.evaluate(() => {
    const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    return !!el && !el.closest('#sp_message_container_1');
  }).catch(() => false), { timeout: 15_000 }).toBe(true);
  await page.mouse.move(200, 200);
  await expect.poll(async () => {
    await page.mouse.wheel(0, 400);
    return page.evaluate(() => window.scrollY);
  }, { timeout: 8_000 }).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__sp)).toBeUndefined();
  expect(await page.evaluate(() => document.cookie)).not.toContain('tracking');
  await expect.poll(async () => (await tabCookies(shell))?.hidden, { timeout: 8_000 }).toBe(true);
});

test('un riquadro nel flusso della pagina col suo banner senza «rifiuta» resta: è contenuto, non un velo (controprova)', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<title>WIDGET</title>
    <h1>Prenota un tavolo</h1>
    <iframe id="widget" src="${spAbbonatiFrame(testServer)}" style="width:560px;height:300px;border:1px solid #ccc"></iframe>
    <p>contenuto</p>`);
  await sleep(7000);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('widget')).display)).not.toBe('none');
  expect(await page.evaluate(() => document.getElementById('widget').getBoundingClientRect().height)).toBeGreaterThan(100);
});

test('banner «accetta o abbonati» che la lista non nomina ma le regole riconoscono (forma contentpass): nascosto, la pagina scorre', async ({ app, openTab, testServer, shell }) => {
  await app.evaluate((_e, txt) => globalThis.__filoCookieBanners.setListForTest(txt), ESTRATTO_EASYLIST_COOKIE);
  const page = await testServer.openReady(openTab, `<title>CP_WALL</title>
    <style>html,body{overflow:hidden} body{height:4000px;margin:0}</style>
    <div class="privacy-cp-wall" style="position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center">
      <div class="privacy-cp-wall__wrapper_cmp" style="background:#fff;padding:24px;width:520px">
        <p>Per continuare a leggere accetta i cookie di profilazione, oppure abbonati.</p>
        <button onclick="document.cookie='tracking=1; path=/';window.__accepted=true">Accetta e continua</button>
        <button onclick="window.__subscribe=true">Abbonati</button>
      </div>
    </div>
    <h1>Articolo</h1><p>contenuto</p>`);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.privacy-cp-wall')).display), { timeout: 15_000 }).toBe('none');
  await page.mouse.move(200, 200);
  await expect.poll(async () => {
    await page.mouse.wheel(0, 400);
    return page.evaluate(() => window.scrollY);
  }, { timeout: 8_000 }).toBeGreaterThan(0);
  expect(await page.evaluate(() => [window.__accepted, window.__subscribe])).toEqual([undefined, undefined]);
  expect(await page.evaluate(() => document.cookie)).not.toContain('tracking');
  await expect.poll(async () => (await tabCookies(shell))?.hidden, { timeout: 8_000 }).toBe(true);
});

// ── incognito: i comandi sui cookie restano nell'incognito ─────────────────────────────────────────

async function consensoNormale(app) {
  return app.evaluate(async ({ session }) => (await session.defaultSession.cookies.get({ name: 'OptanonConsent' })).map((c) => c.value));
}

test('«Mostra il banner dei cookie» in incognito lascia com\'è il profilo normale, anche a incognito chiuso', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html(RICORDA);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(() => consensoNormale(app), { timeout: 10_000 }).toEqual(['rifiutato']);
  await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 8_000 }).toBe(true);

  await shell.evaluate(() => window.filoShell.openIncognito());
  let incog = null;
  await expect.poll(() => { incog = app.windows().find((w) => w.url().includes('incognito=1')); return !!incog; }, { timeout: 10_000 }).toBe(true);
  await incog.waitForFunction(() => document.documentElement.dataset.incognito === '1', null, { timeout: 10_000 });
  await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(u), url);
  const statoIncognito = () => incog.evaluate(async () => {
    const snap = await window.filoShell.tabs.snapshot();
    const t = snap.tabs.find((x) => x.id === snap.activeId);
    return t ? { id: t.id, cookies: t.cookies } : null;
  });
  await expect.poll(async () => (await statoIncognito())?.cookies?.rejected, { timeout: 10_000 }).toBe(true);
  const { id } = await statoIncognito();
  expect((await incog.evaluate((tid) => window.filoShell.tabs.cookieBanners(tid, true), id))?.ok).toBe(true);
  // Nell'incognito la scelta vale: il menu offre di tornare all'automatico.
  await expect.poll(async () => (await statoIncognito())?.cookies?.shown, { timeout: 8_000 }).toBe(true);
  await sleep(1500);
  expect(await consensoNormale(app)).toEqual(['rifiutato']);
  expect(await tabCookies(shell)).toEqual({ rejected: true, hidden: false, shown: false });

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito).close());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito)), { timeout: 10_000 }).toBe(false);
  expect(await tabCookies(shell)).toEqual({ rejected: true, hidden: false, shown: false });
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cookies.bannerSites || [])).toEqual([]);
});

// ── messaggi dei CMP che non parlano di cookie: non sono banner da nascondere ──────────────────────

function spMessaggio(testServer, testo, bottoni) {
  return testServer.html(`<title>SP_MSG</title><style>body{margin:0;font:14px sans-serif}</style>
    <div class="message-container"><div id="notice" class="message type-modal" style="padding:20px">
      <div class="message-component message-row"><p class="message-component">${testo}</p></div>
      <div class="message-component message-row">${bottoni.map((b) =>
        `<button class="message-component message-button no-children focusable sp_choice_type_9" title="${b}">${b}</button>`).join('')}</div>
    </div></div>`).replace('127.0.0.1', 'blocked.test');
}

for (const [nome, testo, bottoni] of [
  ['avviso adblock', 'Sembra che tu stia usando un adblocker. Disattivalo per sostenere il nostro giornalismo.', ['Ho disattivato l\'adblocker', 'Abbonati']],
  ['articoli gratuiti finiti', 'Hai letto i 5 articoli gratuiti di questo mese. Abbonati per continuare a leggere.', ['Abbonati', 'Accedi']],
]) {
  test(`messaggio Sourcepoint che non parla di cookie (${nome}): resta, e il menu non dice «Banner dei cookie nascosto»`, async ({ openTab, testServer, shell }) => {
    const page = await testServer.openReady(openTab, `<title>SP_ALTRO</title>
      <style>body{height:4000px;margin:0}</style>
      <div id="sp_message_container_1" style="position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:2147483647;display:flex;align-items:center;justify-content:center">
        <iframe id="sp_message_iframe_1" src="${spMessaggio(testServer, testo, bottoni)}" style="width:560px;height:300px;border:0;background:#fff"></iframe>
      </div><h1>Articolo</h1>`);
    await sleep(9000);
    expect(await page.evaluate(() => {
      const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      return !!el && !!el.closest('#sp_message_container_1');
    })).toBe(true);
    expect((await tabCookies(shell))?.hidden).not.toBe(true);
  });
}

// ── sblocco: solo il blocco del banner, non il disegno del sito ───────────────────────────────────

test('applicazione col corpo fermo per disegno: nascosto il banner, la rotella non porta via l\'applicazione', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.__filoCookieBanners.setListForTest('###cookie-notice'));
  const page = await testServer.openReady(openTab, `<!doctype html><title>APP</title>
    <style>html,body{margin:0;height:100%;overflow:hidden} .shell{display:flex;height:100%} nav{width:200px;background:#eee}
      main{flex:1;overflow:auto} .tall{height:3000px} .drawer{position:absolute;top:100%;left:0;width:300px;height:600px;background:#ccc}</style>
    <div class="shell"><nav>menu dell'applicazione</nav><main><div class="tall">contenuto</div></main></div>
    <div class="drawer">pannello a scomparsa</div>
    <div id="cookie-notice" style="position:fixed;bottom:0;left:0;right:0;height:80px;background:#fff">Usiamo i cookie. <button>OK</button></div>`);
  await page.waitForFunction(() => getComputedStyle(document.getElementById('cookie-notice')).display === 'none', null, { timeout: 10_000 });
  await sleep(4500);
  await page.mouse.move(100, 100);
  await page.mouse.wheel(0, 500);
  await sleep(600);
  expect(await page.evaluate(() => document.scrollingElement.scrollTop)).toBe(0);
  // Il pannello dell'applicazione scorre ancora da sé.
  await page.mouse.move(600, 200);
  await expect.poll(async () => {
    await page.mouse.wheel(0, 300);
    return page.evaluate(() => document.querySelector('main').scrollTop);
  }, { timeout: 5_000 }).toBeGreaterThan(0);
});

// ── piattaforme che la lista non nomina: il riquadro di Google, OneTrust senza «Rifiuta» ─────────────────

function googleFc(conNonAcconsento) {
  return `<title>GOOGLE_FC</title>
  <style>body{margin:0} .page{height:4000px}</style>
  <div class="page">ricetta lunga</div>
  <div class="fc-consent-root" dir="ltr" tabindex="0">
    <div class="fc-dialog-container" style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:2147483646">
      <div class="fc-dialog fc-choice-dialog" role="dialog" aria-modal="true" style="background:#fff;width:500px;padding:20px">
        <h1 class="fc-dialog-headline">Il sito ricette.example chiede il consenso all'utilizzo dei tuoi dati personali per:</h1>
        <div class="fc-footer-buttons">
          ${conNonAcconsento ? `<button class="fc-button fc-cta-do-not-consent" onclick="window.__fc='no';document.body.style.overflow='';document.querySelector('.fc-consent-root').remove()"><p class="fc-button-label">Non acconsento</p></button>` : ''}
          <button class="fc-button fc-cta-consent" onclick="window.__fc='si';document.cookie='FCCDCF=si; path=/';document.querySelector('.fc-consent-root').remove()"><p class="fc-button-label">Acconsento</p></button>
          <button class="fc-button fc-cta-manage-options"><p class="fc-button-label">Gestisci opzioni</p></button>
        </div>
      </div>
    </div>
    <div class="fc-dialog-overlay" style="position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:2147483645"></div>
  </div>
  <script>document.body.style.overflow='hidden'</script>`;
}

test('riquadro del consenso di Google con «Non acconsento»: Filo lo preme', async ({ app, openTab, testServer, shell }) => {
  await app.evaluate(() => globalThis.__filoCookieBanners.setListForTest('###cookie-notice'));
  const page = await testServer.openReady(openTab, googleFc(true));
  await expect.poll(() => page.evaluate(() => window.__fc || null), { timeout: 12_000 }).toBe('no');
  expect(await page.evaluate(() => document.cookie)).not.toContain('FCCDCF');
  await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 8_000 }).toBe(true);
});

test('riquadro del consenso di Google senza «Non acconsento»: nascosto senza accettare, la pagina scorre', async ({ app, openTab, testServer, shell }) => {
  await app.evaluate(() => globalThis.__filoCookieBanners.setListForTest('###cookie-notice'));
  const page = await testServer.openReady(openTab, googleFc(false));
  await expect.poll(() => page.evaluate(() => document.querySelector('.fc-dialog').getBoundingClientRect().height), { timeout: 12_000 }).toBe(0);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).overflowY), { timeout: 6_000 }).not.toBe('hidden');
  expect(await page.evaluate(() => [window.__fc || null, document.cookie.includes('FCCDCF')])).toEqual([null, false]);
  await expect.poll(async () => (await tabCookies(shell))?.hidden, { timeout: 8_000 }).toBe(true);
});

// Come la lista vera: nomina l'involucro di OneTrust, il banner e il velo, non il pannello delle preferenze.
const LISTA_ONETRUST = '###onetrust-banner-sdk\n###onetrust-consent-sdk\n##.onetrust-pc-dark-filter';

function oneTrust({ rifiuta }) {
  return `<title>OT</title>
  <style>body{margin:0} .page{height:4000px}</style>
  <div class="page">contenuto</div>
  <div id="onetrust-consent-sdk">
    <div class="onetrust-pc-dark-filter" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:2147483645"></div>
    <div id="onetrust-banner-sdk" style="position:fixed;bottom:0;left:0;right:0;height:130px;background:#fff;z-index:2147483646">
      <p>Usiamo i cookie per migliorare la tua esperienza.</p>
      <button id="onetrust-pc-btn-handler" onclick="document.getElementById('onetrust-banner-sdk').style.display='none';document.getElementById('onetrust-pc-sdk').style.display='block';document.querySelector('.onetrust-pc-dark-filter').style.display='block'">Impostazioni cookie</button>
      ${rifiuta ? `<button id="onetrust-reject-all-handler" onclick="window.__rej=1;document.getElementById('onetrust-banner-sdk').style.display='none';document.getElementById('ot-sdk-btn-floating').style.display='block'">Rifiuta tutti</button>` : ''}
      <button id="onetrust-accept-btn-handler" onclick="window.__acc=1">Accetta tutti</button>
    </div>
    <div id="onetrust-pc-sdk" style="display:none;position:fixed;top:10%;left:25%;width:50%;height:60%;background:#fff;z-index:2147483647">
      <h2>Centro preferenze della privacy</h2>
      <label>Marketing <input type="checkbox" id="ot-mkt" checked></label>
      <button class="save-preference-btn-handler" onclick="window.__saved={mkt:document.getElementById('ot-mkt').checked};document.getElementById('onetrust-consent-sdk').remove()">Conferma le mie scelte</button>
      <button id="accept-recommended-btn-handler" onclick="window.__acc=1">Consenti tutti</button>
    </div>
    <div id="ot-sdk-btn-floating" style="display:none;position:fixed;left:10px;bottom:10px;width:45px;height:45px;background:#6aa">
      <button title="Impostazioni cookie" style="width:45px;height:45px"></button>
    </div>
  </div>`;
}

test('OneTrust senza «Rifiuta» nel banner e nel pannello: Filo non lascia aperto il pannello che ha aperto, e non accetta', async ({ app, openTab, testServer, shell }) => {
  await app.evaluate((_e, l) => globalThis.__filoCookieBanners.setListForTest(l), LISTA_ONETRUST);
  const page = await testServer.openReady(openTab, oneTrust({ rifiuta: false }));
  const aperto = (id) => page.evaluate((i) => { const e = document.getElementById(i); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; }, id);
  await expect.poll(() => aperto('onetrust-pc-sdk'), { timeout: 12_000 }).toBe(false);
  expect(await aperto('onetrust-banner-sdk')).toBe(false);
  expect(await page.evaluate(() => window.__acc || null)).toBeNull();
  await expect.poll(async () => (await tabCookies(shell))?.hidden, { timeout: 8_000 }).toBe(true);
});

test('OneTrust rifiutato: l\'icona fissa per riaprire le preferenze resta, e il menu non dice «nascosto» (controprova)', async ({ app, openTab, testServer, shell }) => {
  await app.evaluate((_e, l) => globalThis.__filoCookieBanners.setListForTest(l), LISTA_ONETRUST);
  const page = await testServer.openReady(openTab, oneTrust({ rifiuta: true }));
  await expect.poll(() => page.evaluate(() => window.__rej || null), { timeout: 10_000 }).toBe(1);
  await sleep(6000);
  expect(await page.evaluate(() => document.getElementById('ot-sdk-btn-floating').getBoundingClientRect().height)).toBeGreaterThan(40);
  expect(await tabCookies(shell)).toEqual({ rejected: true, hidden: false, shown: false });
});

// ── «Mostra il banner» e ritorno all'automatico: la risposta del sito va via qualunque nome abbia ────────────

const COOKIEBAR = `<title>COOKIEBAR</title>
  <div id="cookie-bar" style="position:fixed;bottom:0;left:0;right:0;height:80px;background:#333;color:#fff">
    <p>Questo sito usa i cookie di terze parti.</p>
    <a class="cb-enable" href="#" onclick="document.cookie='cookiebar=CookieAllowed; path=/; max-age=86400';document.getElementById('cookie-bar').remove();return false">Accetta</a>
    <a class="cb-disable" href="#" onclick="document.cookie='cookiebar=CookieDisallowed; path=/; max-age=86400';document.getElementById('cookie-bar').remove();return false">Rifiuta</a>
  </div>
  <script>
    document.cookie = 'sessione=utente; path=/; max-age=86400';
    if (document.cookie.includes('cookiebar=')) document.getElementById('cookie-bar').remove();
  </script>`;

const GOVUK = `<title>GOVUK</title>
  <div class="govuk-cookie-banner" role="region" aria-label="Cookies on GOV.UK" style="position:fixed;top:0;left:0;right:0;height:140px;background:#f3f2f1">
    <p>We use some essential cookies to make this service work.</p>
    <button type="button" class="govuk-button" onclick="document.cookie='cookies_policy={&quot;usage&quot;:true}; path=/; max-age=86400';document.cookie='cookies_preferences_set=true; path=/; max-age=86400';document.querySelector('.govuk-cookie-banner').remove()">Accept additional cookies</button>
    <button type="button" class="govuk-button" onclick="document.cookie='cookies_policy={&quot;usage&quot;:false}; path=/; max-age=86400';document.cookie='cookies_preferences_set=true; path=/; max-age=86400';document.querySelector('.govuk-cookie-banner').remove()">Reject additional cookies</button>
  </div>
  <script>
    document.cookie = 'sessione=utente; path=/; max-age=86400';
    if (document.cookie.includes('cookies_preferences_set=')) document.querySelector('.govuk-cookie-banner').remove();
  </script>`;

async function bannerSiti(shell, show) {
  const { activeId } = await shell.evaluate(() => window.filoShell.tabs.snapshot());
  return shell.evaluate(({ id, s }) => window.filoShell.tabs.cookieBanners(id, s), { id: activeId, s: show });
}

for (const [nome, html, sel, risposta] of [
  ['cookie-bar.eu', COOKIEBAR, '#cookie-bar', 'cookiebar='],
  ['gov.uk', GOVUK, '.govuk-cookie-banner', 'cookies_preferences_set'],
]) {
  test(`risposta in un cookie dal nome qualsiasi (${nome}): «Mostra il banner» lo riporta e il login resta`, async ({ openTab, testServer, shell }) => {
    const page = await testServer.openReady(openTab, html);
    await page.waitForFunction((r) => document.cookie.includes(r), risposta, { timeout: 10_000 });
    await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 8_000 }).toBe(true);
    await sleep(2000);
    await bannerSiti(shell, true);
    await expect.poll(() => page.evaluate((s) => !!document.querySelector(s), sel).catch(() => false), { timeout: 10_000 }).toBe(true);
    await sleep(1500);
    expect(await page.evaluate((s) => !!document.querySelector(s), sel)).toBe(true);
    expect(await page.evaluate(() => document.cookie)).toContain('sessione=utente');
  });
}

test('coi banner mostrati l\'utente accetta, poi «Rifiuta i cookie in automatico qui»: Filo torna a rifiutare anche col nome qualsiasi', async ({ openTab, testServer, shell }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, COOKIEBAR);
  await page.waitForFunction(() => document.cookie.includes('cookiebar=CookieDisallowed'), null, { timeout: 10_000 });
  await sleep(2000);
  await bannerSiti(shell, true);
  await expect.poll(() => page.evaluate(() => !!document.getElementById('cookie-bar')).catch(() => false), { timeout: 10_000 }).toBe(true);
  await page.click('#cookie-bar .cb-enable');
  expect(await page.evaluate(() => document.cookie)).toContain('cookiebar=CookieAllowed');
  await sleep(2000);
  await bannerSiti(shell, false);
  await expect.poll(() => page.evaluate(() => document.cookie).catch(() => ''), { timeout: 12_000 }).toContain('cookiebar=CookieDisallowed');
  expect(await page.evaluate(() => document.cookie)).toContain('sessione=utente');
});

// ── sblocco: un altro riquadro del sito aperto tiene il suo velo e il suo blocco ────────────────────

test('nascosto il banner, il riquadro «scegli il paese» del sito tiene il velo e la pagina ferma dietro', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.__filoCookieBanners.setListForTest('###cookie-notice'));
  const page = await testServer.openReady(openTab, `<title>PAESE</title>
    <style>body{margin:0;overflow:hidden} .page{height:4000px}</style>
    <div class="page">negozio</div>
    <div class="country-overlay" style="position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:900"></div>
    <div class="country-modal" style="position:fixed;top:30%;left:30%;width:40%;background:#fff;z-index:901;padding:20px">
      <p>Scegli il tuo paese</p><button>Italia</button><button>Svizzera</button></div>
    <div id="cookie-notice" style="position:fixed;left:0;right:0;bottom:0;height:120px;background:#fff;z-index:1001">
      <p>Usiamo i cookie.</p><button onclick="window.__accepted=true">Accetta</button></div>`);
  await page.waitForFunction(() => getComputedStyle(document.getElementById('cookie-notice')).display === 'none', null, { timeout: 10_000 });
  await sleep(5000);
  expect(await page.evaluate(() => [getComputedStyle(document.querySelector('.country-overlay')).display, getComputedStyle(document.body).overflowY]))
    .toEqual(['block', 'hidden']);
  expect(await page.evaluate(() => window.__accepted)).toBeUndefined();
});

// ── la risposta è quello che il clic crea: accesso, stato e preferenze del sito restano ─────────────

function iubendaDopo(ms) {
  return `if (!document.cookie.includes('_iub_cs-1=')) setTimeout(() => {
      const b = document.createElement('div');
      b.id = 'iubenda-cs-banner';
      b.style.cssText = 'position:fixed;bottom:0;left:0;right:0;height:120px;background:#fff;z-index:9';
      b.innerHTML = '<p>Usiamo i cookie per la pubblicità.</p>'
        + '<button class="iubenda-cs-accept-btn" style="width:120px;height:40px">Accetta</button>'
        + '<button class="iubenda-cs-reject-btn" style="width:120px;height:40px">Rifiuta</button>';
      b.querySelector('.iubenda-cs-reject-btn').onclick = () => { document.cookie = '_iub_cs-1=rifiutato; path=/; max-age=86400'; b.remove(); };
      b.querySelector('.iubenda-cs-accept-btn').onclick = () => { document.cookie = '_iub_cs-1=accettato; path=/; max-age=86400'; b.remove(); };
      document.body.appendChild(b);
    }, ${ms});`;
}

// Applicazione a pagina unica che tiene lo stato (accesso compreso) in una chiave sola, riscritta mentre carica.
const SPA_STATO = `<title>SPA</title>
  <script>
    const state = JSON.parse(localStorage.getItem('vuex') || 'null') || { user: null, feed: [] };
    const save = () => localStorage.setItem('vuex', JSON.stringify(state));
    save();
    let n = 0;
    const t = setInterval(() => { state.feed.push(++n); save(); if (n >= 16) clearInterval(t); }, 250);
    window.accedi = () => { state.user = 'mario'; save(); };
    ${iubendaDopo(400)}
  </script>`;

test('applicazione a pagina unica: Filo rifiuta, l\'utente accede, «Mostra il banner»: l\'accesso resta', async ({ openTab, testServer, shell }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, SPA_STATO);
  await page.waitForFunction(() => document.cookie.includes('_iub_cs-1=rifiutato'), null, { timeout: 10_000 });
  await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 8_000 }).toBe(true);
  await sleep(4000);
  await page.evaluate(() => window.accedi());
  await bannerSiti(shell, true);
  await expect.poll(() => page.evaluate(() => !!document.getElementById('iubenda-cs-banner')).catch(() => false), { timeout: 10_000 }).toBe(true);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('vuex')).user)).toBe('mario');
});

// Banner fatto in casa: l'applicazione si segna la risposta nel suo stato, insieme al resto.
const SPA_CASA = `<title>SPA2</title>
  <p>applicazione</p>
  <script>
    const state = JSON.parse(localStorage.getItem('vuex') || 'null') || { user: null, consent: null };
    const save = () => localStorage.setItem('vuex', JSON.stringify(state));
    save();
    window.accedi = () => { state.user = 'mario'; save(); };
    if (!state.consent) {
      const b = document.createElement('div');
      b.className = 'cookie-banner';
      b.style.cssText = 'position:fixed;bottom:0;left:0;right:0;height:120px;background:#fff;z-index:9';
      b.innerHTML = '<p>Usiamo i cookie.</p><button id="ok" style="width:120px;height:40px">Accetta</button>';
      b.querySelector('#ok').onclick = () => { state.consent = 'tutti'; save(); b.remove(); };
      document.body.appendChild(b);
    }
  </script>`;

test('coi banner mostrati l\'utente accede e accetta nel banner dell\'applicazione, poi «Rifiuta i cookie in automatico qui»: l\'accesso resta', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => {
    await globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { bannerSites: ['127.0.0.1'] } } });
  });
  const page = await testServer.openReady(openTab, SPA_CASA);
  await page.waitForSelector('.cookie-banner #ok', { timeout: 8_000 });
  await sleep(1500);
  await page.evaluate(() => window.accedi());
  await page.click('.cookie-banner #ok');
  await sleep(2500);
  await bannerSiti(shell, false);
  await sleep(4000);
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('vuex') || 'null') || {}).user)).toBe('mario');
});

// Un negozio che scrive la valuta mentre compare il banner: la preferenza non è la risposta.
const NEGOZIO = `<title>NEGOZIO</title>
  <p>vetrina</p>
  <script>
    setTimeout(() => { if (!document.cookie.includes('valuta=')) document.cookie = 'valuta=CHF; path=/; max-age=86400'; }, 700);
    ${iubendaDopo(400)}
  </script>`;

test('negozio: la valuta scelta dall\'utente resta dopo «Mostra il banner»', async ({ openTab, testServer, shell }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, NEGOZIO);
  await page.waitForFunction(() => document.cookie.includes('_iub_cs-1=rifiutato'), null, { timeout: 10_000 });
  await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 8_000 }).toBe(true);
  await sleep(2500);
  await page.evaluate(() => { document.cookie = 'valuta=EUR; path=/; max-age=86400'; });
  await bannerSiti(shell, true);
  await expect.poll(() => page.evaluate(() => !!document.getElementById('iubenda-cs-banner')).catch(() => false), { timeout: 10_000 }).toBe(true);
  await sleep(1500);
  expect(await page.evaluate(() => document.cookie)).toContain('valuta=EUR');
});

// ── ogni strada che cambia l'elenco dimentica la risposta, anche quella nella memoria della pagina ─────

// Risposta tenuta solo nella memoria della pagina, come fa Usercentrics.
const UC_MEMORIA = `<title>UC</title>
  <p>contenuto</p>
  <script>
    if (!localStorage.getItem('uc_settings')) {
      const b = document.createElement('div');
      b.className = 'cookie-banner';
      b.style.cssText = 'position:fixed;bottom:0;left:0;right:0;height:120px;background:#fff;z-index:9';
      b.innerHTML = '<p>Usiamo i cookie.</p><button id="acc" style="width:120px;height:40px">Accetta tutto</button>'
        + '<button id="rif" style="width:120px;height:40px">Rifiuta tutto</button>';
      b.querySelector('#acc').onclick = () => { localStorage.setItem('uc_settings', 'accettato'); b.remove(); };
      b.querySelector('#rif').onclick = () => { localStorage.setItem('uc_settings', 'rifiutato'); b.remove(); };
      document.body.appendChild(b);
    }
  </script>`;

test('Sicurezza, «Rifiuta in automatico»: Filo torna a rifiutare anche se il sito tiene la risposta nella memoria della pagina', async ({ openTab, testServer, shell }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, UC_MEMORIA);
  await page.waitForFunction(() => localStorage.getItem('uc_settings') === 'rifiutato', null, { timeout: 10_000 });
  await sleep(2000);
  await bannerSiti(shell, true);
  await expect.poll(() => page.evaluate(() => !!document.querySelector('.cookie-banner #acc')).catch(() => false), { timeout: 10_000 }).toBe(true);
  await page.click('.cookie-banner #acc');
  await sleep(2000);
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('#cookie-banners-list li button', { timeout: 8_000 });
  await sec.locator('#cookie-banners-list li button').first().click();
  await expect(sec.locator('#sec-cookies-banners')).toBeHidden({ timeout: 6_000 });
  await sleep(1500);
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8_000 });
  await expect.poll(() => page.evaluate(() => localStorage.getItem('uc_settings')), { timeout: 10_000 }).toBe('rifiutato');
});

// ── un banner che Filo ha già nascosto su un sito, alla pagina dopo non resta davanti per secondi ─────

function spMuro(testServer) {
  return `<title>SP_PAY_TOP</title>
    <style>html.sp-message-open{overflow:hidden!important} body{height:4000px;margin:0}</style>
    <div id="sp_message_container_1"
      style="position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:2147483647;display:flex;align-items:center;justify-content:center">
      <iframe id="sp_message_iframe_1" src="${spAbbonatiFrame(testServer)}" style="width:560px;height:300px;border:0;background:#fff"></iframe>
    </div>
    <h1>Articolo</h1><p>contenuto</p>
    <script>
      document.documentElement.classList.add('sp-message-open');
      addEventListener('message', (e) => { if (typeof e.data === 'string' && e.data.startsWith('sp:')) window.__sp = e.data; });
      const iv = setInterval(() => {
        const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
        if (el && !el.closest('#sp_message_container_1')) { window.__hiddenAt = performance.now(); clearInterval(iv); }
      }, 50);
    </script>`;
}

test('muro «accetta o abbonati» in un riquadro: al secondo articolo dello stesso sito sparisce subito, e niente è accettato', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await app.evaluate((_e, txt) => globalThis.__filoCookieBanners.setListForTest(txt), ESTRATTO_EASYLIST_COOKIE);
  const page = await testServer.openReady(openTab, spMuro(testServer));
  await page.waitForFunction(() => window.__hiddenAt, null, { timeout: 20_000 });
  await page.goto(testServer.html(spMuro(testServer)));
  await page.waitForFunction(() => window.__hiddenAt, null, { timeout: 20_000 });
  expect(await page.evaluate(() => window.__hiddenAt)).toBeLessThan(1500);
  expect(await page.evaluate(() => window.__sp || null)).toBeNull();
});

test('OneTrust col solo «Accetta»: alla seconda pagina dello stesso sito il banner sparisce subito, senza aprire le preferenze', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await app.evaluate((_e, l) => globalThis.__filoCookieBanners.setListForTest(l), LISTA_ONETRUST);
  const conOrologio = oneTrust({ rifiuta: false }) + `<script>
    const vis = (i) => { const e = document.getElementById(i); const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
    document.getElementById('onetrust-pc-btn-handler').addEventListener('click', () => { window.__pc = (window.__pc || 0) + 1; });
    const iv = setInterval(() => { if (!vis('onetrust-banner-sdk') && !vis('onetrust-pc-sdk')) { window.__hiddenAt = performance.now(); clearInterval(iv); } }, 50);
  </script>`;
  const page = await testServer.openReady(openTab, conOrologio);
  await page.waitForFunction(() => window.__hiddenAt, null, { timeout: 20_000 });
  await page.goto(testServer.html(conOrologio));
  await page.waitForFunction(() => window.__hiddenAt, null, { timeout: 20_000 });
  expect(await page.evaluate(() => window.__hiddenAt)).toBeLessThan(1500);
  expect(await page.evaluate(() => [window.__pc || 0, window.__acc || null])).toEqual([0, null]);
});

// ── cosa Filo sa dei siti: in Privacy niente sul disco, e in Sicurezza si vede tutto ──────────────────

test('Privacy: dopo il rifiuto, sul disco non resta che quel sito è stato visitato', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(60_000);
  await setMode(openTab, 'privacy');
  const page = await testServer.openReady(openTab, RICORDA);
  await page.waitForFunction(() => !document.getElementById('onetrust-banner-sdk'), null, { timeout: 8_000 });
  await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 8_000 }).toBe(true);
  await sleep(2000);
  const salvato = await app.evaluate(async () => globalThis.SN_STORAGE.getRaw('cookieSites', null));
  expect(salvato && salvato['127.0.0.1']).toBeFalsy();
});

test('Sicurezza elenca i siti dove Filo ha rifiutato, e da lì «Mostra il banner» lo riporta', async ({ openTab, testServer, shell }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, RICORDA);
  await page.waitForFunction(() => document.cookie.includes('OptanonConsent=rifiutato'), null, { timeout: 8_000 });
  await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 8_000 }).toBe(true);
  const sec = await openTab('filo://security/');
  await expect(sec.locator('#cookie-done-list li')).toHaveText([/127\.0\.0\.1.*cookie rifiutati/], { timeout: 8_000 });
  await sec.locator('#cookie-done-list li button').click();
  await expect(sec.locator('#sec-cookies-done')).toBeHidden({ timeout: 6_000 });
  await expect(sec.locator('#cookie-banners-list li')).toHaveText([/127\.0\.0\.1/], { timeout: 6_000 });
  await sleep(1000);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!document.getElementById('onetrust-banner-sdk')).catch(() => false), { timeout: 10_000 }).toBe(true);
  await sleep(1500);
  expect(await page.evaluate(() => !!document.getElementById('onetrust-banner-sdk'))).toBe(true);
});

// ── #1279.4: il collegamento per riaprire le preferenze non è un banner ──────────────────────────────────

// Il sito ricorda la risposta in un cookie: alla seconda pagina il banner non c'è, il collegamento sì.
const OT_PIEDE = `<title>OT_PIEDE</title>
  <style>body{margin:0} .page{height:2000px}</style>
  <div class="page">contenuto</div>
  <div id="onetrust-consent-sdk"><div id="onetrust-banner-sdk" style="position:fixed;bottom:60px;left:0;right:0;height:130px;background:#fff;z-index:99">
    <p>Usiamo i cookie per migliorare la tua esperienza.</p>
    <button id="onetrust-reject-all-handler" onclick="document.cookie='OptanonAlertBoxClosed=1; path=/; max-age=86400';document.getElementById('onetrust-banner-sdk').remove()">Rifiuta tutti</button>
    <button id="onetrust-accept-btn-handler" onclick="window.__acc=1">Accetta tutti</button>
  </div></div>
  <footer style="position:fixed;bottom:0;left:0;right:0;height:40px;background:#eee">
    <a href="#chi">Chi siamo</a> <button id="ot-sdk-btn" class="ot-sdk-show-settings">Impostazioni cookie</button>
  </footer>
  <script>if (document.cookie.includes('OptanonAlertBoxClosed=')) document.getElementById('onetrust-banner-sdk').remove();</script>`;

const CLI_LINGUETTA = `<title>CLI</title>
  <style>body{margin:0} .page{height:2000px}</style>
  <div class="page">contenuto</div>
  <div id="cookie-law-info-bar" style="position:fixed;bottom:0;left:0;right:0;height:100px;background:#fff;z-index:99">
    <span>Questo sito usa i cookie per la pubblicità.</span>
    <a role="button" href="#" id="cookie_action_close_header_reject" onclick="document.cookie='viewed_cookie_policy=no; path=/; max-age=86400';document.getElementById('cookie-law-info-bar').remove();document.getElementById('cookie-law-info-again').style.display='block';return false">Rifiuta</a>
    <a role="button" href="#" id="cookie_action_close_header" onclick="window.__acc=1;return false">Accetta</a>
  </div>
  <div id="cookie-law-info-again" style="display:none;position:fixed;bottom:0;right:100px;padding:6px 12px;background:#fff;z-index:99">
    <span id="cookie_hdr_showagain">Privacy e cookie</span>
  </div>
  <script>if (document.cookie.includes('viewed_cookie_policy=')) {
    document.getElementById('cookie-law-info-bar').remove();
    document.getElementById('cookie-law-info-again').style.display = 'block';
  }</script>`;

for (const [nome, html, lista, link] of [
  ['OneTrust, «Impostazioni cookie» nel piè di pagina', OT_PIEDE, '###onetrust-consent-sdk\n###onetrust-banner-sdk\n###ot-sdk-btn\n##.ot-sdk-show-settings', '#ot-sdk-btn'],
  ['CookieLawInfo, la linguetta «Privacy e cookie»', CLI_LINGUETTA, '###cookie-law-info-bar\n###cookie-law-info-again', '#cookie-law-info-again'],
]) {
  test(`${nome}: alla seconda pagina il collegamento resta e il menu non dice «Banner nascosto»`, async ({ app, openTab, testServer, shell }) => {
    test.setTimeout(60_000);
    await app.evaluate((_e, l) => globalThis.__filoCookieBanners.setListForTest(l), lista);
    const page = await testServer.openReady(openTab, html);
    await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 12_000 }).toBe(true);
    await page.goto(testServer.html(html));
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8_000 });
    await sleep(4500);
    expect(await page.evaluate((s) => getComputedStyle(document.querySelector(s)).display, link)).not.toBe('none');
    expect(await page.evaluate(() => window.__acc || null)).toBeNull();
    expect(await tabCookies(shell)).toEqual({ rejected: true, hidden: false, shown: false });
    const menu = await openAndRead(app, () => rightClickTab(shell), 'Mostra il banner dei cookie');
    expect(menu).not.toContain('Banner dei cookie nascosto');
  });
}

// ── #1279.2: la risposta scritta poco dopo il clic, con un nome tutto del sito ───────────────────────────

function spSceltaPrivacy(testServer) {
  const frame = testServer.html(`<title>SP_SCELTA</title>
    <div class="message-container"><div class="message type-modal" style="padding:20px">
      <p>Usiamo i cookie per personalizzare la pubblicità.</p>
      <button class="message-component message-button sp_choice_type_11" title="Accept"
        onclick="parent.postMessage('sp:accept','*')">Accetta</button>
      <button class="message-component message-button sp_choice_type_13" title="Reject All"
        onclick="parent.postMessage('sp:reject','*')">Rifiuta</button>
    </div></div>`).replace('127.0.0.1', 'blocked.test');
  return `<title>SP_SCELTA_TOP</title>
    <div id="sp_message_container_1"
      style="position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:99;display:flex;align-items:center;justify-content:center">
      <iframe id="sp_message_iframe_1" src="${frame}" style="width:520px;height:320px;border:0;background:#fff"></iframe>
    </div>
    <p>contenuto</p>
    <script>
      document.cookie = 'sessione=utente; path=/; max-age=86400';
      if (document.cookie.includes('scelta_privacy=')) document.getElementById('sp_message_container_1').remove();
      addEventListener('message', (e) => {
        if (e.data !== 'sp:reject' && e.data !== 'sp:accept') return;
        document.cookie = 'scelta_privacy=' + (e.data === 'sp:reject' ? 'no' : 'si') + '; path=/; max-age=86400';
        document.getElementById('sp_message_container_1').remove();
      });
    </script>`;
}

const SCELTA_DAL_SERVER = `<title>SCELTA_SITO</title>
  <div id="avviso-privacy" class="cookie-consent" style="position:fixed;top:0;left:0;right:0;height:90px;background:#fff;z-index:10">
    <p>Usiamo i cookie per la pubblicità.</p>
    <button onclick="window.__acc=1">Accetta</button>
    <button onclick="fetch(location.href).then(() => new Promise((r) => setTimeout(r, 400))).then(() => {
      document.cookie = 'scelta_sito=no; path=/; max-age=86400';
      document.getElementById('avviso-privacy').remove();
    })">Rifiuta</button>
  </div>
  <script>
    document.cookie = 'sessione=utente; path=/; max-age=86400';
    if (document.cookie.includes('scelta_sito=')) document.getElementById('avviso-privacy').remove();
  </script>`;

for (const [nome, html, sel, risposta] of [
  ['banner in un riquadro (forma Sourcepoint), la pagina scrive «scelta_privacy»', spSceltaPrivacy, '#sp_message_container_1', 'scelta_privacy=no'],
  ['banner in pagina, «scelta_sito» scritta al ritorno da una richiesta', () => SCELTA_DAL_SERVER, '#avviso-privacy', 'scelta_sito=no'],
]) {
  test(`${nome}: «Mostra il banner dei cookie» dal menu della scheda lo riporta`, async ({ app, openTab, testServer, shell }) => {
    test.setTimeout(90_000);
    const page = await testServer.openReady(openTab, html(testServer));
    await page.waitForFunction((r) => document.cookie.includes(r), risposta, { timeout: 15_000 });
    await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 8_000 }).toBe(true);
    await sleep(4500);
    await clickUntil(app, {
      open: () => rightClickTab(shell),
      needle: 'Mostra il banner dei cookie', labelRe: 'Mostra il banner dei cookie',
      until: async () => (await tabCookies(shell))?.shown === true,
    });
    await expect.poll(() => page.evaluate((s) => !!document.querySelector(s), sel).catch(() => false), { timeout: 10_000 }).toBe(true);
    await sleep(1500);
    expect(await page.evaluate((s) => !!document.querySelector(s), sel)).toBe(true);
    expect(await page.evaluate(() => document.cookie)).toContain('sessione=utente');
    expect(await page.evaluate(() => window.__acc || null)).toBeNull();
  });
}

// ── #1279.3: cosa Filo ricorda di un sito segue la modalità in cui lo si è visitato ────────────────────────

test('visita in Privacy, poi Automatico: il sito rifiutato non finisce sul disco', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(60_000);
  await setMode(openTab, 'privacy');
  const page = await testServer.openReady(openTab, RICORDA);
  await page.waitForFunction(() => !document.getElementById('onetrust-banner-sdk'), null, { timeout: 8_000 });
  await expect.poll(async () => (await tabCookies(shell))?.rejected, { timeout: 8_000 }).toBe(true);
  await setMode(openTab, 'default');
  await sleep(2000);
  const salvato = await app.evaluate(async () => globalThis.SN_STORAGE.getRaw('cookieSites', null));
  expect(salvato && salvato['127.0.0.1']).toBeFalsy();
});

test('rifiuto in Automatico, poi Privacy e riavvio, poi Automatico: il rifiuto e la voce del menu restano', async ({ testServer }) => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-test-');
  const modo = (run, mode) => run.app.evaluate((_e, m) => globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { mode: m } } }), mode);
  const url = testServer.html(RICORDA);
  try {
    let run = await avviaFilo(userData);
    try {
      const a = await run.open(url);
      await a.waitForFunction(() => document.cookie.includes('OptanonConsent=rifiutato'), null, { timeout: 8_000 });
      await openAndRead(run.app, () => rightClickTab(run.shell), 'Cookie non necessari rifiutati');
      await modo(run, 'privacy');
      await sleep(2000);
      await run.app.evaluate(async ({ session }) => { await session.defaultSession.cookies.flushStore(); });
    } finally {
      await chiudiApp(run.app);
    }
    run = await avviaFilo(userData);
    try {
      // Il rifiuto fatto in Automatico è ancora sul disco, anche ripartiti in Privacy.
      const salvato = await run.app.evaluate(async () => globalThis.SN_STORAGE.getRaw('cookieSites', null));
      expect(salvato && salvato['127.0.0.1'] && salvato['127.0.0.1'].rejected).toBe(true);
      await modo(run, 'default');
      const b = await run.open(url);
      await sleep(1500);
      expect(await b.evaluate(() => !!document.getElementById('onetrust-banner-sdk'))).toBe(false);
      const menu = await openAndRead(run.app, () => rightClickTab(run.shell), 'Cookie non necessari rifiutati');
      expect(menu).toContain('Mostra il banner dei cookie');
    } finally {
      await chiudiApp(run.app);
    }
  } finally {
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

test('rifiuto in Automatico, visita dello stesso sito in Privacy, ritorno ad Automatico e riavvio: il rifiuto e la voce del menu restano', async ({ testServer }) => {
  test.setTimeout(150_000);
  const userData = cartellaTemporanea('filo-test-');
  const modo = (run, mode) => run.app.evaluate((_e, m) => globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { mode: m } } }), mode);
  const url = testServer.html(RICORDA);
  try {
    let run = await avviaFilo(userData);
    try {
      const a = await run.open(url);
      await a.waitForFunction(() => document.cookie.includes('OptanonConsent=rifiutato'), null, { timeout: 8_000 });
      await openAndRead(run.app, () => rightClickTab(run.shell), 'Cookie non necessari rifiutati');
      await modo(run, 'privacy');
      await sleep(1000);
      // In Privacy il sito riparte da un barattolo suo: il banner torna e Filo lo rifiuta lì.
      const b = await run.open(url);
      await b.waitForFunction(() => document.cookie.includes('OptanonConsent=rifiutato'), null, { timeout: 10_000 });
      await sleep(1500);
      await modo(run, 'default');
      await sleep(2000);
      await run.app.evaluate(async ({ session }) => { await session.defaultSession.cookies.flushStore(); });
    } finally {
      await chiudiApp(run.app);
    }
    run = await avviaFilo(userData);
    try {
      const salvato = await run.app.evaluate(async () => globalThis.SN_STORAGE.getRaw('cookieSites', null));
      expect(salvato && salvato['127.0.0.1'] && salvato['127.0.0.1'].rejected).toBe(true);
      const c = await run.open(url);
      await sleep(1500);
      expect(await c.evaluate(() => !!document.getElementById('onetrust-banner-sdk'))).toBe(false);
      const menu = await openAndRead(run.app, () => rightClickTab(run.shell), 'Cookie non necessari rifiutati');
      expect(menu).toContain('Mostra il banner dei cookie');
    } finally {
      await chiudiApp(run.app);
    }
  } finally {
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

// ── #1279.4, la regola per forma: un comando solo, senza scritta fuori da lui, è un collegamento ────────

const PER_FORMA = {
  icona: `<title>ICONA</title><style>body{margin:0} .page{height:2000px}</style><div class="page">contenuto</div>
    <button class="riapri-consenso" aria-label="Preferenze cookie"
      style="position:fixed;bottom:12px;left:12px;width:44px;height:44px;border-radius:50%;background:#eee;z-index:99">
      <svg width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg></button>`,
  scritta: `<title>SCRITTA</title><style>body{margin:0} .page{height:2000px}</style><div class="page">contenuto</div>
    <div class="riapri-consenso" style="position:fixed;bottom:0;right:80px;padding:6px 12px;background:#eee;z-index:99">
      <a href="#" role="button" onclick="return false">Preferenze privacy</a></div>`,
  banner: `<title>UN_PULSANTE</title><style>body{margin:0} .page{height:2000px}</style><div class="page">contenuto</div>
    <div class="riapri-consenso" style="position:fixed;bottom:0;left:0;right:0;height:80px;background:#fff;z-index:99">
      <p>Usiamo i cookie per la pubblicità.</p><button onclick="window.__acc=1">OK</button></div>`,
};

for (const [nome, html, resta] of [
  ['icona fissa senza scritta, che la lista nomina', PER_FORMA.icona, true],
  ['linguetta con la sola scritta del suo collegamento, che la lista nomina', PER_FORMA.scritta, true],
  ['banner vero con la scritta fuori dal suo unico pulsante «OK»', PER_FORMA.banner, false],
]) {
  test(`per forma, ${nome}: ${resta ? 'resta, e il menu non dice «Banner nascosto»' : 'nascosto, senza accettare'}`, async ({ app, openTab, testServer, shell }) => {
    test.setTimeout(60_000);
    await app.evaluate(() => globalThis.__filoCookieBanners.setListForTest('##.riapri-consenso'));
    const page = await testServer.openReady(openTab, html);
    const visibile = () => page.evaluate(() => getComputedStyle(document.querySelector('.riapri-consenso')).display !== 'none');
    if (resta) {
      await sleep(5000);
      expect(await visibile()).toBe(true);
      expect((await tabCookies(shell))?.hidden).toBeFalsy();
    } else {
      await expect.poll(visibile, { timeout: 12_000 }).toBe(false);
      await expect.poll(async () => (await tabCookies(shell))?.hidden, { timeout: 6_000 }).toBe(true);
      expect(await page.evaluate(() => window.__acc || null)).toBeNull();
    }
  });
}

// ── #1279.1: dalla chat, per il sito della scheda ─────────────────────────────────────────────────────

async function dallaChat(home, valore) {
  const corsa = home.evaluate((v) => window.__filoSidebarTest.runFiloAction(
    { type: 'IMPOSTA_PREFERENZA', chiave: 'siti_con_banner', valore: v }), valore);
  // A Normale il costo 2 può partire da solo: la conferma si dà solo se compare.
  const fine = await Promise.race([corsa.then(() => 'fatto'), home.locator(CONFIRM_HOST).waitFor({ timeout: 10_000 }).then(() => 'conferma', () => 'fatto')]);
  if (fine === 'conferma') {
    // Abbassare una difesa si conferma scrivendo le parole del riquadro; OK si accende dopo aver letto il testo fino in fondo (#592).
    await expect.poll(() => home.evaluate(() => {
      const T = window.SN_CONFIRM_UI._test;
      T.scrollToEnd();
      const parole = /^Scrivi (.+) per procedere$/.exec((T.state() && T.state().etichetta) || '');
      if (T.state() && T.state().hasInput) T.fill(parole ? parole[1] : '');
      return T.click('ok') || T.click('danger');
    }), { timeout: 8_000 }).toBe(true);
  }
  await corsa;
}

test('in chat «fammi rivedere il banner su questo sito» lo riporta, «torna a rifiutarli qui» lo rifiuta di nuovo', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(90_000);
  // Un nome di dominio come quelli veri: l'elenco a parole non prende gli indirizzi numerici.
  const page = await testServer.openReady(openTab, RICORDA, { pubblico: true });
  await page.waitForFunction(() => document.cookie.includes('OptanonConsent=rifiutato'), null, { timeout: 8_000 });
  const home = await openTab('filo://newtab/');
  await home.evaluate(() => window.SN_SIDEBAR.open());

  await dallaChat(home, 'aggiungi questo sito');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cookies.bannerSites), { timeout: 6_000 })
    .toEqual(['sito-pubblico.test']);
  await expect.poll(() => page.evaluate(() => !!document.getElementById('onetrust-banner-sdk')).catch(() => false), { timeout: 10_000 }).toBe(true);
  await sleep(1500);
  expect(await page.evaluate(() => !!document.getElementById('onetrust-banner-sdk'))).toBe(true);
  expect(await page.evaluate(() => document.cookie)).toContain('sessione=utente');
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cookies.mode || 'default')).toBe('default');

  await dallaChat(home, 'togli questo sito');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cookies.bannerSites), { timeout: 6_000 })
    .toEqual([]);
  await expect.poll(() => page.evaluate(() => document.cookie).catch(() => ''), { timeout: 12_000 }).toContain('OptanonConsent=rifiutato');
  expect(await page.evaluate(() => !!document.getElementById('onetrust-banner-sdk'))).toBe(false);
});
