// #759 — «Resta connesso qui» con la privacy massima dei cookie: la proposta dopo un accesso riuscito, la voce
// del menu della scheda, l'azione della chat. Il sito di prova tiene l'accesso in un cookie col suo server:
// le asserzioni guardano se il sito riconosce l'utente, non solo l'elenco dei fidati.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { createServer } from 'node:http';
import { rmSync, mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Un sito con l'accesso vero: password giusta → cookie di sessione persistente e /home che saluta.
async function sitoConAccesso() {
  const sessioni = new Set();
  const visite = new Map();
  const modulo = (errore) => `<!doctype html><html><head><title>Accedi</title></head><body style="padding:30px">
    ${errore ? '<p id="errore">Password sbagliata</p>' : ''}
    <form method="post" action="/login"><input name="u" value="sara"> <input id="pw" type="password" name="p">
    <button id="entra">Entra</button></form></body></html>`;
  // La finestrella verso la pagina d'accesso di un altro sito (`localhost` per chi sta su 127.0.0.1), con ritorno a `torna`.
  const apri = (id, testo, query) => `<button id="${id}" onclick="window.open('http://localhost:' + location.port + '/oauth/authorize?client_id=x&torna=' + encodeURIComponent(location.origin) + '${query}', 'accesso', 'width=420,height=420')">${testo}</button>`;
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    visite.set(u.pathname, (visite.get(u.pathname) || 0) + 1);
    const sid = ((req.headers.cookie || '').match(/(?:^|;\s*)sid=([^;]+)/) || [])[1];
    const dentro = !!sid && sessioni.has(sid);
    const html = (corpo) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(corpo); };
    // Il negozio apre la sessione alla prima visita; l'accesso le cambia solo il valore (#1725.1).
    if (u.pathname === '/negozio') {
      const testa = { 'Content-Type': 'text/html; charset=utf-8' };
      if (!sid) testa['Set-Cookie'] = `sid=ospite-${Math.random().toString(36).slice(2)}; Max-Age=86400; Path=/; HttpOnly`;
      res.writeHead(200, testa);
      res.end(`<!doctype html><html><head><title>Negozio</title></head><body style="padding:30px">
        ${dentro ? '<h1 id="dentro">Ciao Sara</h1>' : ''}
        ${apri('google-chiude', 'Continua con Google', '&chiudi=1')}
        ${apri('google-resta', 'Accedi con Google', '')}
        ${apri('google-avvisa', 'Entra con Google', '&chiudi=1&avvisa=1')}
        <button id="google-sito" onclick="window.open('/auth/inizio', 'accesso', 'width=420,height=420')">Accedi</button>
        <button id="gis" onclick="gis('passa')">Accedi con un clic</button>
        <button id="gis-annulla" onclick="gis('annulla')">Accedi con un clic</button>
        <button id="gis-memoria" onclick="gis('memoria')">Accedi con un clic</button>
        <script>addEventListener('message', (e) => { if (e.data === 'dentro') location.href = '/home'; });
          // L'esito passato alla pagina col messaggio (#1725.2): il fornitore sta sull'altro nome della macchina.
          const gis = (modo) => window.open('http://' + (location.hostname === 'localhost' ? '127.0.0.1' : 'localhost') + ':' + location.port
            + '/oauth/gis?modo=' + modo + '&torna=' + encodeURIComponent(location.origin), 'accesso', 'width=420,height=420');
          const entra = () => { if (!document.getElementById('dentro')) document.body.insertAdjacentHTML('afterbegin', '<h1 id="dentro">Ciao Sara</h1>'); };
          addEventListener('message', async (e) => {
            const m = e.data && e.data.gis;
            if (m === 'passa') { const r = await fetch('/sessione', { method: 'POST', body: 'credenziale' }); if (r.ok) entra(); }
            // Come Firebase: l'accesso resta nella memoria della pagina, nessun cookie.
            if (m === 'memoria') { localStorage.setItem('firebase:authUser:prova', JSON.stringify({ uid: 'sara' })); entra(); }
          });</script>
        </body></html>`);
      return;
    }
    // Il pulsante del fornitore che passa l'esito (la credenziale o l'«Annulla») alla pagina e si chiude da sé.
    if (u.pathname === '/oauth/gis') {
      html(`<!doctype html><title>Scegli un account</title><p>Account</p><script>setTimeout(() => {
        try { window.opener.postMessage({ gis: ${JSON.stringify(u.searchParams.get('modo'))} }, ${JSON.stringify(u.searchParams.get('torna'))}); } catch (_) {}
        window.close(); }, 400);</script>`);
      return;
    }
    // Il server del sito apre la sessione dalla credenziale in qualche secondo.
    if (u.pathname === '/sessione' && req.method === 'POST') {
      req.resume();
      setTimeout(() => {
        const nuovo = Math.random().toString(36).slice(2);
        sessioni.add(nuovo);
        res.writeHead(200, { 'Content-Type': 'text/plain', 'Set-Cookie': `sid=${nuovo}; Max-Age=86400; Path=/; HttpOnly` });
        res.end('ok');
      }, 3000);
      return;
    }
    // Il sito passa da sé prima della pagina d'accesso e apre la sua sessione per ricordarsi la risposta che aspetta.
    if (u.pathname === '/auth/inizio') {
      res.writeHead(302, {
        'Set-Cookie': `connect.sid=${Math.random().toString(36).slice(2)}; Path=/; HttpOnly`,
        Location: `http://localhost:${server.address().port}/oauth/authorize?client_id=x`,
      });
      res.end();
      return;
    }
    // La pagina d'accesso del fornitore: mostrata, poi il ritorno al sito. `ferma`: l'utente non va avanti.
    if (u.pathname === '/oauth/authorize' && u.searchParams.get('torna')) {
      const dopo = `${u.searchParams.get('torna')}/oauth/fine?${u.searchParams.get('chiudi') ? 'chiudi=1&' : ''}${u.searchParams.get('avvisa') ? 'avvisa=1' : ''}`;
      const vai = u.searchParams.get('ferma') ? '' : `<script>setTimeout(() => { location.href = ${JSON.stringify(dopo)}; }, 400)</script>`;
      html(`<!doctype html><title>Scegli un account</title><p>Account</p>${vai}`);
      return;
    }
    // Una pagina di un dominio di Google con l'accesso nella finestrella: fornitore `idp`, ritorno su `torna`.
    if (u.pathname === '/g') {
      const verso = `http://${u.searchParams.get('idp')}:${server.address().port}/oauth/authorize?client_id=x&torna=${encodeURIComponent(u.searchParams.get('torna'))}`;
      html(`<!doctype html><title>Google</title><body style="padding:30px"><script>const verso = ${JSON.stringify(verso)};
        const apri = (extra) => window.open(verso + extra, 'accesso', 'width=420,height=420');</script>
        <button id="google-g" onclick="apri('')">Accedi</button> <button id="google-g-ferma" onclick="apri('&ferma=1')">Accedi</button></body>`);
      return;
    }
    // Il ritorno sul sito: la sessione diventa quella di chi è entrato. `chiudi`: la pagina chiude la finestrella;
    // `avvisa`: prima lo dice alla scheda, che reagisce da sé.
    if (u.pathname === '/oauth/fine') {
      const nuovo = Math.random().toString(36).slice(2);
      sessioni.add(nuovo);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': `sid=${nuovo}; Max-Age=86400; Path=/; HttpOnly` });
      res.end(`<!doctype html><title>Fatto</title><p id="fatto">Sei dentro</p><script>
        ${u.searchParams.get('avvisa') ? "try { window.opener.postMessage('dentro', '*'); } catch (_) {}" : ''}
        ${u.searchParams.get('chiudi') ? 'setTimeout(() => window.close(), 300);' : ''}</script>`);
      return;
    }
    // Un cookie che il sito mette mentre una scheda aspetta il passaggio a «Resta connesso» (#1725.1).
    if (u.pathname === '/rinnova') {
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Set-Cookie': `rinnovato=${u.searchParams.get('v')}; Max-Age=86400; Path=/` });
      res.end('ok');
      return;
    }
    if (req.method === 'POST' && u.pathname === '/login') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        if (new URLSearchParams(body).get('p') !== 'giusta') { html(modulo(true)); return; }
        const nuovo = Math.random().toString(36).slice(2);
        sessioni.add(nuovo);
        res.writeHead(302, { 'Set-Cookie': `sid=${nuovo}; Max-Age=86400; Path=/; HttpOnly`, Location: '/home' });
        res.end();
      });
      return;
    }
    // «Continua con Google» finto: la finestrella d'accesso e il ritorno che apre la sessione.
    // Il modulo d'accesso in un riquadro, come su icloud.com.
    if (u.pathname === '/cornice') {
      html('<!doctype html><html><head><title>Servizio</title></head><body><iframe id="f" src="/login" style="width:500px;height:240px"></iframe></body></html>');
      return;
    }
    if (u.pathname === '/pubblica') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'visita=1; Path=/; HttpOnly' });
      res.end(`<!doctype html><html><head><title>Benvenuto</title></head><body style="padding:30px">
        ${dentro ? '<h1 id="dentro">Ciao Sara</h1>' : ''}
        <button id="google" onclick="window.open('/oauth/authorize?client_id=x&redirect_uri=y', 'accesso', 'width=420,height=420')">Continua con Google</button>
        <button id="google-entra" onclick="window.open('/oauth/authorize?client_id=x&redirect_uri=y&entra=1', 'accesso', 'width=420,height=420')">Entra con Google</button>
        <button id="google-token" onclick="window.open('/oauth/authorize?client_id=x&redirect_uri=y&token=1', 'accesso', 'width=420,height=420')">Accedi</button>
        <button id="google-lenta" onclick="window.open('/oauth/authorize?client_id=x&redirect_uri=y&entra=1&dopo=4000', 'accesso', 'width=420,height=420')">Entra piano</button>
        <input id="campo" placeholder="Un commento">
        ${u.searchParams.get('vivo') ? '<script>setInterval(() => fetch(\'/ping\'), 300)</script>' : ''}
        </body></html>`);
      return;
    }
    // La finestrella che fa l'accesso da sé (#1629): mette il cookie della sessione e si chiude, senza dirlo alla pagina.
    if (u.pathname === '/oauth/authorize' && u.searchParams.get('entra') === '1') {
      const nuovo = Math.random().toString(36).slice(2);
      sessioni.add(nuovo);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': `sid=${nuovo}; Max-Age=86400; Path=/; HttpOnly` });
      res.end(`<!doctype html><title>Fatto</title><p>Accesso fatto</p><script>setTimeout(() => window.close(), ${Number(u.searchParams.get('dopo')) || 400})</script>`);
      return;
    }
    // Come quasi ogni pagina d'accesso, mette il token del modulo anche a chi non entra (#1725).
    if (u.pathname === '/oauth/authorize' && u.searchParams.get('token') === '1') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': `csrftoken=${Math.random().toString(36).slice(2)}; Path=/; HttpOnly` });
      res.end('<!doctype html><title>Scegli un account</title><p>Account</p>');
      return;
    }
    if (u.pathname === '/oauth/authorize') { html('<!doctype html><title>Scegli un account</title><p>Account</p>'); return; }
    // Il sito che rinnova da sé la sessione a ogni richiesta, come molti framework.
    if (u.pathname === '/ping') {
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Set-Cookie': `XSRF-TOKEN=${Math.random().toString(36).slice(2)}; Path=/` });
      res.end('ok');
      return;
    }
    // Un commento pubblicato con la pagina dell'esito, senza rimandare a un'altra pagina.
    if (u.pathname === '/commenta' && req.method === 'POST') {
      html('<!doctype html><title>Pubblicato</title><p id="pubblicato">Commento pubblicato</p><a id="vai" href="/home">Casa</a>');
      return;
    }
    if (u.pathname === '/commenta') {
      html(`<!doctype html><title>Commenta</title><body style="padding:30px"><form method="post" action="/commenta">
        <input id="campo" name="testo" placeholder="Il tuo commento"> <button id="manda">Pubblica</button></form></body>`);
      return;
    }
    // Una pagina del sito con un campo da scrivere (#759.2).
    if (u.pathname === '/modulo') {
      html(`<!doctype html><html><head><title>Modulo</title></head><body style="padding:30px">
        <input id="campo" placeholder="Scrivi qui"> <a id="vai" href="/home">Casa</a></body></html>`);
      return;
    }
    if (u.pathname === '/oauth-ritorno') {
      const nuovo = Math.random().toString(36).slice(2);
      sessioni.add(nuovo);
      res.writeHead(302, { 'Set-Cookie': `sid=${nuovo}; Max-Age=86400; Path=/; HttpOnly`, Location: '/home' });
      res.end();
      return;
    }
    if (u.pathname === '/esci') {
      res.writeHead(302, { 'Set-Cookie': 'sid=; Max-Age=0; Path=/', Location: '/login' });
      res.end();
      return;
    }
    if (u.pathname === '/home' && dentro) {
      html(`<!doctype html><html><head><title>Casa</title></head><body style="padding:30px"><h1 id="dentro">Ciao Sara</h1>
        <script>if (!localStorage.getItem('tema')) localStorage.setItem('tema', 'scuro-' + Date.now());</script></body></html>`);
      return;
    }
    html(modulo(false));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return {
    port,
    a: `http://127.0.0.1:${port}`,
    b: `http://localhost:${port}`,
    visite: (percorso) => visite.get(percorso) || 0,
    chiudi: () => new Promise((r) => { try { server.closeAllConnections?.(); } catch (_) {} server.close(r); }),
  };
}

// `margine`: quanto aspetta Filo prima di buttare il jar di un sito che nessuna scheda usa più (#756).
async function privacy(app, margine) {
  await app.evaluate(async (_e, ms) => {
    await globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { mode: 'privacy' } } });
    if (ms != null) globalThis.__filoCookies.impostaMargineUscita(ms);
  }, margine);
}

async function apri(app, shell, url) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  return pagina(app, url);
}

// La pagina della scheda su `prefisso`: dopo uno spostamento di jar la vista è nuova, quindi si ricerca.
async function pagina(app, prefisso, { timeout = 15_000 } = {}) {
  const scade = Date.now() + timeout;
  while (Date.now() < scade) {
    const p = app.windows().find((w) => { try { return w.url().startsWith(prefisso); } catch (_) { return false; } });
    if (p) {
      try {
        await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 4000 });
        return p;
      } catch (_) { /* vista sostituita mentre si caricava: si riprova */ }
    }
    await sleep(100);
  }
  throw new Error(`nessuna scheda su ${prefisso}`);
}

async function chiudiScheda(app, shell, prefisso) {
  const { tabs } = await shell.evaluate(() => window.filoShell.tabs.snapshot());
  const scheda = tabs.find((t) => String(t.url).startsWith(prefisso));
  await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);
  await expect.poll(() => partizioneDi(app, prefisso)).toBe(undefined);
}

// Un clic su un link del sito dopo il cambio: la scheda non deve uscire dal sito (#756.2).
async function cliccaNelSito(app, prefisso) {
  await (await pagina(app, prefisso)).evaluate(() => { location.href = '/home?dopo=' + Date.now(); });
  await dentro(app, `${prefisso}/home?dopo=`);
}

async function accedi(page, password = 'giusta') {
  await page.locator('#pw').fill(password);
  await page.locator('#entra').click();
}

async function dentro(app, prefisso) {
  await expect.poll(async () => {
    try { return await (await pagina(app, prefisso, { timeout: 3000 })).locator('#dentro').count(); } catch (_) { return -1; }
  }, { timeout: 15_000 }).toBe(1);
}

const fidati = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cookies.trustedSites);

const partizioneDi = (app, prefisso) => app.evaluate(({ BrowserWindow }, pre) => {
  for (const w of BrowserWindow.getAllWindows()) {
    for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
      if (String(t.url || '').startsWith(pre)) return t.partition || null;
    }
  }
  return undefined;
}, prefisso);

const cookieNelJar = (app, partizione) => app.evaluate(async ({ session }, p) =>
  (await session.fromPartition(p).cookies.get({})).map((c) => c.name), partizione);

// La vista che disegna gli avvisi sopra la pagina, per chi lancia Filo da sé.
async function vistaAvvisi(app) {
  const scade = Date.now() + 10_000;
  while (Date.now() < scade) {
    const p = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/avvisi.html'); } catch (_) { return false; } });
    if (p) return p;
    await sleep(100);
  }
  throw new Error('la vista degli avvisi non è nata');
}

async function proposta(vista, sito) {
  const carta = vista.locator('.shell-notif.show', { hasText: `Hai fatto l'accesso a ${sito}` });
  await expect(carta).toBeVisible({ timeout: 15_000 });
  return carta;
}

async function accetta(carta) {
  const sì = carta.locator('.shell-notif-action', { hasText: 'Tieni l\'accesso' });
  await expect(sì).toBeEnabled({ timeout: 4000 });
  await sì.click();
}

// ── la proposta ────────────────────────────────────────────────────────────

test('dopo l\'accesso Filo propone di restare connessi; accettata, il sito riconosce l\'utente chiudendo la scheda e riaprendo Filo', async () => {
  test.setTimeout(150_000);
  const sito = await sitoConAccesso();
  const userData = cartellaTemporanea('filo-connesso-');
  const lancia = () => electron.launch({
    args: [...argomentiScala, '.'],
    cwd: ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
  });
  let app = await lancia();
  try {
    let shell = await primaFinestra(app);
    await privacy(app);

    // Il secondo sito non accetta: serve da controprova dopo il riavvio.
    await accedi(await apri(app, shell, `${sito.b}/login`));
    await dentro(app, `${sito.b}/home`);

    await accedi(await apri(app, shell, `${sito.a}/login`));
    await dentro(app, `${sito.a}/home`);
    const prima = await (await pagina(app, `${sito.a}/home`)).evaluate(() => localStorage.getItem('tema'));
    expect(prima).toMatch(/^scuro-/);
    const vista = await vistaAvvisi(app);
    await accetta(await proposta(vista, '127.0.0.1'));
    await expect(vista.locator('.shell-notif.show', { hasText: 'Filo tiene il tuo accesso a 127.0.0.1' })).toBeVisible({ timeout: 10_000 });

    await expect.poll(() => fidati(app)).toEqual(['127.0.0.1']);
    // La scheda è già nel posto che resta, con l'accesso e la memoria della pagina di prima.
    await expect.poll(() => partizioneDi(app, `${sito.a}/`)).toBe('persist:filo-priv-127.0.0.1');
    await dentro(app, `${sito.a}/home`);
    expect(await (await pagina(app, `${sito.a}/home`)).evaluate(() => localStorage.getItem('tema'))).toBe(prima);
    expect(await cookieNelJar(app, 'persist:filo-priv-127.0.0.1')).toContain('sid');

    // Chiusa la scheda e riaperto il sito: ancora dentro.
    const { tabs } = await shell.evaluate(() => window.filoShell.tabs.snapshot());
    const scheda = tabs.find((t) => String(t.url).startsWith(sito.a));
    await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);
    await expect.poll(() => partizioneDi(app, `${sito.a}/`)).toBe(undefined);
    await apri(app, shell, `${sito.a}/home`);
    await dentro(app, `${sito.a}/home`);

    await chiudiApp(app);
    app = await lancia();
    shell = await primaFinestra(app);
    await apri(app, shell, `${sito.a}/home`);
    await dentro(app, `${sito.a}/home`);
    expect(await (await pagina(app, `${sito.a}/home`)).evaluate(() => localStorage.getItem('tema'))).toBe(prima);
    // Controprova: il sito non fidato ha perso tutto con la chiusura.
    const altro = await apri(app, shell, `${sito.b}/home`);
    await expect(altro.locator('#pw')).toBeVisible();
  } finally {
    await chiudiApp(app);
    await sito.chiudi();
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

test('la proposta non parte con la password sbagliata e, chiusa, non torna su quel sito', async ({ app, shell, avvisi }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  try {
    await privacy(app);
    const page = await apri(app, shell, `${sito.a}/login`);
    await accedi(page, 'sbagliata');
    await expect(page.locator('#errore')).toBeVisible();
    await sleep(2500);
    expect(await shell.locator('.shell-notif', { hasText: 'Hai fatto l\'accesso' }).count()).toBe(0);

    await accedi(page, 'giusta');
    await dentro(app, `${sito.a}/home`);
    const vista = await avvisi();
    const carta = await proposta(vista, '127.0.0.1');
    mkdirSync(SHOTS, { recursive: true });
    for (const tema of ['light', 'dark']) {
      await shell.emulateMedia({ colorScheme: tema });
      await sleep(300);
      await vista.screenshot({ path: join(SHOTS, `resta-connesso-proposta-${tema}.png`) });
    }
    await carta.locator('.shell-notif-close').click();
    await expect(shell.locator('.shell-notif', { hasText: 'Hai fatto l\'accesso' })).toHaveCount(0, { timeout: 4000 });

    // Esce e rientra: niente proposta per lo stesso sito. Un altro sito la riceve, quindi Filo stava guardando.
    const home = await pagina(app, `${sito.a}/home`);
    await home.evaluate(() => { location.href = '/esci'; });
    await accedi(await pagina(app, `${sito.a}/login`), 'giusta');
    await dentro(app, `${sito.a}/home`);
    await accedi(await apri(app, shell, `${sito.b}/login`), 'giusta');
    await dentro(app, `${sito.b}/home`);
    await proposta(vista, 'localhost');
    expect(await shell.locator('.shell-notif', { hasText: 'accesso a 127.0.0.1' }).count()).toBe(0);
    expect(await fidati(app)).toEqual([]);
  } finally {
    await sito.chiudi();
  }
});

test('«Continua con Google»: la proposta arriva quando il sito reagisce all\'accesso, non se la finestrella si chiude e basta', async ({ app, shell, avvisi }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  try {
    await privacy(app);
    const page = await apri(app, shell, `${sito.a}/pubblica`);
    const finestrella = async () => {
      await page.locator('#google').click();
      let w = null;
      await expect.poll(() => {
        w = app.windows().find((x) => { try { return x.url().includes('/oauth/authorize'); } catch (_) { return false; } });
        return !!w;
      }, { timeout: 10_000 }).toBe(true);
      return w;
    };
    // Chiusa senza accedere: la pagina resta com'era, e niente proposta.
    await finestrella();
    await chiudiComeUtente(app, '/oauth/authorize');
    await sleep(5000);
    expect(await shell.locator('.shell-notif', { hasText: 'Hai fatto l\'accesso' }).count()).toBe(0);

    // Accesso vero: la finestrella si chiude e il sito apre la sessione.
    const seconda = await finestrella();
    await seconda.evaluate(() => window.close());
    await page.evaluate(() => { location.href = '/oauth-ritorno'; });
    await dentro(app, `${sito.a}/home`);
    await proposta(await avvisi(), '127.0.0.1');

    // Nella scheda stessa: sito → fornitore d'identità → di nuovo il sito. Un fornitore vero non si raggiunge da
    // qui (la sua porta è la 443), quindi i due passaggi di indirizzo si danno al gestore delle schede.
    const altra = await apri(app, shell, `${sito.b}/pubblica`);
    const passa = (prima, dopo) => app.evaluate(({ BrowserWindow }, { pre, prima, dopo }) => {
      for (const w of BrowserWindow.getAllWindows()) {
        const tm = w._filoTabs;
        const t = tm && tm.tabs.find((x) => String(x.url || '').startsWith(pre));
        if (t) { tm._accessoDaNavigazione(t, prima, dopo || t.url); return true; }
      }
      return false;
    }, { pre: sito.b, prima, dopo });
    expect(await passa(`${sito.b}/pubblica`, 'https://accounts.google.com/o/oauth2/v2/auth?client_id=x')).toBe(true);
    await altra.evaluate(() => { location.href = '/oauth-ritorno'; });
    await dentro(app, `${sito.b}/home`);
    expect(await passa('https://accounts.google.com/signin/oauth/consent', null)).toBe(true);
    await proposta(await avvisi(), 'localhost');
  } finally {
    await sito.chiudi();
  }
});

// ── il menu della scheda ───────────────────────────────────────────────────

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

async function tryClick(app, label) {
  for (const w of app.windows()) {
    try {
      const r = await w.evaluate((l) => {
        const btn = [...document.querySelectorAll('button.item')].find((b) => b.textContent.trim() === l);
        if (!btn) return false;
        btn.click();
        return true;
      }, label);
      if (r) return true;
    } catch (_) {}
  }
  return false;
}

async function scegliNelMenu(app, shell, label, finito) {
  await expect.poll(async () => {
    if (await finito()) return true;
    await rightClickTab(shell);
    for (let i = 0; i < 15; i++) { if (await tryClick(app, label)) break; await sleep(40); }
    await sleep(300);
    return finito();
  }, { timeout: 25_000, intervals: [200, 400, 800, 1200] }).toBe(true);
}

test('tasto destro sulla scheda: «Resta connesso qui» porta l\'accesso nel posto che resta, «Non restare connesso» lo lascia finché il sito è aperto, poi svuota il disco', async ({ app, shell, avvisi }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  try {
    await privacy(app, 800);
    await accedi(await apri(app, shell, `${sito.a}/login`));
    await dentro(app, `${sito.a}/home`);
    // La proposta c'è, ma l'utente passa dal menu.
    const vista = await avvisi();
    await proposta(vista, '127.0.0.1');

    await rightClickTab(shell);
    await expect.poll(async () => {
      for (const w of app.windows()) {
        try {
          if (await w.evaluate(() => !!document.body && document.body.textContent.includes('Tieni l\'accesso qui'))) {
            mkdirSync(SHOTS, { recursive: true });
            await w.screenshot({ path: join(SHOTS, 'resta-connesso-menu-scheda.png') });
            return true;
          }
        } catch (_) {}
      }
      return false;
    }, { timeout: 10_000 }).toBe(true);
    await shell.keyboard.press('Escape').catch(() => {});
    await scegliNelMenu(app, shell, 'Tieni l\'accesso qui', async () => (await fidati(app)).includes('127.0.0.1'));
    await expect.poll(() => partizioneDi(app, `${sito.a}/`)).toBe('persist:filo-priv-127.0.0.1');
    await dentro(app, `${sito.a}/home`);
    expect(await cookieNelJar(app, 'persist:filo-priv-127.0.0.1')).toContain('sid');
    await expect(vista.locator('.shell-notif.show', { hasText: 'Filo tiene il tuo accesso a 127.0.0.1' })).toBeVisible({ timeout: 10_000 });
    await cliccaNelSito(app, sito.a);

    await scegliNelMenu(app, shell, 'Non tenere l\'accesso', async () => (await fidati(app)).length === 0);
    await expect.poll(() => partizioneDi(app, `${sito.a}/`)).toMatch(/^filo-priv-127\.0\.0\.1(~\d+)?$/);
    await expect(vista.locator('.shell-notif.show', { hasText: 'l\'accesso finisce qualche minuto dopo' })).toBeVisible({ timeout: 10_000 });
    let snap = await shell.evaluate(() => window.filoShell.tabs.snapshot());
    expect(snap.tabs.find((t) => String(t.url).startsWith(sito.a)).connesso).toEqual({ sito: '127.0.0.1', fidato: false });
    // Finché il sito è aperto l'utente resta dentro, anche cliccando; chiuso, sul disco non resta niente.
    await dentro(app, `${sito.a}/home`);
    await cliccaNelSito(app, sito.a);
    await sleep(1500);
    expect(await cookieNelJar(app, 'persist:filo-priv-127.0.0.1')).toContain('sid');
    await chiudiScheda(app, shell, sito.a);
    await expect.poll(() => cookieNelJar(app, 'persist:filo-priv-127.0.0.1'), { timeout: 10_000 }).toEqual([]);
    const riaperta = await apri(app, shell, `${sito.a}/home`);
    await expect(riaperta.locator('#pw')).toBeVisible();
    snap = await shell.evaluate(() => window.filoShell.tabs.snapshot());
    expect(snap.tabs.find((t) => String(t.url).startsWith(sito.a)).connesso).toEqual({ sito: '127.0.0.1', fidato: false });
  } finally {
    await sito.chiudi();
  }
});

// In Automatico l'accesso al sito resta da solo: la voce decide se i suoi contenuti incorporati in altri siti tengono
// i cookie (#758). La regola che lo dice è quella con cui #758 declassa un riquadro: declassaQui(servizio, ospite).
test('in Automatico niente proposta; la voce del menu protegge il sito incorporato altrove e «Non restare connesso» toglie anche un sito dove sei entrato', async ({ app, shell, avvisi }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  const declassato = () => app.evaluate(() => globalThis.__filoCookieIncorporati.declassaQui('127.0.0.1', 'localhost'));
  const entrati = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cookies.loggedSites || []);
  const voce = async () => {
    const snap = await shell.evaluate(() => window.filoShell.tabs.snapshot());
    const t = snap.tabs.find((x) => String(x.url).startsWith(sito.a));
    return t ? t.connesso : undefined;
  };
  try {
    await accedi(await apri(app, shell, `${sito.a}/login`));
    await dentro(app, `${sito.a}/home`);
    await sleep(2500);
    expect(await shell.locator('.shell-notif', { hasText: 'Hai fatto l\'accesso' }).count()).toBe(0);
    // Un sito dove Filo non ha visto un accesso: la voce lo propone.
    await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { loggedSites: [] } } }));
    await expect.poll(voce).toEqual({ sito: '127.0.0.1', fidato: false });

    await scegliNelMenu(app, shell, 'Tieni l\'accesso qui', async () => (await fidati(app)).includes('127.0.0.1'));
    const vista = await avvisi();
    await expect(vista.locator('.shell-notif.show', { hasText: 'Filo tiene il tuo accesso a 127.0.0.1 anche nei suoi contenuti dentro altri siti' })).toBeVisible({ timeout: 10_000 });
    // In Automatico il sito resta nel posto di sempre: nessun jar suo, nessun ricaricamento.
    expect(await partizioneDi(app, `${sito.a}/`)).toBe(null);
    await expect.poll(voce).toEqual({ sito: '127.0.0.1', fidato: true });
    await chiudiScheda(app, shell, sito.a);
    expect(await declassato()).toBe(false);

    await apri(app, shell, `${sito.a}/home`);
    await dentro(app, `${sito.a}/home`);
    await scegliNelMenu(app, shell, 'Non tenere l\'accesso', async () => (await fidati(app)).length === 0);
    await expect(vista.locator('.shell-notif.show', { hasText: 'tengono i cookie solo per la visita' })).toBeVisible({ timeout: 10_000 });
    await chiudiScheda(app, shell, sito.a);
    expect(await declassato()).toBe(true);

    // Un sito dove Filo ti ha visto entrare è già connesso: la voce dice «Non tenere l'accesso» e lo toglie da lì.
    await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { loggedSites: ['127.0.0.1'] } } }));
    await apri(app, shell, `${sito.a}/home`);
    await expect.poll(voce).toEqual({ sito: '127.0.0.1', fidato: true });
    await scegliNelMenu(app, shell, 'Non tenere l\'accesso', async () => (await entrati()).length === 0);
    expect(await fidati(app)).toEqual([]);
    await expect.poll(voce).toEqual({ sito: '127.0.0.1', fidato: false });
    await chiudiScheda(app, shell, sito.a);
    expect(await declassato()).toBe(true);

    // In Manuale Filo non tocca i cookie: la voce non c'è.
    await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { mode: 'manual' } } }));
    await apri(app, shell, `${sito.a}/home`);
    await expect.poll(voce).toBe(null);
  } finally {
    await sito.chiudi();
  }
});

// ── la chat ─────────────────────────────────────────────────────────────────

const execAction = (app, action, opts) => app.evaluate((_e, [a, o]) => globalThis.SN_EXECUTE_FILO_ACTION(a, o), [action, opts]);

// Togliere un sito dai fidati rialza una difesa: la chat lo fa senza chiedere, o con l'OK se la soglia lo vuole.
async function eseguiDaChat(app, home, action) {
  const r = await execAction(app, action);
  if (r.executed) return r;
  expect(r.needsConfirm).toBeGreaterThan(0);
  return home.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a }), action);
}

test('in chat «resta connesso su» aggiunge il sito con la conferma, e «togli dai siti connessi» lo toglie', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  // In chat un sito si nomina col suo dominio: la fixture porta sito-pubblico.test sul server di prova.
  const base = `http://sito-pubblico.test:${sito.port}`;
  const nome = 'sito-pubblico.test';
  try {
    await privacy(app, 800);
    await accedi(await apri(app, shell, `${base}/login`));
    await dentro(app, `${base}/home`);
    const home = await openTab('filo://newtab/');

    const aggiungi = { type: 'IMPOSTA_PREFERENZA', chiave: 'resta connesso su', valore: `aggiungi ${nome}` };
    const r = await execAction(app, aggiungi, { richiesta: `resta connesso su ${nome}` });
    // Aggiungere abbassa la privacy massima: chiede l'OK come le altre impostazioni che allentano una difesa.
    expect(r.executed).toBe(false);
    expect(r.needsConfirm).toBeGreaterThanOrEqual(2);
    expect(await fidati(app)).toEqual([]);
    const c = await home.evaluate(([a, n]) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: [`resta connesso su ${n}`] }), [aggiungi, nome]);
    expect(c.executed).toBe(true);
    await expect.poll(() => fidati(app)).toEqual([nome]);
    await expect.poll(() => partizioneDi(app, `${base}/`)).toBe(`persist:filo-priv-${nome}`);
    await dentro(app, `${base}/home`);
    expect(await cookieNelJar(app, `persist:filo-priv-${nome}`)).toContain('sid');

    const togli = { type: 'IMPOSTA_PREFERENZA', chiave: 'siti connessi', valore: `togli ${nome}` };
    expect((await eseguiDaChat(app, home, togli)).executed).toBe(true);
    await expect.poll(() => fidati(app)).toEqual([]);
    await expect.poll(() => partizioneDi(app, `${base}/`)).toMatch(/^filo-priv-sito-pubblico\.test(~\d+)?$/);
    await dentro(app, `${base}/home`);
    await chiudiScheda(app, shell, base);
    await expect.poll(() => cookieNelJar(app, `persist:filo-priv-${nome}`), { timeout: 10_000 }).toEqual([]);
  } finally {
    await sito.chiudi();
  }
});

// ── un servizio su un sottodominio, un accesso in un riquadro ──────────────

test('«resta connesso su» un sottodominio vale per il sito intero, da chat, da Sicurezza e per una voce già salvata', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  const base = `http://sito-pubblico.test:${sito.port}`;
  const nome = 'sito-pubblico.test';
  try {
    await privacy(app, 800);
    await accedi(await apri(app, shell, `${base}/login`));
    await dentro(app, `${base}/home`);
    const home = await openTab('filo://newtab/');

    // Chat: come web.whatsapp.com per whatsapp.com.
    const aggiungi = { type: 'IMPOSTA_PREFERENZA', chiave: 'resta connesso su', valore: `aggiungi app.${nome}` };
    await execAction(app, aggiungi, { richiesta: `resta connesso su app.${nome}` });
    expect((await home.evaluate(([a, n]) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: [`resta connesso su app.${n}`] }), [aggiungi, nome])).executed).toBe(true);
    await expect.poll(() => fidati(app)).toEqual([nome]);
    await expect.poll(() => partizioneDi(app, `${base}/`)).toBe(`persist:filo-priv-${nome}`);
    await chiudiScheda(app, shell, base);
    await apri(app, shell, `${base}/home`);
    await dentro(app, `${base}/home`);

    const togli = { type: 'IMPOSTA_PREFERENZA', chiave: 'siti connessi', valore: `togli www.app.${nome}` };
    expect((await eseguiDaChat(app, home, togli)).executed).toBe(true);
    await expect.poll(() => fidati(app)).toEqual([]);

    // Un indirizzo salvato com'è scritto (web.…) vale per il sito intero: la scheda passa nel posto che resta.
    await home.evaluate((n) => chrome.runtime.sendMessage({ type: 'update_settings', settings: { security: { cookies: { trustedSites: [`web.${n}`] } } } }), nome);
    await expect.poll(() => partizioneDi(app, `${base}/`)).toBe(`persist:filo-priv-${nome}`);
    await dentro(app, `${base}/home`);

    // Una voce salvata prima della correzione vale lo stesso, e il menu della scheda la vede.
    await app.evaluate(async (_e, n) => {
      await globalThis.SN_STORAGE.updateSettings({ security: { cookies: { trustedSites: [] } } });
      await globalThis.__filoHandlers.applySettingsUpdate({});
      await globalThis.SN_STORAGE.updateSettings({ security: { cookies: { trustedSites: [`mail.${n}`] } } });
      await globalThis.__filoHandlers.applySettingsUpdate({});
    }, nome);
    await expect.poll(async () => {
      const snap = await shell.evaluate(() => window.filoShell.tabs.snapshot());
      const t = snap.tabs.find((x) => String(x.url).startsWith(base));
      return t && t.connesso;
    }).toEqual({ sito: nome, fidato: true });
  } finally {
    await sito.chiudi();
  }
});

test('un accesso fatto in un riquadro della pagina fa partire la proposta', async ({ app, shell, avvisi }) => {
  test.setTimeout(90_000);
  const sito = await sitoConAccesso();
  try {
    await privacy(app);
    const page = await apri(app, shell, `${sito.a}/cornice`);
    const riquadro = page.frameLocator('#f');
    await riquadro.locator('#pw').fill('giusta');
    await riquadro.locator('#entra').click();
    await expect(riquadro.locator('#dentro')).toBeVisible({ timeout: 15_000 });
    await accetta(await proposta(await avvisi(), '127.0.0.1'));
    await expect.poll(() => fidati(app)).toEqual(['127.0.0.1']);
  } finally {
    await sito.chiudi();
  }
});

// ── accesso con secondo fattore, accesso tenuto nella memoria della scheda ──

// Password, poi un passo intermedio: il codice in un campo, o la conferma sull'app senza campi (la pagina aspetta).
async function sitoConSecondoFattore() {
  const pre = new Set();
  const sessioni = new Set();
  let confermata = false;
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const ck = req.headers.cookie || '';
    const val = (n) => (ck.match(new RegExp(`(?:^|;\\s*)${n}=([^;]+)`)) || [])[1];
    const html = (c) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(c); };
    const entra = () => {
      const n = Math.random().toString(36).slice(2);
      sessioni.add(n);
      res.writeHead(302, { 'Set-Cookie': `sid=${n}; Max-Age=86400; Path=/; HttpOnly`, Location: '/home' });
      res.end();
    };
    if (req.method === 'POST' && u.pathname === '/login') {
      req.resume();
      req.on('end', () => {
        const n = Math.random().toString(36).slice(2);
        pre.add(n);
        res.writeHead(302, { 'Set-Cookie': `pre=${n}; Path=/; HttpOnly`, Location: u.searchParams.get('poi') || '/codice' });
        res.end();
      });
      return;
    }
    const aMetà = pre.has(val('pre'));
    if (u.pathname === '/codice' && aMetà) {
      if (req.method === 'POST') { req.resume(); req.on('end', entra); return; }
      html(`<!doctype html><html><head><title>Codice</title></head><body style="padding:30px"><p>Ti abbiamo mandato un codice.</p>
        <form method="post" action="/codice"><input id="codice" name="c" autocomplete="one-time-code" inputmode="numeric">
        <button id="conferma">Conferma</button></form></body></html>`);
      return;
    }
    if (u.pathname === '/accesso/mfa/attesa' && aMetà) {
      html(`<!doctype html><html><head><title>Conferma</title></head><body style="padding:30px"><p>Conferma l'accesso sull'app.</p>
        <script>setInterval(async () => { if ((await (await fetch('/stato')).text()) === 'si') location.href = '/accesso/mfa/fatto'; }, 300);</script></body></html>`);
      return;
    }
    if (u.pathname === '/stato') { html(confermata ? 'si' : 'no'); return; }
    if (u.pathname === '/accesso/mfa/fatto' && aMetà) { entra(); return; }
    if (u.pathname === '/home' && sessioni.has(val('sid'))) {
      html('<!doctype html><html><head><title>Conto</title></head><body style="padding:30px"><h1 id="dentro">Saldo</h1></body></html>');
      return;
    }
    // Un'applicazione che tiene l'accesso nella memoria della scheda (sessionStorage), come quelle con l'accesso Microsoft.
    if (u.pathname === '/app') {
      html(`<!doctype html><html><head><title>App</title></head><body style="padding:30px"><div id="out"></div><script>
        const out = document.getElementById('out');
        if (sessionStorage.getItem('authToken')) out.innerHTML = '<h1 id="dentro">Dentro</h1>';
        else {
          out.innerHTML = '<input id="pw" type="password"> <button id="entra">Entra</button>';
          document.getElementById('entra').onclick = () => { sessionStorage.setItem('authToken', 't'); location.reload(); };
        }
      </script></body></html>`);
      return;
    }
    // L'accesso nel database del sito, come Firebase: una riga con chiave nel valore, un indice, date e byte.
    // `?chiave=1` ci mette anche una chiave crittografica, che nessuna copia porta fuori (WhatsApp Web).
    if (u.pathname === '/db') {
      html(`<!doctype html><html><head><title>DB</title></head><body style="padding:30px"><div id="out"></div><script>
        const out = document.getElementById('out');
        const r = indexedDB.open('auth', 3);
        r.onupgradeneeded = () => { const s = r.result.createObjectStore('utenti', { keyPath: 'uid' }); s.createIndex('per_email', 'email', { unique: true });
          r.result.createObjectStore('chiavi'); };
        r.onsuccess = () => {
          const db = r.result;
          const g = db.transaction('utenti').objectStore('utenti').index('per_email').get('sara@example.com');
          g.onsuccess = () => {
            const u = g.result;
            if (u && u.scade instanceof Date && new Uint8Array(u.token)[2] === 7) out.innerHTML = '<h1 id="dentro">Dentro</h1>';
            else {
              out.innerHTML = '<input id="pw" type="password"> <button id="entra">Entra</button>';
              document.getElementById('entra').onclick = async () => {
                const chiave = location.search.includes('chiave=1')
                  ? await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']) : null;
                const t = db.transaction(['utenti', 'chiavi'], 'readwrite');
                t.objectStore('utenti').put({ uid: 'u1', email: 'sara@example.com', scade: new Date(Date.now() + 864e5), token: new Uint8Array([1, 2, 7]).buffer });
                if (chiave) t.objectStore('chiavi').put(chiave, 'firma');
                t.oncomplete = () => location.reload();
              };
            }
          };
        };
      </script></body></html>`);
      return;
    }
    const poi = u.searchParams.get('poi');
    html(`<!doctype html><html><head><title>Accedi</title></head><body style="padding:30px">
      <form method="post" action="/login${poi ? `?poi=${encodeURIComponent(poi)}` : ''}"><input name="u" value="sara">
      <input id="pw" type="password" name="p"><button id="entra">Entra</button></form></body></html>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return {
    a: `http://127.0.0.1:${port}`,
    conferma: () => { confermata = true; },
    chiudi: () => new Promise((r) => { try { server.closeAllConnections?.(); } catch (_) {} server.close(r); }),
  };
}

// Le proposte in vista: la vista degli avvisi nasce col primo avviso, quindi senza vista sono zero.
async function proposteInVista(app) {
  for (const w of app.windows()) {
    try {
      if (w.url().startsWith('filo://shell/avvisi.html')) return await w.locator('.shell-notif.show', { hasText: 'Hai fatto l\'accesso' }).count();
    } catch (_) {}
  }
  return 0;
}

test('secondo fattore: la proposta aspetta che l\'accesso finisca, col codice e con la conferma sull\'app', async ({ app, shell, avvisi }) => {
  test.setTimeout(120_000);
  const sito = await sitoConSecondoFattore();
  try {
    await privacy(app);

    await accedi(await apri(app, shell, `${sito.a}/login`));
    const codice = await pagina(app, `${sito.a}/codice`);
    await sleep(5000);
    expect(await proposteInVista(app)).toBe(0);
    await codice.locator('#codice').fill('123456');
    await codice.locator('#conferma').click();
    await dentro(app, `${sito.a}/home`);
    const vista = await avvisi();
    const carte = vista.locator('.shell-notif.show', { hasText: 'Hai fatto l\'accesso' });
    await proposta(vista, '127.0.0.1');
    await carte.locator('.shell-notif-close').click();
    await expect(carte).toHaveCount(0, { timeout: 4000 });

    // Conferma sull'app: la pagina d'attesa non ha campi, ed è l'indirizzo a dire che l'accesso è a metà.
    await accedi(await apri(app, shell, `${sito.a.replace('127.0.0.1', 'localhost')}/login?poi=/accesso/mfa/attesa`));
    await pagina(app, `${sito.a.replace('127.0.0.1', 'localhost')}/accesso/mfa/attesa`);
    await sleep(5000);
    expect(await proposteInVista(app)).toBe(0);
    sito.conferma();
    await dentro(app, `${sito.a.replace('127.0.0.1', 'localhost')}/home`);
    await proposta(vista, 'localhost');
  } finally {
    await sito.chiudi();
  }
});

test('«Resta connesso qui» su un sito che tiene l\'accesso nella memoria della scheda: dopo il passaggio si è ancora dentro', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const sito = await sitoConSecondoFattore();
  try {
    await privacy(app);
    const page = await apri(app, shell, `${sito.a}/app`);
    await page.locator('#pw').fill('x');
    await page.locator('#entra').click();
    await dentro(app, `${sito.a}/app`);
    await scegliNelMenu(app, shell, 'Tieni l\'accesso qui', async () => (await fidati(app)).includes('127.0.0.1'));
    await expect.poll(() => partizioneDi(app, `${sito.a}/`)).toBe('persist:filo-priv-127.0.0.1');
    await dentro(app, `${sito.a}/app`);
  } finally {
    await sito.chiudi();
  }
});

test('«Resta connesso qui» porta con sé il database del sito; quando non si può, l\'avviso dice di rientrare una volta', async ({ app, shell, avvisi }) => {
  test.setTimeout(120_000);
  const sito = await sitoConSecondoFattore();
  try {
    await privacy(app);
    const page = await apri(app, shell, `${sito.a}/db`);
    await page.locator('#pw').fill('x');
    await page.locator('#entra').click();
    await dentro(app, `${sito.a}/db`);
    await scegliNelMenu(app, shell, 'Tieni l\'accesso qui', async () => (await fidati(app)).includes('127.0.0.1'));
    await expect.poll(() => partizioneDi(app, `${sito.a}/`)).toBe('persist:filo-priv-127.0.0.1');
    await dentro(app, `${sito.a}/db`);
    const vista = await avvisi();
    await expect(vista.locator('.shell-notif.show', { hasText: 'Filo tiene il tuo accesso a 127.0.0.1' })).toBeVisible({ timeout: 10_000 });
    expect(await vista.locator('.shell-notif', { hasText: 'Rientra una volta' }).count()).toBe(0);

    // Una chiave crittografica non esce dalla pagina: il database resta indietro e Filo lo dice, invece di tacere.
    const b = sito.a.replace('127.0.0.1', 'localhost');
    const p2 = await apri(app, shell, `${b}/db?chiave=1`);
    await p2.locator('#pw').fill('x');
    await p2.locator('#entra').click();
    await dentro(app, `${b}/db?chiave=1`);
    const id = (await shell.evaluate(() => window.filoShell.tabs.snapshot())).tabs.find((t) => String(t.url).startsWith(b)).id;
    await shell.evaluate((i) => window.filoShell.tabs.activate(i), id);
    await scegliNelMenu(app, shell, 'Tieni l\'accesso qui', async () => (await fidati(app)).includes('localhost'));
    await expect(vista.locator('.shell-notif.show', { hasText: 'Rientra una volta' })).toBeVisible({ timeout: 10_000 });
  } finally {
    await sito.chiudi();
  }
});

// ── niente ricariche che fanno perdere qualcosa (#759.2, #1629) ────────────

const schedaSu = async (shell, prefisso) =>
  (await shell.evaluate(() => window.filoShell.tabs.snapshot())).tabs.find((t) => String(t.url).startsWith(prefisso));

// Una pagina col segno è la stessa di prima: ricaricata, il segno non c'è più.
const segna = (page) => page.evaluate(() => { window.__filoSegno = 1; });
const segnata = async (app, prefisso) => {
  try { return await (await pagina(app, prefisso, { timeout: 3000 })).evaluate(() => window.__filoSegno === 1); } catch (_) { return null; }
};

async function scriviNelCampo(app, shell, prefisso, testo) {
  const page = await pagina(app, prefisso);
  await page.locator('#campo').click();
  await page.keyboard.type(testo);
  await expect.poll(async () => (await schedaSu(shell, prefisso))?.formDirty, { timeout: 8_000 }).toBe(true);
  return page;
}

async function dueSchedeUnaScritta(app, shell, base) {
  const modulo = await apri(app, shell, `${base}/modulo`);
  await scriviNelCampo(app, shell, `${base}/modulo`, 'una bozza a metà');
  await segna(modulo);
  return modulo;
}

async function laScrittaAspettaIlCambioDiPagina(app, base, sito, partizione, { shell = null } = {}) {
  // La scheda senza niente da perdere è già passata, ricaricata e dentro.
  await expect.poll(() => partizioneDi(app, `${base}/home`)).toBe(partizione);
  await dentro(app, `${base}/home`);
  // Quella scritta no: stessa pagina, il testo c'è ancora.
  await sleep(2500);
  expect(await segnata(app, `${base}/modulo`)).toBe(true);
  expect(await (await pagina(app, `${base}/modulo`)).locator('#campo').inputValue()).toBe('una bozza a metà');
  expect(await partizioneDi(app, `${base}/modulo`)).toMatch(new RegExp(`^filo-priv-${sito.replace(/\./g, '\\.')}(~\\d+)?$`));
  // Ricaricata da chi la usa, passa subito: chi ricarica accetta di perdere il testo.
  if (shell) {
    const { id } = await schedaSu(shell, `${base}/modulo`);
    await shell.evaluate((i) => window.filoShell.tabs.reload(i), id);
    await expect.poll(() => partizioneDi(app, `${base}/modulo`), { timeout: 15_000 }).toBe(partizione);
    expect(await segnata(app, `${base}/modulo`)).toBe(false);
  }
  // Cambiata pagina, passa anche lei: dentro, nel posto che resta.
  await (await pagina(app, `${base}/modulo`)).locator('#vai').click();
  await expect.poll(() => app.evaluate(({ BrowserWindow }, pre) => {
    const out = [];
    for (const w of BrowserWindow.getAllWindows()) {
      for (const t of (w._filoTabs && w._filoTabs.tabs) || []) if (String(t.url || '').startsWith(pre)) out.push(t.partition);
    }
    return out;
  }, `${base}/home`), { timeout: 15_000 }).toEqual([partizione, partizione]);
}

test('«Resta connesso qui» dal menu della scheda: la scheda dove stai scrivendo non si ricarica, e passa al cambio di pagina', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  try {
    await privacy(app);
    await accedi(await apri(app, shell, `${sito.a}/login`));
    await dentro(app, `${sito.a}/home`);
    await segna(await pagina(app, `${sito.a}/home`));
    await dueSchedeUnaScritta(app, shell, sito.a);
    await scegliNelMenu(app, shell, 'Tieni l\'accesso qui', async () => (await fidati(app)).includes('127.0.0.1'));
    expect(await segnata(app, `${sito.a}/home`)).not.toBe(true);
    await laScrittaAspettaIlCambioDiPagina(app, sito.a, '127.0.0.1', 'persist:filo-priv-127.0.0.1');
    await dentro(app, `${sito.a}/home`);
  } finally {
    await sito.chiudi();
  }
});

test('«Resta connesso» dalla proposta dopo l\'accesso: la scheda dove stai scrivendo non si ricarica, e passa al cambio di pagina', async ({ app, shell, avvisi }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  try {
    await privacy(app);
    await dueSchedeUnaScritta(app, shell, sito.b);
    await accedi(await apri(app, shell, `${sito.b}/login`));
    await dentro(app, `${sito.b}/home`);
    await segna(await pagina(app, `${sito.b}/home`));
    await accetta(await proposta(await avvisi(), 'localhost'));
    await expect.poll(() => fidati(app)).toEqual(['localhost']);
    await laScrittaAspettaIlCambioDiPagina(app, sito.b, 'localhost', 'persist:filo-priv-localhost', { shell });
  } finally {
    await sito.chiudi();
  }
});

// La finestrella chiusa dall'utente, con la croce della finestra: la stessa strada di BrowserWindow.close().
async function chiudiComeUtente(app, parte) {
  const chiusa = await app.evaluate(({ BrowserWindow }, p) => {
    const w = BrowserWindow.getAllWindows().find((x) => { try { return x.webContents.getURL().includes(p); } catch (_) { return false; } });
    if (!w) return false;
    w.close();
    return true;
  }, parte);
  expect(chiusa).toBe(true);
}

const finestrellaSu = (app, parte) => app.windows().some((x) => { try { return x.url().includes(parte); } catch (_) { return false; } });

// `chiudi`: l'utente la chiude quando mostra `chiudi` (true: la pagina d'accesso). Senza, si chiude da sola.
async function finestrellaDa(app, page, bottone, { chiudi = false } = {}) {
  await page.locator(bottone).click();
  await expect.poll(() => finestrellaSu(app, '/oauth/'), { timeout: 10_000 }).toBe(true);
  if (chiudi) {
    const dove = chiudi === true ? '/oauth/authorize' : chiudi;
    await expect.poll(() => finestrellaSu(app, dove), { timeout: 10_000 }).toBe(true);
    await chiudiComeUtente(app, dove);
  }
  await expect.poll(() => finestrellaSu(app, '/oauth/'), { timeout: 10_000 }).toBe(false);
}

async function esci(app, shell, base) {
  await (await pagina(app, `${base}/pubblica`)).evaluate(() => { location.href = '/esci'; });
  await pagina(app, `${base}/login`);
  await (await pagina(app, `${base}/login`)).evaluate(() => { location.href = '/pubblica'; });
  const page = await pagina(app, `${base}/pubblica`);
  await expect(page.locator('#dentro')).toHaveCount(0);
  return page;
}

test('accesso riuscito in una finestrella: la scheda che l\'ha aperta si aggiorna da sola; senza accesso o col testo scritto resta com\'è', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  try {
    // Automatico, come chi non ha toccato i cookie: la finestrella divide i cookie con la scheda.
    let page = await apri(app, shell, `${sito.a}/pubblica`);
    await expect(page.locator('#dentro')).toHaveCount(0);

    // Chiusa senza accedere: la scheda resta ferma.
    await segna(page);
    await finestrellaDa(app, page, '#google', { chiudi: true });
    await sleep(4000);
    expect(await segnata(app, `${sito.a}/pubblica`)).toBe(true);

    // Accesso fatto nella finestrella, che si chiude da sola senza dire niente alla pagina: la scheda si aggiorna.
    await finestrellaDa(app, page, '#google-entra');
    await expect.poll(() => segnata(app, `${sito.a}/pubblica`), { timeout: 10_000 }).toBe(false);
    await expect((await pagina(app, `${sito.a}/pubblica`)).locator('#dentro')).toBeVisible();

    // Col testo scritto nel campo la scheda non si ricarica, nemmeno dopo un accesso riuscito.
    page = await esci(app, shell, sito.a);
    await scriviNelCampo(app, shell, `${sito.a}/pubblica`, 'un commento a metà');
    await segna(page);
    await finestrellaDa(app, page, '#google-entra');
    await sleep(4000);
    expect(await segnata(app, `${sito.a}/pubblica`)).toBe(true);
    expect(await page.locator('#campo').inputValue()).toBe('un commento a metà');
  } finally {
    await sito.chiudi();
  }
});

test('Privacy massima: dopo l\'accesso nella finestrella la scheda si aggiorna e arriva la proposta', async ({ app, shell, avvisi }) => {
  test.setTimeout(90_000);
  const sito = await sitoConAccesso();
  try {
    await privacy(app);
    const page = await apri(app, shell, `${sito.a}/pubblica`);
    await segna(page);
    await finestrellaDa(app, page, '#google-entra');
    await expect.poll(() => segnata(app, `${sito.a}/pubblica`), { timeout: 10_000 }).toBe(false);
    await expect((await pagina(app, `${sito.a}/pubblica`)).locator('#dentro')).toBeVisible();
    await proposta(await avvisi(), '127.0.0.1');
  } finally {
    await sito.chiudi();
  }
});

test('finestrella chiusa senza entrare: la scheda resta ferma anche se la pagina d\'accesso mette il suo token o il sito rinnova la sessione da sé', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const sito = await sitoConAccesso();
  try {
    let page = await apri(app, shell, `${sito.a}/pubblica`);
    await segna(page);
    await finestrellaDa(app, page, '#google-token', { chiudi: true });
    await sleep(4000);
    expect(await segnata(app, `${sito.a}/pubblica`)).toBe(true);

    page = await apri(app, shell, `${sito.b}/pubblica?vivo=1`);
    await sleep(1000);
    await segna(page);
    await finestrellaDa(app, page, '#google', { chiudi: true });
    await sleep(4000);
    expect(await segnata(app, `${sito.b}/pubblica`)).toBe(true);
  } finally {
    await sito.chiudi();
  }
});

async function alNegozio(app, base) {
  await (await pagina(app, `${base}/negozio`)).evaluate(() => { location.href = '/esci'; });
  await (await pagina(app, `${base}/login`)).evaluate(() => { location.href = '/negozio'; });
  const page = await pagina(app, `${base}/negozio`);
  await expect(page.locator('#dentro')).toHaveCount(0);
  return page;
}

// #1725.1: l'esito lo dice come si chiude la finestrella, non quali cookie compaiono.
test('finestrella: chi passa dal sito che apre la sua sessione e la chiude sulla pagina d\'accesso resta fermo; il negozio che all\'accesso cambia solo il valore della sessione si aggiorna', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  try {
    const page = await apri(app, shell, `${sito.a}/negozio`);
    await expect(page.locator('#dentro')).toHaveCount(0);
    await segna(page);
    await finestrellaDa(app, page, '#google-sito', { chiudi: true });
    await sleep(4000);
    expect(await segnata(app, `${sito.a}/negozio`)).toBe(true);

    const visite = sito.visite('/negozio');
    await finestrellaDa(app, page, '#google-chiude');
    await expect.poll(() => segnata(app, `${sito.a}/negozio`), { timeout: 10_000 }).toBe(false);
    await expect((await pagina(app, `${sito.a}/negozio`)).locator('#dentro')).toBeVisible();
    expect(sito.visite('/negozio')).toBe(visite + 1);
  } finally {
    await sito.chiudi();
  }
});

test('finestrella chiusa dall\'utente dopo il ritorno sul sito: la scheda si aggiorna; se la pagina ha già reagito da sé, Filo non la ricarica', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  try {
    let page = await apri(app, shell, `${sito.a}/negozio`);
    await segna(page);
    await finestrellaDa(app, page, '#google-resta', { chiudi: '/oauth/fine' });
    await expect.poll(() => segnata(app, `${sito.a}/negozio`), { timeout: 10_000 }).toBe(false);
    await expect((await pagina(app, `${sito.a}/negozio`)).locator('#dentro')).toBeVisible();

    // La finestrella lo dice alla pagina, che va da sé alla sua casa: una sola visita, nessuna ricarica dopo.
    page = await alNegozio(app, sito.a);
    const casa = sito.visite('/home');
    await finestrellaDa(app, page, '#google-avvisa');
    await dentro(app, `${sito.a}/home`);
    await sleep(4000);
    expect(sito.visite('/home')).toBe(casa + 1);
  } finally {
    await sito.chiudi();
  }
});

// #1725.2: il pulsante del fornitore passa l'esito alla pagina col messaggio e si chiude da sé, senza tornare al sito.
test('Privacy massima, finestrella che passa l\'esito alla pagina: annullata resta ferma e senza proposta; riuscita, Filo lascia finire l\'accesso alla pagina e propone di restare', async ({ app, shell, avvisi }) => {
  test.setTimeout(150_000);
  const sito = await sitoConAccesso();
  try {
    await privacy(app);
    let page = await apri(app, shell, `${sito.a}/negozio`);
    await segna(page);
    await finestrellaDa(app, page, '#gis-annulla');
    await sleep(5000);
    expect(await segnata(app, `${sito.a}/negozio`)).toBe(true);
    expect(await proposteInVista(app)).toBe(0);

    // Il server apre la sessione in tre secondi: una ricarica a metà perderebbe la richiesta e lascerebbe fuori.
    const negozio = sito.visite('/negozio');
    await finestrellaDa(app, page, '#gis');
    await expect(page.locator('#dentro')).toBeVisible({ timeout: 15_000 });
    await proposta(await avvisi(), '127.0.0.1');
    expect(await segnata(app, `${sito.a}/negozio`)).toBe(true);
    expect(sito.visite('/negozio')).toBe(negozio);
    await page.reload();
    await dentro(app, `${sito.a}/negozio`);

    // Come Firebase: la pagina tiene l'accesso nella sua memoria e si aggiorna da sé, prima ancora che la finestrella sparisca.
    page = await apri(app, shell, `${sito.b}/negozio`);
    await segna(page);
    await finestrellaDa(app, page, '#gis-memoria');
    await expect(page.locator('#dentro')).toBeVisible({ timeout: 10_000 });
    await proposta(await avvisi(), 'localhost');
    expect(await segnata(app, `${sito.b}/negozio`)).toBe(true);
  } finally {
    await sito.chiudi();
  }
});

// I due casi di #1725.1, con la proposta: senza accesso non arriva, col negozio dove entri sì.
test('Privacy massima, il negozio: chiusa sulla pagina d\'accesso dopo il passaggio dal sito niente proposta; entrato, la scheda si aggiorna e arriva la proposta', async ({ app, shell, avvisi }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  try {
    await privacy(app);
    const page = await apri(app, shell, `${sito.a}/negozio`);
    await segna(page);
    await finestrellaDa(app, page, '#google-sito', { chiudi: true });
    await sleep(5000);
    expect(await segnata(app, `${sito.a}/negozio`)).toBe(true);
    expect(await proposteInVista(app)).toBe(0);

    await finestrellaDa(app, page, '#google-chiude');
    await expect.poll(() => segnata(app, `${sito.a}/negozio`), { timeout: 15_000 }).toBe(false);
    await expect((await pagina(app, `${sito.a}/negozio`)).locator('#dentro')).toBeVisible();
    await proposta(await avvisi(), '127.0.0.1');
  } finally {
    await sito.chiudi();
  }
});

test('«Resta connesso» con la scheda dove stai scrivendo: i cookie che il sito le manda mentre aspetta passano con lei al cambio di pagina', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  const valori = (p) => app.evaluate(async ({ session }, part) =>
    (await session.fromPartition(part).cookies.get({ name: 'rinnovato' })).map((c) => c.value), p);
  try {
    await privacy(app);
    await accedi(await apri(app, shell, `${sito.a}/login`));
    await dentro(app, `${sito.a}/home`);
    await dueSchedeUnaScritta(app, shell, sito.a);
    await scegliNelMenu(app, shell, 'Tieni l\'accesso qui', async () => (await fidati(app)).includes('127.0.0.1'));
    await expect.poll(() => partizioneDi(app, `${sito.a}/home`), { timeout: 15_000 }).toBe('persist:filo-priv-127.0.0.1');
    expect(await partizioneDi(app, `${sito.a}/modulo`)).not.toBe('persist:filo-priv-127.0.0.1');

    const v = `r${Date.now()}`;
    expect(await (await pagina(app, `${sito.a}/modulo`)).evaluate((x) => fetch(`/rinnova?v=${x}`).then((r) => r.text()), v)).toBe('ok');
    expect(await valori('persist:filo-priv-127.0.0.1')).toEqual([]);

    await (await pagina(app, `${sito.a}/modulo`)).locator('#vai').click();
    await expect.poll(() => app.evaluate(({ BrowserWindow }, pre) => {
      const out = [];
      for (const w of BrowserWindow.getAllWindows()) {
        for (const t of (w._filoTabs && w._filoTabs.tabs) || []) if (String(t.url || '').startsWith(pre)) out.push(t.partition);
      }
      return out;
    }, `${sito.a}/home`), { timeout: 15_000 }).toEqual(['persist:filo-priv-127.0.0.1', 'persist:filo-priv-127.0.0.1']);
    expect(await valori('persist:filo-priv-127.0.0.1')).toEqual([v]);
  } finally {
    await sito.chiudi();
  }
});

// Host di accesso noti che Electron apre ancora in http (come in tests/pagina-come-chrome.spec.mjs): si usa il primo.
const HOST_DI_ACCESSO = ['login.live.com', 'filo.auth0.com', 'filo.b2clogin.com'];
// Due domini di Google che Electron apre in http; youtube.com si apre solo in https, e vale come loro (dominiGoogle.js).
const GOOGLE = ['www.google.it', 'www.google.com'];

async function hostDiAccesso(shell, sito) {
  for (const h of HOST_DI_ACCESSO) {
    const n = sito.visite('/idp-accesso');
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `http://${h}:${sito.port}/idp-accesso`);
    if (await expect.poll(() => sito.visite('/idp-accesso'), { timeout: 3_000 }).toBe(n + 1).then(() => true, () => false)) return h;
  }
  expect(null, `nessun host di accesso si apre più in http: ${HOST_DI_ACCESSO.join(', ')}`).not.toBeNull();
  return null;
}

test.describe('finestrella e pagina d\'accesso nella scheda', () => {
  test.use({ hostInPiu: [...HOST_DI_ACCESSO, ...GOOGLE] });

  test('una scheda di Google, come YouTube, si aggiorna quando la finestrella torna su un altro dominio di Google e la chiudi lì; chiusa sulla pagina d\'accesso resta ferma', async ({ app, shell }) => {
    test.setTimeout(120_000);
    const sito = await sitoConAccesso();
    try {
      const host = await hostDiAccesso(shell, sito);
      const page = await apri(app, shell, `http://${GOOGLE[0]}:${sito.port}/g?idp=${host}&torna=${encodeURIComponent(`http://${GOOGLE[1]}:${sito.port}`)}`);
      const n = sito.visite('/g');
      await finestrellaDa(app, page, '#google-g-ferma', { chiudi: true });
      await sleep(4000);
      expect(sito.visite('/g')).toBe(n);

      await finestrellaDa(app, page, '#google-g', { chiudi: '/oauth/fine' });
      await expect.poll(() => sito.visite('/g'), { timeout: 10_000 }).toBe(n + 1);
    } finally {
      await sito.chiudi();
    }
  });

  test('la scheda passata alla pagina d\'accesso mentre la finestrella era aperta si ricarica dopo l\'accesso', async ({ app, shell }) => {
    test.setTimeout(120_000);
    const sito = await sitoConAccesso();
    try {
      const host = await hostDiAccesso(shell, sito);

      const page = await apri(app, shell, `${sito.a}/pubblica`);
      await page.locator('#google-lenta').click();
      await expect.poll(() => finestrellaSu(app, '/oauth/authorize'), { timeout: 10_000 }).toBe(true);
      const prima = sito.visite('/idp-accesso');
      await page.evaluate((u) => { location.href = u; }, `http://${host}:${sito.port}/idp-accesso?scheda=1`);
      await expect.poll(() => sito.visite('/idp-accesso'), { timeout: 5_000 }).toBe(prima + 1);
      await expect.poll(() => finestrellaSu(app, '/oauth/authorize'), { timeout: 10_000 }).toBe(false);
      await expect.poll(() => sito.visite('/idp-accesso'), { timeout: 10_000 }).toBe(prima + 2);
    } finally {
      await sito.chiudi();
    }
  });
});

test('«Resta connesso» e poi l\'invio del modulo scritto: la pagina dell\'esito resta, e la scheda passa alla pagina dopo', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  try {
    await privacy(app);
    await accedi(await apri(app, shell, `${sito.a}/login`));
    await dentro(app, `${sito.a}/home`);
    await apri(app, shell, `${sito.a}/commenta`);
    await scriviNelCampo(app, shell, `${sito.a}/commenta`, 'bellissimo articolo');
    await app.evaluate(async () => {
      await globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { trustedSites: ['127.0.0.1'] } } });
    });
    await expect.poll(() => partizioneDi(app, `${sito.a}/home`)).toBe('persist:filo-priv-127.0.0.1');

    await (await pagina(app, `${sito.a}/commenta`)).locator('#manda').click();
    await expect((await pagina(app, `${sito.a}/commenta`)).locator('#pubblicato')).toBeVisible({ timeout: 10_000 });
    await segna(await pagina(app, `${sito.a}/commenta`));
    await sleep(4000);
    expect(await segnata(app, `${sito.a}/commenta`)).toBe(true);
    expect(await partizioneDi(app, `${sito.a}/commenta`)).toMatch(/^filo-priv-127\.0\.0\.1(~\d+)?$/);

    await (await pagina(app, `${sito.a}/commenta`)).locator('#vai').click();
    await expect.poll(() => app.evaluate(({ BrowserWindow }, pre) => {
      const out = [];
      for (const w of BrowserWindow.getAllWindows()) {
        for (const t of (w._filoTabs && w._filoTabs.tabs) || []) if (String(t.url || '').startsWith(pre)) out.push(t.partition);
      }
      return out;
    }, `${sito.a}/home`), { timeout: 15_000 }).toEqual(['persist:filo-priv-127.0.0.1', 'persist:filo-priv-127.0.0.1']);
  } finally {
    await sito.chiudi();
  }
});

test('«Resta connesso» con una scheda del sito che sta suonando: non si ricarica, e passa al cambio di pagina', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const sito = await sitoConAccesso();
  try {
    await privacy(app);
    await accedi(await apri(app, shell, `${sito.a}/login`));
    await dentro(app, `${sito.a}/home`);
    const modulo = await apri(app, shell, `${sito.a}/modulo`);
    await segna(modulo);
    // Lo schermo virtuale non suona: la scheda si dice in riproduzione come la segnerebbe l'evento dell'audio.
    await app.evaluate(({ BrowserWindow }, pre) => {
      for (const w of BrowserWindow.getAllWindows()) {
        for (const t of (w._filoTabs && w._filoTabs.tabs) || []) if (String(t.url || '').startsWith(pre)) t.audible = true;
      }
    }, `${sito.a}/modulo`);
    await app.evaluate(async () => {
      await globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { trustedSites: ['127.0.0.1'] } } });
    });
    await expect.poll(() => partizioneDi(app, `${sito.a}/home`)).toBe('persist:filo-priv-127.0.0.1');
    await sleep(2500);
    expect(await segnata(app, `${sito.a}/modulo`)).toBe(true);
    expect(await partizioneDi(app, `${sito.a}/modulo`)).toMatch(/^filo-priv-127\.0\.0\.1(~\d+)?$/);

    await app.evaluate(({ BrowserWindow }, pre) => {
      for (const w of BrowserWindow.getAllWindows()) {
        for (const t of (w._filoTabs && w._filoTabs.tabs) || []) if (String(t.url || '').startsWith(pre)) t.audible = false;
      }
    }, `${sito.a}/modulo`);
    await (await pagina(app, `${sito.a}/modulo`)).locator('#vai').click();
    await expect.poll(() => app.evaluate(({ BrowserWindow }, pre) => {
      const out = [];
      for (const w of BrowserWindow.getAllWindows()) {
        for (const t of (w._filoTabs && w._filoTabs.tabs) || []) if (String(t.url || '').startsWith(pre)) out.push(t.partition);
      }
      return out;
    }, `${sito.a}/home`), { timeout: 15_000 }).toEqual(['persist:filo-priv-127.0.0.1', 'persist:filo-priv-127.0.0.1']);
  } finally {
    await sito.chiudi();
  }
});

// ── il «no» ricordato (#759.1) ─────────────────────────────────────────────

test('un «no» alla proposta resta dopo il riavvio, senza scrivere il sito sul disco; «Resta connesso qui» dal menu lo toglie', async () => {
  test.setTimeout(180_000);
  const sito = await sitoConAccesso();
  const userData = cartellaTemporanea('filo-connesso-no-');
  const lancia = () => electron.launch({
    args: [...argomentiScala, '.'],
    cwd: ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
  });
  const { readFileSync, readdirSync, lstatSync } = await import('node:fs');
  const impronte = () => {
    try { return JSON.parse(readFileSync(join(userData, 'resta-connesso-no.json'), 'utf8')).impronte.length; } catch (_) { return 0; }
  };
  let app = await lancia();
  try {
    let shell = await primaFinestra(app);
    await privacy(app);
    await accedi(await apri(app, shell, `${sito.a}/login`));
    await dentro(app, `${sito.a}/home`);
    let vista = await vistaAvvisi(app);
    const carta = await proposta(vista, '127.0.0.1');
    await carta.locator('.shell-notif-close').click();
    await expect.poll(impronte, { timeout: 10_000 }).toBe(1);
    // Una scheda riaperta al riavvio su /home, ormai fuori, confonderebbe la ricerca della scheda dopo l'accesso.
    await chiudiScheda(app, shell, sito.a);

    await chiudiApp(app);
    app = await lancia();
    shell = await primaFinestra(app);
    await accedi(await apri(app, shell, `${sito.a}/login`));
    await dentro(app, `${sito.a}/home`);
    // Controprova: Filo sta guardando, e su un altro sito la proposta arriva.
    await accedi(await apri(app, shell, `${sito.b}/login`));
    await dentro(app, `${sito.b}/home`);
    vista = await vistaAvvisi(app);
    await proposta(vista, 'localhost');
    expect(await vista.locator('.shell-notif', { hasText: 'accesso a 127.0.0.1' }).count()).toBe(0);
    await expect.poll(impronte, { timeout: 10_000 }).toBe(2);

    // Il «no» non lascia l'indirizzo del sito sul disco: né nei suoi file né nello storage. Le schede aperte, che si
    // riaprono al riavvio, l'indirizzo lo tengono per forza; l'elenco dei siti coi campi è un'altra cosa.
    const fileNo = readdirSync(userData).filter((n) => /^resta-connesso-no\./.test(n));
    expect(fileNo.sort()).toEqual(['resta-connesso-no.json', 'resta-connesso-no.sale']);
    for (const nome of fileNo) expect(readFileSync(join(userData, nome), 'utf8'), nome).not.toContain('127.0.0.1');
    expect(lstatSync(join(userData, 'storage.json')).isFile()).toBe(true);
    const storage = JSON.parse(readFileSync(join(userData, 'storage.json'), 'utf8'));
    delete storage.sn_open_tabs;
    delete storage.filo_siti_con_campi;
    expect(JSON.stringify(storage)).not.toContain('127.0.0.1');

    // Il «no» non chiude la strada: dal menu della scheda si resta connessi, e il «no» se ne va.
    const id = (await schedaSu(shell, `${sito.a}/home`)).id;
    await shell.evaluate((i) => window.filoShell.tabs.activate(i), id);
    await scegliNelMenu(app, shell, 'Tieni l\'accesso qui', async () => (await fidati(app)).includes('127.0.0.1'));
    await expect.poll(impronte, { timeout: 10_000 }).toBe(1);
  } finally {
    await chiudiApp(app);
    await sito.chiudi();
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});
