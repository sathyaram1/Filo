// Il precarico dei link (#1985): al passaggio del mouse (livello 1) e a rete ferma i link a schermo (livello 2).
// Un sito finto conta le richieste: chi ha l'intestazione Sec-Purpose: prefetch è un precarico. Le regole che decidono
// quali link e quando stanno in tests/unit/precarico.test.mjs; qui resta ciò che si vede solo fra pagina, main e sito.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

const ALTRO = 'altro-sito.test';
const WWW = 'www.sito-precarico.test';
const BLOG = 'blog.sito-precarico.test';
const SANITA = 'referti-precarico.test';
test.use({ hostInPiu: [ALTRO, WWW, BLOG, SANITA] });

// `lente`: indirizzi che rispondono dopo tanto, per vedere un precarico ancora in corso. `scarico`: un file che scende
// piano finché la prova non lo finisce.
async function sitoCheConta({ lente = [], csp = '', ritardoLente = 15_000, pagine = {} } = {}) {
  const richieste = [];
  const scarichi = [];
  const server = createServer((req, res) => {
    const r = { url: req.url, prefetch: /prefetch/.test(req.headers['sec-purpose'] || ''), chiusaPrima: false };
    richieste.push(r);
    const html = (body, extra = {}) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...(csp ? { 'Content-Security-Policy': csp } : {}), ...extra });
      res.end(`<!doctype html><meta charset="utf-8"><title>${req.url}</title><body style="margin:0">${body}</body>`);
    };
    if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    if (typeof pagine[req.url] === 'function') { Promise.resolve(pagine[req.url](req)).then((b) => html(b, { 'Cache-Control': 'no-store' })); return; }
    if (pagine[req.url]) { html(pagine[req.url]); return; }
    if (req.url === '/scarico.bin') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="scarico.bin"', 'Content-Length': 2048 });
      res.write(Buffer.alloc(1024));
      scarichi.push(() => res.end(Buffer.alloc(1024)));
      return;
    }
    if (req.url.startsWith('/indice')) {
      const porta = server.address().port;
      // In cima i link che non si precaricano mai, poi trenta link dello stesso sito alti 18 px: ne stanno a schermo
      // più del tetto.
      const esclusi = [
        '<a id="q" href="/p/cerca?x=1">query</a>',
        '<a id="logout" href="/account/logout">esci</a>',
        `<a id="altro" href="http://${ALTRO}:${porta}/p/fuori">altro sito</a>`,
        '<a id="mail" href="mailto:qualcuno@example.com">mail</a>',
        '<a id="ancora" href="#sotto">ancora</a>',
        '<a id="nofollow" rel="nofollow" href="/p/nofollow">nofollow</a>',
        '<a id="dl" download href="/p/scarica">scarica</a>',
        '<a id="js" href="javascript:void 0">js</a>',
      ].join(' ');
      const links = Array.from({ length: 30 }, (_, i) => `<a id="l${i}" style="display:block;height:18px" href="/p/${i}">link ${i}</a>`).join('');
      html(`<div style="height:20px">${esclusi}</div>${links}<div style="height:3000px"></div><a id="giu" href="/p/giu">in fondo</a>`);
      return;
    }
    const lenta = lente.includes(req.url);
    res.on('close', () => { if (!res.writableEnded) r.chiusaPrima = true; });
    setTimeout(() => { if (!res.destroyed) html(`<h1 id="arrivato">${req.url}</h1>`); }, lenta ? ritardoLente : 0);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    origin,
    richieste,
    precarichi: () => richieste.filter((r) => r.prefetch).map((r) => r.url),
    arrivate: (url) => richieste.filter((r) => r.url === url),
    finisciScarichi: () => scarichi.forEach((f) => f()),
    chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }),
  };
}

// Il modello che giudica i link (D-284): finto, dice «azione» per gli indirizzi che contengono uno dei pezzi di `azioni`.
// `testi`: lo stesso, per i testi. `muto`: non risponde. `ritardo`: ms prima di rispondere. Le domande che riceve
// restano in `__giudizi`, una per chiamata.
async function modelloFinto(app, { azioni = [], testi = [], muto = false, ritardo = 0 } = {}) {
  await app.evaluate((_e, o) => {
    globalThis.__giudizi = [];
    globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async (messaggi) => {
      globalThis.__giudizi.push(messaggi[1].content);
      if (o.ritardo) await new Promise((ok) => setTimeout(ok, o.ritardo));
      if (o.muto) throw Object.assign(new Error('fetch failed'), { code: 'ECONNRESET' });
      const righe = [...messaggi[1].content.matchAll(/^(\d+)\. (\S+) \| (.*)$/gm)];
      const azione = ([, , u, t]) => o.azioni.some((a) => u.includes(a)) || o.testi.some((a) => t.includes(a));
      return JSON.stringify({ azioni: righe.filter(azione).map(([, n]) => Number(n)) });
    });
  }, { azioni, testi, muto, ritardo });
}
const giudiziChiesti = (app) => app.evaluate(() => (globalThis.__giudizi || []).length);
const linkGiudicati = (app) => app.evaluate(() => (globalThis.__giudizi || []).join('\n'));

// A batteria i link a schermo si fermano e resta il livello 1; il giudizio parte lo stesso. Si finge il lettore dello
// stato del sistema.
const aBatteria = (app, si = true) => app.evaluate((_e, v) => { globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => v; }, si);
const pronta = (page) => page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
// Un gesto vero che non tocca niente: dopo, i link comparsi nel frattempo si possono far giudicare.
const gesto = (page) => page.keyboard.press('Shift');
const premuto = (page, sel) => page.dispatchEvent(sel, 'pointerdown', { button: 0, pointerType: 'mouse' });
// Premuto e trascinato via: non è un clic.
async function premiEtrascinaVia(page, sel, via = [400, 700]) {
  const b = await page.locator(sel).boundingBox();
  await page.mouse.move(b.x + 3, b.y + 3);
  await page.mouse.down();
  await page.waitForTimeout(500);
  await page.mouse.move(...via);
  await page.mouse.up();
}

// Su una pagina che stringe gli script (CSP), dove il precarico deve funzionare lo stesso.
test('mouse: di traverso non precarica, premuto sì, fermo su un link sì, e il clic usa quel precarico senza chiederlo di nuovo', async ({ app, openTab }) => {
  const sito = await sitoCheConta({ csp: "script-src 'none'; require-trusted-types-for 'script'" });
  try {
    await modelloFinto(app);
    await aBatteria(app);
    const page = await openTab(`${sito.origin}/indice`);
    await pronta(page);
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    // Il mouse attraversa dieci link senza fermarsi: nessuno parte.
    const box = await page.locator('#l0').boundingBox();
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.mouse.move(box.x + 5, box.y + 18 * 10, { steps: 10 });
    await page.mouse.move(box.x + 5, box.y + 18 * 33);
    await page.waitForTimeout(1000);
    expect(sito.precarichi()).toEqual([]);
    // Il link escluso non parte nemmeno premuto; gli altri sì, senza fermarsi prima.
    await premiEtrascinaVia(page, '#logout', [box.x + 5, box.y + 18 * 33]);
    await premiEtrascinaVia(page, '#l7', [box.x + 5, box.y + 18 * 33]);
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/7']);

    await page.hover('#l3');
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/7', '/p/3']);
    await page.click('#l3');
    await expect(page.locator('#arrivato')).toHaveText('/p/3');
    expect(sito.arrivate('/p/3').length).toBe(1);
  } finally { await sito.chiudi(); }
});

// D-284 di #1985: un link parte da solo solo se passa l'elenco di parole E il modello lo giudica pagina.
test('a rete ferma partono i link a schermo dello stesso sito, fino al tetto; quelli esclusi e quello che il modello giudica un\'azione mai', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    // /p/5 non ha nessuna parola d'azione: lo ferma solo il modello.
    await modelloFinto(app, { azioni: ['/p/5'] });
    const page = await openTab(`${sito.origin}/indice`);
    await expect.poll(() => sito.precarichi().length, { timeout: 30_000, intervals: [500] }).toBe(20);
    await page.waitForTimeout(2500);
    // Dal primo in alto, in ordine, e nessun escluso.
    expect(sito.precarichi()).toEqual(Array.from({ length: 21 }, (_, i) => `/p/${i}`).filter((u) => u !== '/p/5'));
    expect(sito.arrivate('/p/fuori').length).toBe(0);
    // Al modello vanno tutti i link a schermo che passano le regole fisse, anche oltre il tetto; gli esclusi no.
    const giudicati = await linkGiudicati(app);
    for (const i of [0, 19, 25, 29]) expect(giudicati).toContain(`${sito.origin}/p/${i} | link ${i}`);
    for (const u of ['/p/cerca', '/account/logout', '/p/fuori', '/p/giu']) expect(giudicati).not.toContain(u);

    // Oltre il tetto il link resta al passaggio del mouse; l'azione non parte né al passaggio né alla pressione.
    await page.hover('#l25');
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toContain('/p/25');
    await page.hover('#l5');
    await page.waitForTimeout(1000);
    await premiEtrascinaVia(page, '#l5');
    await page.waitForTimeout(1000);
    expect(sito.arrivate('/p/5')).toEqual([]);
    // La seconda visita trova i giudizi ricordati: nessuna domanda nuova al modello.
    const chiesti = await giudiziChiesti(app);
    await openTab(`${sito.origin}/indice?ancora`);
    await page.waitForTimeout(4000);
    expect(await giudiziChiesti(app)).toBe(chiesti);
    expect(sito.arrivate('/p/5')).toEqual([]);
  } finally { await sito.chiudi(); }
});

test('i link a schermo aspettano col portatile senza la spina e con uno scaricamento in corso, e poi partono', async ({ app, openTab }) => {
  const righe = Array.from({ length: 10 }, (_, i) => `<a style="display:block;height:18px" href="/giu/${i}">giu ${i}</a>`).join('');
  const sito = await sitoCheConta({ pagine: { '/pagina': `<a id="scarica" href="/scarico.bin">Il resoconto</a>${righe}` } });
  try {
    await modelloFinto(app);
    await aBatteria(app);
    const page = await openTab(`${sito.origin}/pagina`);
    await pronta(page);
    await page.waitForTimeout(4000);
    expect(sito.precarichi(), 'a batteria').toEqual([]);
    await page.click('#scarica');
    await expect.poll(() => sito.arrivate('/scarico.bin').length, { timeout: 5000 }).toBeGreaterThan(0);
    await aBatteria(app, false);
    await page.waitForTimeout(4000);
    const giu = () => sito.precarichi().filter((u) => u.startsWith('/giu/')).length;
    expect(giu(), 'con lo scaricamento in corso').toBe(0);
    sito.finisciScarichi();
    // Il clic che scarica non ha portato via la pagina: i suoi link a schermo riprendono (#1985 giro 1, r2).
    await expect.poll(giu, { timeout: 25_000, intervals: [500] }).toBeGreaterThan(0);
  } finally { await sito.chiudi(); }
});

test('l\'interruttore delle Preferenze spegne il modello e i link a schermo, e la pressione del tasto resta', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    const pref = await openTab('filo://preferences/preferences.html');
    const casella = pref.locator('#precaricoVisibili');
    await expect(casella).toBeChecked({ timeout: 15_000 });
    await casella.uncheck();
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).precarico), { timeout: 10_000 })
      .toMatchObject({ visibili: false });

    const page = await openTab(`${sito.origin}/indice`);
    await pronta(page);
    await page.waitForTimeout(3000);
    await page.hover('#l1');
    await page.waitForTimeout(1500);
    expect(sito.precarichi()).toEqual([]);
    expect(await giudiziChiesti(app)).toBe(0);
    await premuto(page, '#l2');
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/2']);
  } finally { await sito.chiudi(); }
});

// #1985 giro 1, r1: un sito con l'accesso che chiude la sessione a un GET sul link d'uscita, come tanti siti veri.
test('aprire la pagina e passare sui link d\'uscita non fa uscire dal sito, in nessuna lingua', async ({ app, openTab }) => {
  // Il modello finto dice «pagina» a tutto: qui tiene fermi i link l'elenco di parole da solo.
  await modelloFinto(app);
  const uscite = ['/konto/abmelden', '/compte/d%C3%A9connexion', '/user/doLogout', '/a/x9', '/a/v1', '/user/loginOut'];
  const sessioni = new Set();
  const richieste = [];
  let prossima = 1;
  const server = createServer((req, res) => {
    const cookie = /sess=(\d+)/.exec(req.headers.cookie || '');
    richieste.push(req.url);
    if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    if (uscite.includes(req.url)) {
      if (cookie) sessioni.delete(cookie[1]);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><p>Sei uscito.</p>');
      return;
    }
    const extra = {};
    let id = cookie && sessioni.has(cookie[1]) ? cookie[1] : '';
    if (!cookie) { id = String(prossima++); sessioni.add(id); extra['Set-Cookie'] = `sess=${id}; Path=/; HttpOnly`; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...extra });
    res.end(`<!doctype html><meta charset="utf-8"><body><nav>
      <a href="/area/profilo">Profilo</a> <a id="u0" href="/konto/abmelden">Abmelden</a>
      <a id="u1" href="/compte/déconnexion">Se déconnecter</a> <a id="u2" href="/user/doLogout">Esci</a>
      <a id="u3" class="btn btn-logout" href="/a/x9"><svg width="16" height="16"></svg></a>
      <a id="u4" href="/a/v1">Выйти</a> <a id="u5" href="/user/loginOut">退出登录</a></nav>
      <h1 id="stato">${id ? 'Ciao, sei dentro' : 'Accedi'}</h1></body>`);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const page = await openTab(`http://127.0.0.1:${server.address().port}/area`);
    await expect(page.locator('#stato')).toHaveText('Ciao, sei dentro');
    await pronta(page);
    for (const id of ['#u0', '#u1', '#u2', '#u3', '#u4', '#u5']) { await page.hover(id); await page.waitForTimeout(300); }
    // Il profilo, a schermo e dello stesso sito, parte: i link d'uscita restano fermi lo stesso.
    await expect.poll(() => richieste.includes('/area/profilo'), { timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(2000);
    expect(richieste.filter((u) => uscite.includes(u))).toEqual([]);
    await page.reload();
    await expect(page.locator('#stato')).toHaveText('Ciao, sei dentro');
  } finally { await new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }); }
});

test('in incognito e su un sito dove Filo è spento non parte nessun precarico, né al passaggio, né alla pressione, né a pagina ferma', async ({ app, shell, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    const provaTutto = async (page, dove) => {
      await page.waitForLoadState('load');
      await page.waitForTimeout(1500);
      await page.hover('#l3');
      await premuto(page, '#l4');
      await page.waitForTimeout(4000);
      expect(sito.precarichi(), dove).toEqual([]);
      expect(await giudiziChiesti(app), dove).toBe(0);
    };
    const idIncognito = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)?.id ?? null);
    await shell.evaluate(() => window.filoShell.openIncognito());
    await expect.poll(idIncognito, { timeout: 15_000 }).not.toBeNull();
    const url = `${sito.origin}/indice`;
    await app.evaluate(({ BrowserWindow }, a) => { BrowserWindow.fromId(a.id)._filoTabs.openTab(a.url); }, { id: await idIncognito(), url });
    let incognito = null;
    await expect.poll(() => (incognito = app.windows().find((w) => w.url() === url)) != null, { timeout: 15_000 }).toBe(true);
    await provaTutto(incognito, 'in incognito');

    await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ blocklist: ['127.0.0.1'] }); });
    await provaTutto(await openTab(`${sito.origin}/indice?spento`), 'dove Filo è spento');
  } finally { await sito.chiudi(); }
});

test('un altro sottodominio dello stesso sito si precarica, e verso un altro sito parte solo la connessione', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    await aBatteria(app);
    const porta = new URL(sito.origin).port;
    const page = await openTab(`http://${WWW}:${porta}/indice`);
    await pronta(page);
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    await page.evaluate((u) => {
      const a = document.createElement('a');
      a.id = 'blog';
      a.href = u;
      a.textContent = 'il blog';
      document.body.prepend(a);
    }, `http://${BLOG}:${porta}/articolo`);
    // Il link comparso dopo si fa giudicare al primo gesto vero.
    await gesto(page);
    await expect.poll(() => linkGiudicati(app), { timeout: 15_000 }).toContain(`http://${BLOG}:${porta}/articolo`);
    const regole = () => page.evaluate(() => Array.from(document.querySelectorAll('script[type="speculationrules"]'))
      .flatMap((s) => JSON.parse(s.textContent).prefetch.flatMap((r) => r.urls)));
    await page.hover('#blog');
    await expect.poll(regole, { timeout: 5000 }).toContain(`http://${BLOG}:${porta}/articolo`);

    await page.hover('#altro');
    await expect.poll(() => page.evaluate(() => Array.from(document.querySelectorAll('link[rel="preconnect"]')).map((l) => l.href)), { timeout: 5000 })
      .toContain(`http://${ALTRO}:${porta}/`);
    expect((await regole()).some((u) => u.includes(ALTRO))).toBe(false);
  } finally { await sito.chiudi(); }
});

// Un precarico ancora in corso al clic va usato, non aspettato e poi buttato: al passaggio del mouse (#1985 giro 2, r1) e
// per un link a schermo, che Chromium scarica «subito» e aspettava solo un secondo (giro 3, r1).
test('con un sito lento il clic usa il precarico ancora in corso, e la pagina arriva prima', async ({ app, openTab }) => {
  const RITARDO = 2000;
  const sito = await sitoCheConta({ lente: ['/p/3', '/p/0'], ritardoLente: RITARDO });
  try {
    await modelloFinto(app);
    for (const { modo, link, url } of [{ modo: 'passaggio', link: '#l3', url: '/p/3' }, { modo: 'schermo', link: '#l0', url: '/p/0' }]) {
      await aBatteria(app, modo === 'passaggio');
      const page = await openTab(`${sito.origin}/indice?${modo}`);
      await pronta(page);
      if (modo === 'passaggio') {
        await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
        await page.hover(link);
      }
      await expect.poll(() => sito.precarichi().includes(url), { timeout: 30_000, intervals: [100] }).toBe(true);
      await page.waitForTimeout(200);
      const t0 = Date.now();
      await page.click(link, { noWaitAfter: true });
      await expect(page.locator('#arrivato'), modo).toHaveText(url, { timeout: 15_000 });
      const attesa = Date.now() - t0;
      expect(sito.arrivate(url).map((r) => r.prefetch), modo).toEqual([true]);
      expect(attesa, modo).toBeLessThan(RITARDO + 600);
    }
  } finally { await sito.chiudi(); }
});

test('il clic su un altro link ferma i precarichi ancora in corso', async ({ app, openTab }) => {
  const lente = ['/p/0', '/p/1', '/p/2'];
  const sito = await sitoCheConta({ lente });
  try {
    await modelloFinto(app);
    const page = await openTab(`${sito.origin}/indice`);
    await expect.poll(() => sito.precarichi().filter((u) => lente.includes(u)).length, { timeout: 30_000, intervals: [100] }).toBeGreaterThanOrEqual(2);
    await page.click('#l29');
    await expect(page.locator('#arrivato')).toHaveText('/p/29');
    const partiti = sito.richieste.filter((r) => r.prefetch && lente.includes(r.url));
    await expect.poll(() => partiti.filter((r) => r.chiusaPrima).length, { timeout: 5000 }).toBe(partiti.length);
  } finally { await sito.chiudi(); }
});

// Col dito, appoggiarsi su un link è anche l'inizio di uno scorrimento (#1985 giro 15); il clic arriva solo col tocco breve.
test('col modello che non risponde nessun link parte da solo né scorrendo col dito; col tocco e con la pressione sì', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app, { muto: true });
    const page = await openTab(`${sito.origin}/indice`);
    await pronta(page);
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(3000);
    await page.hover('#l3');
    await page.waitForTimeout(1500);
    expect(sito.precarichi()).toEqual([]);

    const cdp = await page.context().newCDPSession(page);
    const centro = async (sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + 20, y: b.y + b.height / 2 }; };
    // Il tocco breve è un clic: il link parte. La pagina trattiene la navigazione, così si vede solo il precarico.
    await page.evaluate(() => document.addEventListener('click', (e) => e.preventDefault()));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await centro('#l12')] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/12']);

    const p = await centro('#l10');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
    for (let i = 1; i <= 10; i += 1) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y - i * 20 }] });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
    await page.waitForTimeout(1500);
    expect(sito.precarichi()).toEqual(['/p/12']);

    await premuto(page, '#l4');
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/12', '/p/4']);
  } finally { await sito.chiudi(); }
});

test('su una pagina della sanità i link non vanno al modello: nessun link parte da solo, la pressione sì', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    await app.evaluate((_e, host) => {
      const P = globalThis.SN_PAGINE_DELICATE.PREDEFINITI;
      if (!P.sanita.includes(host)) P.sanita.push(host);
    }, SANITA);
    const page = await openTab(`http://${SANITA}:${new URL(sito.origin).port}/indice`);
    await pronta(page);
    await page.waitForTimeout(4000);
    await gesto(page);
    await page.hover('#l3');
    await page.waitForTimeout(2000);
    expect(await giudiziChiesti(app)).toBe(0);
    // Chromium non precarica in http un host che non è questo computer: qui si guarda cosa Filo gli chiede.
    const regole = () => page.evaluate(() => Array.from(document.querySelectorAll('script[type="speculationrules"]'))
      .flatMap((s) => JSON.parse(s.textContent).prefetch.flatMap((r) => r.urls)).map((u) => new URL(u).pathname));
    expect(await regole()).toEqual([]);
    await premuto(page, '#l4');
    await expect.poll(regole, { timeout: 5000 }).toEqual(['/p/4']);
  } finally { await sito.chiudi(); }
});

// Un menu che si apre al passaggio del mouse: i suoi link non sono a schermo quando la pagina viene giudicata.
const MENU = `<style>.m{position:relative}.dd{display:none;position:absolute;top:30px;left:0;width:200px;background:#fff;z-index:9}.m:hover .dd{display:block}</style>
<a id="home" href="/p/home" style="display:block;height:30px">Home</a>
<div class="m" id="account" style="height:30px;width:200px">Il mio account
  <div class="dd"><a id="ordini" href="/p/ordini" style="display:block;height:30px">I miei ordini</a>
  <a id="lascia" href="/g/7/lascia" style="display:block;height:30px">Lascia il gruppo</a></div>
</div>`;

test('un link di un menu aperto al passaggio del mouse si fa giudicare, e parte quando arriva il giudizio, senza muovere il mouse', async ({ app, openTab }) => {
  const sito = await sitoCheConta({ pagine: { '/menu': MENU } });
  try {
    await modelloFinto(app, { ritardo: 3000 });
    await aBatteria(app);
    const page = await openTab(`${sito.origin}/menu`);
    await pronta(page);
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    // Il giudizio della pagina deve essere arrivato: finché è in corso il menu non ne chiede un altro.
    await page.waitForTimeout(3500);
    await page.hover('#account');
    await page.hover('#ordini');
    await expect.poll(() => linkGiudicati(app), { timeout: 10_000 }).toContain('/p/ordini');
    expect(sito.precarichi()).toEqual([]);
    await expect.poll(() => sito.precarichi(), { timeout: 10_000 }).toEqual(['/p/ordini']);
  } finally { await sito.chiudi(); }
});

// #349.3 — la copia di prima dell'azione mostrerebbe il carrello vuoto, e c'è chi ricompra.
test('dopo «Metti nel carrello» il carrello già precaricato si butta e si richiede a risposta arrivata, e il clic lo apre col prodotto dentro: anche se il sito lo fa con una lettura, e se a premere è Filo', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  for (const { metodo, preme } of [{ metodo: 'POST', preme: 'mano' }, { metodo: 'GET', preme: 'mano' }, { metodo: 'GET', preme: 'Filo' }]) {
    const caso = `${metodo}, preme ${preme}`;
    let prodotti = 0;
    const sito = await sitoCheConta({
      pagine: {
        '/negozio': `<a id="carrello" href="/p/borsa" style="display:block;height:30px">La borsa</a>
          <button id="metti" style="height:30px" onclick="fetch('/metti', { method: '${metodo}' })">Metti nel carrello</button>`,
        '/p/borsa': () => `<h1 id="arrivato">prodotti: ${prodotti}</h1>`,
        '/metti': async () => { await new Promise((ok) => setTimeout(ok, 1500)); prodotti++; return 'ok'; },
      },
    });
    try {
      await modelloFinto(app);
      await aBatteria(app);
      const url = `${sito.origin}/negozio`;
      const page = await openTab(url);
      await pronta(page);
      await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
      await page.hover('#carrello');
      await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/borsa']);

      if (preme === 'mano') await page.click('#metti');
      else {
        const fatta = await app.evaluate(async (_e, u) => {
          const esegui = globalThis.SN_EXECUTE_FILO_ACTION;
          const clic = { type: 'CLICCA', url: u, elemento: 2 };
          await esegui({ type: 'ELEMENTI_PAGINA', url: u }, {});
          const prima = await esegui(clic, {});
          return prima.executed ? prima : esegui(clic, { confirmed: true });
        }, url);
        expect(fatta, caso).toMatchObject({ executed: true });
      }
      if (preme === 'mano') {
        await page.hover('#carrello');
        // Finché il sito non ha risposto niente si prepara: sarebbe di nuovo il carrello di prima.
        await page.waitForTimeout(800);
        expect(prodotti, caso).toBe(0);
        expect(sito.precarichi(), caso).toEqual(['/p/borsa']);
      }
      await expect.poll(() => prodotti, { timeout: 10_000, message: caso }).toBe(1);
      await page.hover('#metti');
      await page.hover('#carrello');
      await expect.poll(() => sito.precarichi(), { timeout: 10_000, message: caso }).toEqual(['/p/borsa', '/p/borsa']);
      await page.click('#carrello');
      await expect(page.locator('#arrivato'), caso).toHaveText('prodotti: 1');
      expect(sito.arrivate('/p/borsa').length, caso).toBe(2);
    } finally { await sito.chiudi(); }
  }
});

test('dentro i componenti della pagina, anche uno nell\'altro, i link si precaricano a schermo e al passaggio, e quello d\'uscita scritto fuori dal link no', async ({ app, openTab }) => {
  const sito = await sitoCheConta({
    pagine: {
      '/componenti': `<a id="fuori" href="/p/fuori" style="display:block;height:30px">Fuori</a><x-uno>Esci</x-uno>
        <script>
          const riga = (id, dove, testo) => '<a id="' + id + '" href="' + dove + '" style="display:block;height:30px">' + testo + '</a>';
          customElements.define('x-due', class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = riga('c', '/p/c', 'Terzo'); } });
          customElements.define('x-uno', class extends HTMLElement { constructor() { super();
            this.attachShadow({ mode: 'open' }).innerHTML = riga('a', '/p/a', 'Primo') + riga('b', '/p/b', 'Secondo') + riga('via', '/p/via', '<slot></slot>') + '<x-due></x-due>'; } });
        </script>`,
    },
  });
  try {
    await modelloFinto(app);
    await aBatteria(app);
    const page = await openTab(`${sito.origin}/componenti`);
    await pronta(page);
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    // Dal primo al secondo il mouse resta nello stesso componente.
    for (const id of ['a', 'b', 'c']) {
      await page.hover(`#${id}`);
      await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toContain(`/p/${id}`);
    }
    await page.hover('#via');
    await page.waitForTimeout(1000);
    expect(sito.precarichi()).toEqual(['/p/a', '/p/b', '/p/c']);

    // Con la spina partono da soli anche quelli dei componenti.
    await aBatteria(app, false);
    await page.reload();
    await expect.poll(() => sito.precarichi().slice(3).sort(), { timeout: 20_000 }).toEqual(['/p/a', '/p/b', '/p/c', '/p/fuori']);
  } finally { await sito.chiudi(); }
});

test('un indirizzo detto azione con un testo non parte nemmeno con un altro testo, né premuto su un\'altra pagina', async ({ app, openTab }) => {
  // Lo stesso indirizzo come link del sito e come link scritto da un utente in un commento.
  const gruppo = `<a id="vero" href="/g/7/lascia" style="display:block;height:30px">Lascia il gruppo</a>
    <a id="commento" href="/g/7/lascia" style="display:block;height:30px">Foto del mio cane</a>
    <a id="altro" href="/p/altro" style="display:block;height:30px">Altro</a>`;
  const sito = await sitoCheConta({ pagine: { '/gruppo': gruppo, '/menu': MENU } });
  try {
    await modelloFinto(app, { testi: ['Lascia'] });
    const page = await openTab(`${sito.origin}/gruppo`);
    await expect.poll(() => sito.precarichi(), { timeout: 15_000 }).toEqual(['/p/altro']);
    await page.hover('#commento');
    await page.waitForTimeout(1500);
    expect(sito.arrivate('/g/7/lascia')).toEqual([]);

    // Su un'altra pagina lo stesso link sta in un menu, il modello non risponde: il giudizio ricordato lo ferma
    // anche alla pressione, premuto e trascinato via senza clic.
    await modelloFinto(app, { muto: true });
    const menu = await openTab(`${sito.origin}/menu`);
    await pronta(menu);
    await menu.waitForTimeout(1000);
    await menu.hover('#account');
    await menu.hover('#lascia');
    await premiEtrascinaVia(menu, '#lascia', [400, 400]);
    await menu.waitForTimeout(1000);
    expect(sito.arrivate('/g/7/lascia')).toEqual([]);
  } finally { await sito.chiudi(); }
});

test('cancellate le pagine visitate di un sito, o tutta la cronologia dal suo tasto, si cancellano anche i giudizi dei link', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    await aBatteria(app);
    await pronta(await openTab(`${sito.origin}/indice`));
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    const ricordati = () => app.evaluate(async () => {
      await new Promise((ok) => setTimeout(ok, 1500));
      const r = await globalThis.SN_STORAGE.getRaw('sn_precarico_giudizi', null);
      return Object.keys((r && r.giudizi) || {}).filter((k) => k.startsWith('http://127.0.0.1:')).length;
    });
    expect(await ricordati()).toBeGreaterThan(20);
    await app.evaluate(() => globalThis.SN_IL_FILO.cancellaPagine({ da: null, a: null, sito: '127.0.0.1' }));
    expect(await ricordati()).toBe(0);
    // Riaperta, la pagina si fa giudicare di nuovo: i giudizi di prima non c'erano più.
    await openTab(`${sito.origin}/indice?ancora`);
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(2);
    expect(await ricordati()).toBeGreaterThan(20);

    const cronologia = await openTab('filo://history/history.html');
    await expect(cronologia.locator('#clear')).toBeVisible();
    // La conferma la dà la prova: qui conta il cammino dal tasto ai giudizi.
    await cronologia.evaluate(() => {
      if (window.SN_CONFIRM_UI) window.SN_CONFIRM_UI.confirm = async () => true;
      window.confirm = () => true;
    });
    await cronologia.click('#clear');
    await expect.poll(ricordati, { timeout: 10_000 }).toBe(0);
  } finally { await sito.chiudi(); }
});

// #1985 giro 10, r4: una pagina che manda la domanda da sé, senza il filtro del content script.
test('il main non fa giudicare i link di altri siti o esclusi, nemmeno se la pagina li manda, e si ferma a sessanta giudizi al minuto', async ({ app, openTab }) => {
  const sito = await sitoCheConta({ pagine: { '/vuota': '<p>nessun link</p>' } });
  try {
    await modelloFinto(app);
    const page = await openTab(`${sito.origin}/vuota`);
    await pronta(page);
    const giudica = (giri) => app.evaluate(async ({ webContents }, { url, giri }) => {
      const wc = webContents.getAllWebContents().find((w) => w.getURL() === url);
      const esiti = [];
      for (const links of giri) esiti.push(await globalThis.__filoHandlers.handleMessage({ type: globalThis.SN_MSG.MSG.PRECARICO_GIUDICA, links }, { wc, url }));
      return esiti;
    }, { url: page.url(), giri });
    const qui = (p) => new URL(p, page.url()).href;
    const [r] = await giudica([[
      { url: qui('/p/buono'), testo: 'buono' },
      { url: `https://${ALTRO}/p/fuori`, testo: 'altro sito' },
      { url: qui('/account/logout'), testo: 'uscita' },
      { url: qui('/p/cerca?x=1'), testo: 'query' },
    ]]);
    expect(r.ok).toBe(true);
    expect(r.giudizi[0]).toBe('pagina');
    for (const g of r.giudizi.slice(1)) expect(g).not.toBe('pagina');
    const visti = await linkGiudicati(app);
    for (const u of ['/p/fuori', '/account/logout', '/p/cerca']) expect(visti).not.toContain(u);

    const esiti = await giudica(Array.from({ length: 60 }, (_, n) => [{ url: qui(`/p/tetto-${n}`), testo: `link ${n}` }]));
    expect(esiti[0].giudizi).toEqual(['pagina']);
    expect(await giudiziChiesti(app)).toBe(60);
    expect(esiti[59]).toMatchObject({ ok: true, motivo: 'tetto', giudizi: [null] });
    await expect(page.locator('.sn-toast')).toHaveCount(1, { timeout: 5000 });
  } finally { await sito.chiudi(); }
});
