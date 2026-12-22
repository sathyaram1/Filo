// Il precarico dei link (#1985): al passaggio del mouse (livello 1) e a rete ferma i link a schermo (livello 2).
// Un sito finto conta le richieste: chi ha l'intestazione Sec-Purpose: prefetch è un precarico.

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
  let finisciScarico = null;
  const server = createServer((req, res) => {
    const r = { url: req.url, prefetch: /prefetch/.test(req.headers['sec-purpose'] || ''), chiusaPrima: false };
    richieste.push(r);
    const html = (body, extra = {}) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...(csp ? { 'Content-Security-Policy': csp } : {}), ...extra });
      res.end(`<!doctype html><meta charset="utf-8"><title>${req.url}</title><body style="margin:0">${body}</body>`);
    };
    if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    if (pagine[req.url]) { html(pagine[req.url]); return; }
    if (req.url === '/scarico.bin') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="scarico.bin"', 'Content-Length': 2048 });
      res.write(Buffer.alloc(1024));
      finisciScarico = () => res.end(Buffer.alloc(1024));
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
    finisciScarico: () => finisciScarico && finisciScarico(),
    chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }),
  };
}

async function precaricoVisibili(app, acceso) {
  await app.evaluate(async (_e, v) => { await globalThis.SN_STORAGE.updateSettings({ precarico: { visibili: v } }); }, acceso);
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

// Solo il livello 1: i link a schermo si fermano come col portatile senza la spina, e il giudizio parte lo stesso.
async function soloPassaggio(app) {
  await app.evaluate(() => { globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => true; });
}
// Un gesto vero che non tocca niente: dopo, i link comparsi nel frattempo si possono far giudicare.
async function gesto(page) { await page.keyboard.press('Shift'); }

const LINK_ESCLUSI = ['/p/cerca?x=1', '/account/logout', '/p/fuori', '/p/nofollow', '/p/scarica', '/indice'];

test('il mouse fermo su un link lo precarica, e il clic usa quel precarico senza chiederlo di nuovo', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    await soloPassaggio(app);
    const page = await openTab(`${sito.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    // Il modello ha giudicato i link a schermo; fermi i link a schermo, a pagina ferma non parte niente.
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    await page.waitForTimeout(1000);
    expect(sito.precarichi()).toEqual([]);

    await page.hover('#l3');
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/3']);
    await page.click('#l3');
    await expect(page.locator('#arrivato')).toHaveText('/p/3');
    expect(sito.richieste.filter((r) => r.url === '/p/3').length).toBe(1);
  } finally { await sito.chiudi(); }
});

test('un passaggio di traverso non precarica, la pressione sì anche senza fermarsi', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    await soloPassaggio(app);
    const page = await openTab(`${sito.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    // Il mouse attraversa dieci link senza fermarsi: nessuno parte.
    const box = await page.locator('#l0').boundingBox();
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.mouse.move(box.x + 5, box.y + 18 * 10, { steps: 10 });
    await page.mouse.move(box.x + 5, box.y + 18 * 33);
    await page.waitForTimeout(800);
    expect(sito.precarichi()).toEqual([]);

    // Il link escluso non parte nemmeno premuto; premuto e trascinato via, non è un clic.
    const premiEtrascinaVia = async (sel) => {
      const b = await page.locator(sel).boundingBox();
      await page.mouse.move(b.x + 3, b.y + 3);
      await page.mouse.down();
      await page.waitForTimeout(400);
      await page.mouse.move(box.x + 5, box.y + 18 * 33);
      await page.mouse.up();
    };
    await premiEtrascinaVia('#logout');
    // Premuto appena arrivato, senza fermarsi prima.
    const b7 = await page.locator('#l7').boundingBox();
    await page.mouse.move(b7.x + 3, b7.y + 3);
    await page.mouse.down();
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/7']);
    await page.mouse.move(box.x + 5, box.y + 18 * 33);
    await page.mouse.up();
  } finally { await sito.chiudi(); }
});

test('a rete ferma partono i link a schermo dello stesso sito, fino al tetto, mai quelli esclusi', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    const page = await openTab(`${sito.origin}/indice`);
    await expect.poll(() => sito.precarichi().length, { timeout: 30_000, intervals: [500] }).toBe(20);
    await page.waitForTimeout(2500);
    const fatti = sito.precarichi();
    expect(fatti.length).toBe(20);
    // Dal primo in alto, in ordine.
    expect(fatti).toEqual(Array.from({ length: 20 }, (_, i) => `/p/${i}`));
    for (const u of LINK_ESCLUSI) expect(fatti).not.toContain(u);
    // Il link in fondo alla pagina non è a schermo.
    expect(fatti).not.toContain('/p/giu');
    expect(sito.richieste.filter((r) => r.url === '/p/fuori').length).toBe(0);
    // Al modello vanno tutti i link a schermo che passano le regole fisse, anche oltre il tetto; gli esclusi no.
    const giudicati = await linkGiudicati(app);
    for (const i of [0, 19, 25, 29]) expect(giudicati).toContain(`${sito.origin}/p/${i} | link ${i}`);
    for (const u of ['/p/cerca', '/account/logout', '/p/fuori', '/p/giu']) expect(giudicati).not.toContain(u);

    // Oltre il tetto il link resta al passaggio del mouse.
    await page.hover('#l25');
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toContain('/p/25');
  } finally { await sito.chiudi(); }
});

// #1985 giro 10, r2: le classi d'impaginazione («block», «d-block») non fanno di un link un'azione; un'icona d'uscita sì.
test('i link con le classi d\'impaginazione si precaricano, l\'icona d\'uscita riconosciuta dalla classe no', async ({ app, openTab }) => {
  const sito = await sitoCheConta({
    pagine: {
      '/classi': [
        '<a id="c1" class="block px-4 py-2" href="/prodotti/1">Scarpe</a>',
        '<a id="c2" class="nav-link d-block" href="/prodotti/2">Borse</a>',
        '<a id="c3" class="inline-block" href="/prodotti/3">Cinture</a>',
        '<a id="c4" class="btn btn-block" href="/prodotti/4">Saldi</a>',
        '<a id="esci" class="icon icon-logout" href="/account/x7"><svg width="16" height="16"></svg></a>',
      ].map((a) => `<div style="height:24px">${a}</div>`).join(''),
    },
  });
  try {
    await modelloFinto(app);
    const page = await openTab(`${sito.origin}/classi`);
    await expect.poll(() => sito.precarichi().sort(), { timeout: 30_000, intervals: [500] })
      .toEqual(['/prodotti/1', '/prodotti/2', '/prodotti/3', '/prodotti/4']);
    await page.hover('#esci');
    await page.waitForTimeout(1500);
    expect(sito.richieste.filter((r) => r.url === '/account/x7').length).toBe(0);
  } finally { await sito.chiudi(); }
});

test('con uno scaricamento in corso i link a schermo aspettano, e partono quando finisce', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    const prima = await openTab(`${sito.origin}/indice?scarico`);
    await prima.evaluate(() => { const a = document.createElement('a'); a.href = '/scarico.bin'; document.body.append(a); a.click(); });
    await expect.poll(() => sito.richieste.some((r) => r.url === '/scarico.bin'), { timeout: 5000 }).toBe(true);
    // La pagina dello scaricamento ha avuto il tempo di precaricare qualcosa prima del clic: si conta da qui.
    const giaFatti = sito.precarichi().length;
    const page = await openTab(`${sito.origin}/indice?dopo`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await page.waitForTimeout(4000);
    expect(sito.precarichi().length).toBe(giaFatti);

    sito.finisciScarico();
    await expect.poll(() => sito.precarichi().length, { timeout: 20_000, intervals: [500] }).toBeGreaterThan(giaFatti);
  } finally { await sito.chiudi(); }
});

test('il clic su un altro link ferma i precarichi ancora in corso', async ({ app, openTab }) => {
  const sito = await sitoCheConta({ lente: ['/p/2', '/p/4'] });
  try {
    await modelloFinto(app);
    await soloPassaggio(app);
    const page = await openTab(`${sito.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    await page.hover('#l2');
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/2']);
    await page.hover('#l4');
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/2', '/p/4']);
    await page.click('#l9');
    await expect(page.locator('#arrivato')).toHaveText('/p/9');
    await expect.poll(() => sito.richieste.filter((r) => r.prefetch && r.chiusaPrima).map((r) => r.url).sort(), { timeout: 5000 })
      .toEqual(['/p/2', '/p/4']);
  } finally { await sito.chiudi(); }
});

test('l\'interruttore delle Preferenze spegne il modello e i link a schermo, e la pressione del tasto resta', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    const pref = await openTab('filo://preferences/preferences.html');
    const casella = pref.locator('#precaricoVisibili');
    await expect(casella).toBeChecked({ timeout: 15_000 });
    await pref.locator('#sec-funzioni').scrollIntoViewIfNeeded();
    await pref.screenshot({ path: 'tests/.shots/1985/preferenze.png' });
    await casella.uncheck();
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).precarico), { timeout: 10_000 })
      .toEqual({ visibili: false });

    const page = await openTab(`${sito.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await page.waitForTimeout(3000);
    expect(sito.precarichi()).toEqual([]);
    await page.hover('#l1');
    await page.waitForTimeout(1500);
    expect(sito.precarichi()).toEqual([]);
    expect(await giudiziChiesti(app)).toBe(0);
    await page.dispatchEvent('#l2', 'pointerdown', { button: 0, pointerType: 'mouse' });
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/2']);
  } finally { await sito.chiudi(); }
});

test('su una pagina che stringe gli script (CSP) il precarico al passaggio funziona lo stesso', async ({ app, openTab }) => {
  const sito = await sitoCheConta({ csp: "script-src 'none'; require-trusted-types-for 'script'" });
  try {
    await modelloFinto(app);
    await soloPassaggio(app);
    const page = await openTab(`${sito.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    await page.hover('#l5');
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/5']);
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
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    for (const id of ['#u0', '#u1', '#u2', '#u3', '#u4', '#u5']) { await page.hover(id); await page.waitForTimeout(300); }
    // Il profilo, a schermo e dello stesso sito, parte: i link d'uscita restano fermi lo stesso.
    await expect.poll(() => richieste.includes('/area/profilo'), { timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(2000);
    expect(richieste.filter((u) => uscite.includes(u))).toEqual([]);
    await page.reload();
    await expect(page.locator('#stato')).toHaveText('Ciao, sei dentro');
  } finally { await new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }); }
});

// #1985 giro 1, r2: un clic che non porta via la pagina non spegne i link a schermo per sempre.
test('dopo il clic su un link che scarica un file, i link a schermo riprendono', async ({ app, openTab }) => {
  await modelloFinto(app);
  const richieste = [];
  const server = createServer((req, res) => {
    richieste.push({ url: req.url, prefetch: /prefetch/.test(req.headers['sec-purpose'] || '') });
    if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    if (req.url === '/report') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="report.txt"' });
      res.end('ciao');
      return;
    }
    const sotto = Array.from({ length: 10 }, (_, i) => `<a style="display:block;height:18px" href="/giu/${i}">giu ${i}</a>`).join('');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><meta charset="utf-8"><body style="margin:0"><a id="scarica" href="/report">Scarica il resoconto</a>
      <div style="height:3000px"></div><div id="sotto">${sotto}</div></body>`);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await openTab(`${origin}/pagina`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await page.waitForTimeout(2000);
    await page.click('#scarica');
    await page.waitForTimeout(3000);
    expect(page.url()).toBe(`${origin}/pagina`);
    await page.locator('#sotto').scrollIntoViewIfNeeded();
    await expect.poll(() => richieste.filter((r) => r.prefetch && r.url.startsWith('/giu/')).length, { timeout: 25_000, intervals: [500] })
      .toBeGreaterThan(0);
  } finally { await new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }); }
});

// #1985 giro 1, r3: niente precarico in incognito né sui siti dove l'utente ha spento Filo, nemmeno al passaggio.
async function trovaPagina(app, url, tetto = 15_000) {
  const fine = Date.now() + tetto;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return w.url() === url; } catch (_) { return false; } });
    if (p) return p;
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`pagina non trovata: ${url}`);
}

test('in incognito non parte nessun precarico, né al passaggio del mouse né a pagina ferma', async ({ app, shell }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    const idIncognito = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoIncognito).map((w) => w.id));
    const prima = await idIncognito();
    await shell.evaluate(() => window.filoShell.openIncognito());
    let id = null;
    await expect.poll(async () => (id = (await idIncognito()).find((x) => !prima.includes(x)) ?? null), { timeout: 15_000 }).not.toBeNull();
    const url = `${sito.origin}/indice`;
    await app.evaluate(({ BrowserWindow }, a) => { BrowserWindow.fromId(a.id)._filoTabs.openTab(a.url); }, { id, url });
    const page = await trovaPagina(app, url);
    await page.waitForLoadState('load');
    await page.waitForTimeout(1500);
    await page.hover('#l3');
    await page.dispatchEvent('#l4', 'pointerdown', { button: 0, pointerType: 'mouse' });
    await page.waitForTimeout(4000);
    expect(sito.precarichi()).toEqual([]);
    expect(await giudiziChiesti(app)).toBe(0);
  } finally { await sito.chiudi(); }
});

test('su un sito dove Filo è spento non parte nessun precarico', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ blocklist: ['127.0.0.1'] }); });
    const page = await openTab(`${sito.origin}/indice`);
    await page.waitForLoadState('load');
    await page.waitForTimeout(1500);
    await page.hover('#l3');
    await page.dispatchEvent('#l4', 'pointerdown', { button: 0, pointerType: 'mouse' });
    await page.waitForTimeout(4000);
    expect(sito.precarichi()).toEqual([]);
    expect(await giudiziChiesti(app)).toBe(0);
  } finally { await sito.chiudi(); }
});

// #1985 giro 1, r4: le parti che si vedono solo sul cammino vero.
test('col portatile senza la spina i link a schermo aspettano, e partono quando torna', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    // Si finge il lettore dello stato del sistema, quello che su Linux legge la spina dai file (giro 3, r4).
    await app.evaluate(() => { const S = globalThis.SN_SISTEMA_MAIN; globalThis.__veroBatteria = S.sullaBatteria; S.sullaBatteria = () => true; });
    const page = await openTab(`${sito.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await page.waitForTimeout(4000);
    expect(sito.precarichi()).toEqual([]);
    await app.evaluate(() => { globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => false; });
    await expect.poll(() => sito.precarichi().length, { timeout: 20_000, intervals: [500] }).toBeGreaterThan(0);
  } finally {
    await app.evaluate(() => { if (globalThis.__veroBatteria) globalThis.SN_SISTEMA_MAIN.sullaBatteria = globalThis.__veroBatteria; });
    await sito.chiudi();
  }
});

test('un altro sottodominio dello stesso sito si precarica, e verso un altro sito parte solo la connessione', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    await soloPassaggio(app);
    const porta = new URL(sito.origin).port;
    const page = await openTab(`http://${WWW}:${porta}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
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

// #1985 giro 2, r1: un precarico ancora in corso al clic va usato, non aspettato e poi buttato.
test('con un sito lento il clic dopo il passaggio usa il precarico in corso, e la pagina arriva prima', async ({ app, openTab }) => {
  const RITARDO = 2000;
  const sito = await sitoCheConta({ lente: ['/p/3'], ritardoLente: RITARDO });
  try {
    await modelloFinto(app);
    await soloPassaggio(app);
    const page = await openTab(`${sito.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    await page.hover('#l3');
    await page.waitForTimeout(300);
    const t0 = Date.now();
    await page.click('#l3', { noWaitAfter: true });
    await expect(page.locator('#arrivato')).toHaveText('/p/3', { timeout: 15_000 });
    const attesa = Date.now() - t0;
    expect(sito.richieste.filter((r) => r.url === '/p/3').map((r) => r.prefetch)).toEqual([true]);
    expect(attesa).toBeLessThan(RITARDO + 600);
  } finally { await sito.chiudi(); }
});

// #1985 giro 3, r1: lo stesso per un link a schermo, che Chromium scarica «subito» e aspettava solo un secondo.
test('con un sito lento il clic su un link a schermo ancora in precarico usa quel precarico, e la pagina arriva prima', async ({ app, openTab }) => {
  const RITARDO = 2000;
  const sito = await sitoCheConta({ lente: ['/p/0'], ritardoLente: RITARDO });
  try {
    await modelloFinto(app);
    const page = await openTab(`${sito.origin}/indice`);
    await expect.poll(() => sito.precarichi().includes('/p/0'), { timeout: 30_000, intervals: [100] }).toBe(true);
    await page.waitForTimeout(200);
    const t0 = Date.now();
    await page.click('#l0', { noWaitAfter: true });
    await expect(page.locator('#arrivato')).toHaveText('/p/0', { timeout: 15_000 });
    const attesa = Date.now() - t0;
    expect(sito.richieste.filter((r) => r.url === '/p/0').map((r) => r.prefetch)).toEqual([true]);
    expect(attesa).toBeLessThan(RITARDO + 600);
  } finally { await sito.chiudi(); }
});

// #1985 giro 3, r5: con le impostazioni di serie, al clic si fermano anche i link a schermo ancora in corso.
test('il clic su un altro link ferma anche i link a schermo ancora in precarico', async ({ app, openTab }) => {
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

// #1985 giro 3, r2: un link a una sezione di un'altra pagina (con #) si precarica, e il clic usa il precarico.
test('un link verso una sezione di un\'altra pagina si precarica al passaggio e a schermo, e il clic non lo riscarica', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    const conSezione = async (page) => {
      await page.evaluate(() => {
        const a = document.createElement('a');
        a.id = 'sezione';
        a.href = '/p/articolo#commenti';
        a.textContent = '12 commenti';
        a.style.cssText = 'display:block;height:30px';
        document.body.prepend(a);
      });
    };
    const richiesteArticolo = () => sito.richieste.filter((r) => r.url === '/p/articolo').map((r) => r.prefetch);

    await modelloFinto(app);
    await soloPassaggio(app);
    let page = await openTab(`${sito.origin}/indice?passaggio`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await conSezione(page);
    await gesto(page);
    await expect.poll(() => linkGiudicati(app), { timeout: 15_000 }).toContain('/p/articolo | 12 commenti');
    await page.hover('#sezione');
    await expect.poll(richiesteArticolo, { timeout: 5000 }).toEqual([true]);
    await page.click('#sezione');
    await expect(page.locator('#arrivato')).toHaveText('/p/articolo');
    expect(richiesteArticolo()).toEqual([true]);

    sito.richieste.length = 0;
    await app.evaluate(() => { globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => false; });
    page = await openTab(`${sito.origin}/indice?schermo`);
    await conSezione(page);
    await gesto(page);
    await expect.poll(richiesteArticolo, { timeout: 30_000, intervals: [250] }).toEqual([true]);
    await page.waitForTimeout(500);
    await page.click('#sezione');
    await expect(page.locator('#arrivato')).toHaveText('/p/articolo');
    expect(richiesteArticolo()).toEqual([true]);
  } finally { await sito.chiudi(); }
});

// #1985 giro 2, r2: per la pagina una scheda dietro resta «visibile»; i suoi link a schermo aspettano che torni davanti.
test('una scheda rimasta dietro non precarica i suoi link a schermo, e li precarica quando torna davanti', async ({ app, shell, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    const url = `${sito.origin}/indice?dietro`;
    const aperta = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    let page = null;
    await expect.poll(() => (page = app.windows().find((w) => { try { return w.url() === url; } catch (_) { return false; } })) != null,
      { timeout: 15_000 }).toBe(true);
    await page.waitForLoadState('load');
    await openTab(`${sito.origin}/p/davanti`);
    const prima = sito.precarichi().length;
    const chiestiPrima = await giudiziChiesti(app);
    // Una scheda dietro non richiede a intervalli: con molte schede aperte Filo non riposava mai.
    await app.evaluate(({ BrowserWindow }) => {
      globalThis.__statiChiesti = 0;
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const vera = tm.precaricoDaAvvisare.bind(tm);
      tm.precaricoDaAvvisare = (wc) => { globalThis.__statiChiesti += 1; vera(wc); };
    });
    await new Promise((r) => setTimeout(r, 12000));
    expect(await app.evaluate(() => globalThis.__statiChiesti)).toBeLessThanOrEqual(1);
    expect(sito.precarichi().length).toBe(prima);
    // Dietro non si spende nemmeno il giudizio.
    expect(await giudiziChiesti(app)).toBe(chiestiPrima);
    await shell.evaluate((id) => window.filoShell.tabs.activate(id), aperta.id);
    await expect.poll(() => sito.precarichi().length, { timeout: 30_000, intervals: [500] }).toBeGreaterThan(prima);
  } finally { await sito.chiudi(); }
});

// #1985 giro 2, r4: una pagina che cambia indirizzo da sé non riempie la lista oltre il tetto di Chromium.
test('in una pagina che cambia indirizzo da sola i link a schermo restano dentro il tetto, e il passaggio del mouse funziona ancora', async ({ app, openTab }) => {
  // Quattro giri da venti link a schermo, uno ogni passo.
  test.setTimeout(150_000);
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    const page = await openTab(`${sito.origin}/indice`);
    const subito = () => page.evaluate(() => Array.from(document.querySelectorAll('script[type="speculationrules"]'))
      .flatMap((s) => JSON.parse(s.textContent).prefetch.filter((r) => !r.eagerness).flatMap((r) => r.urls)).length);
    await expect.poll(() => sito.precarichi().length, { timeout: 30_000, intervals: [500] }).toBe(20);
    for (let giro = 1; giro <= 3; giro++) {
      await page.evaluate((g) => {
        history.pushState({}, '', `/indice/${g}`);
        const box = document.createElement('div');
        box.innerHTML = Array.from({ length: 20 }, (_, i) => `<a style="display:block;height:18px" href="/v${g}/${i}">v${g} ${i}</a>`).join('');
        document.body.prepend(box);
        window.scrollTo(0, 0);
        window.dispatchEvent(new Event('scroll'));
      }, giro);
      await expect.poll(() => sito.precarichi().filter((u) => u.startsWith(`/v${giro}/`)).length, { timeout: 30_000, intervals: [500] }).toBe(20);
      expect(await subito()).toBeLessThanOrEqual(20);
    }
    await page.evaluate(() => {
      const a = document.createElement('a');
      a.id = 'nuovo';
      a.href = '/p/nuovo';
      a.textContent = 'nuovo';
      a.style.cssText = 'display:block;height:30px';
      document.body.prepend(a);
    });
    await gesto(page);
    await expect.poll(() => linkGiudicati(app), { timeout: 15_000 }).toContain('/p/nuovo | nuovo');
    await page.hover('#nuovo');
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toContain('/p/nuovo');
  } finally { await sito.chiudi(); }
});

// D-284 di #1985: un link parte da solo solo se passa l'elenco di parole E il modello lo giudica pagina.
test('un link che il modello giudica un\'azione non arriva mai al sito: né a schermo, né al passaggio, né alla pressione', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    // /p/5 non ha nessuna parola d'azione: lo ferma solo il modello.
    await modelloFinto(app, { azioni: ['/p/5'] });
    const page = await openTab(`${sito.origin}/indice`);
    await expect.poll(() => sito.precarichi().length, { timeout: 30_000, intervals: [500] }).toBe(20);
    expect(sito.precarichi()).toEqual([0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((i) => `/p/${i}`));
    await page.hover('#l5');
    await page.waitForTimeout(1000);
    const b = await page.locator('#l5').boundingBox();
    await page.mouse.move(b.x + 3, b.y + 3);
    await page.mouse.down();
    await page.waitForTimeout(800);
    await page.mouse.move(b.x + 3, b.y + 18 * 40);
    await page.mouse.up();
    await page.waitForTimeout(1000);
    expect(sito.richieste.filter((r) => r.url === '/p/5')).toEqual([]);
    // La seconda visita trova i giudizi ricordati: nessuna domanda nuova al modello.
    const chiesti = await giudiziChiesti(app);
    await openTab(`${sito.origin}/indice?ancora`);
    await page.waitForTimeout(4000);
    expect(await giudiziChiesti(app)).toBe(chiesti);
    expect(sito.richieste.filter((r) => r.url === '/p/5')).toEqual([]);
  } finally { await sito.chiudi(); }
});

test('un link non ancora giudicato non parte al passaggio del mouse, solo alla pressione del tasto', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    await soloPassaggio(app);
    const page = await openTab(`${sito.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    // Comparso dopo il giudizio, senza un gesto; il passaggio chiede il giudizio, ma il modello non risponde più.
    await modelloFinto(app, { muto: true });
    await page.evaluate(() => {
      const a = document.createElement('a');
      a.id = 'tardi';
      a.href = '/p/tardi';
      a.textContent = 'arrivato dopo';
      a.style.cssText = 'display:block;height:30px';
      document.body.prepend(a);
    });
    await page.hover('#tardi');
    await expect.poll(() => giudiziChiesti(app), { timeout: 5000 }).toBe(1);
    await page.waitForTimeout(1500);
    expect(sito.precarichi()).toEqual([]);
    const t0 = Date.now();
    await page.mouse.down();
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/tardi']);
    // Il precarico parte sulla pressione, non dopo un giro del modello.
    expect(Date.now() - t0).toBeLessThan(1500);
    await page.mouse.move(5, 18 * 40);
    await page.mouse.up();
  } finally { await sito.chiudi(); }
});

test('col modello che non risponde nessun link parte da solo, né a schermo né al passaggio; alla pressione sì', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app, { muto: true });
    const page = await openTab(`${sito.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(3000);
    await page.hover('#l3');
    await page.waitForTimeout(1500);
    expect(sito.precarichi()).toEqual([]);
    await page.dispatchEvent('#l4', 'pointerdown', { button: 0, pointerType: 'mouse' });
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/4']);
  } finally { await sito.chiudi(); }
});

// #1985 giro 15: col dito, appoggiarsi su un link è anche l'inizio di uno scorrimento; il clic arriva solo col tocco breve.
test('col dito, scorrere partendo da un link non giudicato non lo scarica; il tocco che diventa clic sì', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app, { muto: true });
    const page = await openTab(`${sito.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(2000);
    const cdp = await page.context().newCDPSession(page);
    const centro = async (sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + 20, y: b.y + b.height / 2 }; };

    // Il tocco breve è un clic: il link parte. La pagina trattiene la navigazione, così si vede solo il precarico.
    await page.evaluate(() => document.addEventListener('click', (e) => e.preventDefault()));
    const q = await centro('#l12');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [q] });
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
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await page.waitForTimeout(4000);
    await gesto(page);
    await page.hover('#l3');
    await page.waitForTimeout(2000);
    expect(await giudiziChiesti(app)).toBe(0);
    // Chromium non precarica in http un host che non è questo computer: qui si guarda cosa Filo gli chiede.
    const regole = () => page.evaluate(() => Array.from(document.querySelectorAll('script[type="speculationrules"]'))
      .flatMap((s) => JSON.parse(s.textContent).prefetch.flatMap((r) => r.urls)).map((u) => new URL(u).pathname));
    expect(await regole()).toEqual([]);
    await page.dispatchEvent('#l4', 'pointerdown', { button: 0, pointerType: 'mouse' });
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

test('un link di un menu aperto al passaggio del mouse si fa giudicare, e fermandoci il mouse parte', async ({ app, openTab }) => {
  const sito = await sitoCheConta({ pagine: { '/menu': MENU } });
  try {
    await modelloFinto(app);
    await soloPassaggio(app);
    const page = await openTab(`${sito.origin}/menu`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    await page.hover('#account');
    await page.waitForTimeout(1500);
    await page.hover('#ordini');
    await expect.poll(() => linkGiudicati(app), { timeout: 5000 }).toContain('/p/ordini');
    await expect.poll(() => sito.precarichi(), { timeout: 5000 }).toEqual(['/p/ordini']);
  } finally { await sito.chiudi(); }
});

test('col mouse già fermo sul link quando arriva il giudizio, il link parte senza muoverlo', async ({ app, openTab }) => {
  const sito = await sitoCheConta({ pagine: { '/menu': MENU } });
  try {
    await modelloFinto(app, { ritardo: 3000 });
    await soloPassaggio(app);
    const page = await openTab(`${sito.origin}/menu`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await page.hover('#home');
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBeGreaterThan(0);
    expect(sito.precarichi()).toEqual([]);
    await expect.poll(() => sito.precarichi(), { timeout: 10_000 }).toEqual(['/p/home']);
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
    expect(sito.richieste.filter((r) => r.url === '/g/7/lascia')).toEqual([]);

    // Su un'altra pagina lo stesso link sta in un menu, il modello non risponde: il giudizio ricordato lo ferma
    // anche alla pressione, premuto e trascinato via senza clic.
    await modelloFinto(app, { muto: true });
    const menu = await openTab(`${sito.origin}/menu`);
    await menu.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await menu.waitForTimeout(1000);
    await menu.hover('#account');
    await menu.hover('#lascia');
    await menu.mouse.down();
    await menu.waitForTimeout(800);
    await menu.mouse.move(400, 400);
    await menu.mouse.up();
    await menu.waitForTimeout(1000);
    expect(sito.richieste.filter((r) => r.url === '/g/7/lascia')).toEqual([]);
  } finally { await sito.chiudi(); }
});

test('cancellando le pagine visitate di un sito si cancellano anche i giudizi dei suoi link', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    await soloPassaggio(app);
    const page = await openTab(`${sito.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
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
  } finally { await sito.chiudi(); }
});

// #1985 giro 10, r3: il tasto della pagina Cronologia, non la funzione chiamata a mano.
test('«Cancella cronologia» nella pagina Cronologia cancella anche i giudizi ricordati dei link', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    await modelloFinto(app);
    await soloPassaggio(app);
    const page = await openTab(`${sito.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    const ricordati = () => app.evaluate(async () => {
      await new Promise((ok) => setTimeout(ok, 1500));
      const r = await globalThis.SN_STORAGE.getRaw('sn_precarico_giudizi', null);
      return Object.keys((r && r.giudizi) || {}).length;
    });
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
test('il main non fa giudicare al modello i link di altri siti o esclusi, anche se la pagina li manda', async ({ app, openTab }) => {
  const sito = await sitoCheConta({ pagine: { '/vuota': '<p>nessun link</p>' } });
  try {
    await modelloFinto(app);
    const page = await openTab(`${sito.origin}/vuota`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    const r = await app.evaluate(async ({ webContents }, { url, altro }) => {
      const M = globalThis.SN_MSG.MSG;
      const wc = webContents.getAllWebContents().find((w) => w.getURL() === url);
      const links = [
        { url: new URL('/p/buono', url).href, testo: 'buono' },
        { url: `https://${altro}/p/fuori`, testo: 'altro sito' },
        { url: new URL('/account/logout', url).href, testo: 'uscita' },
        { url: new URL('/p/cerca?x=1', url).href, testo: 'query' },
      ];
      return globalThis.__filoHandlers.handleMessage({ type: M.PRECARICO_GIUDICA, links }, { wc, url });
    }, { url: page.url(), altro: ALTRO });
    expect(r.ok).toBe(true);
    expect(r.giudizi[0]).toBe('pagina');
    for (const g of r.giudizi.slice(1)) expect(g).not.toBe('pagina');
    const visti = await linkGiudicati(app);
    expect(visti).toContain('/p/buono');
    for (const u of ['/p/fuori', '/account/logout', '/p/cerca']) expect(visti).not.toContain(u);
  } finally { await sito.chiudi(); }
});

test('oltre sessanta giudizi al minuto da una scheda il modello non viene chiamato, e la pagina lo dice una volta', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const sito = await sitoCheConta({ pagine: { '/vuota': '<p>nessun link</p>' } });
  try {
    await modelloFinto(app);
    const page = await openTab(`${sito.origin}/vuota`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    const r = await app.evaluate(async ({ webContents }, url) => {
      const M = globalThis.SN_MSG.MSG;
      const wc = webContents.getAllWebContents().find((w) => w.getURL() === url);
      // L'avviso del tetto dei link si conta fra quelli visti, come quello delle spiegazioni.
      const C = globalThis.SN_CONTATORI_MAIN;
      const visti = [];
      const vero = C.erroreVisto;
      C.erroreVisto = (k, ...resto) => { visti.push(k); return vero.call(C, k, ...resto); };
      const esiti = [];
      for (let n = 0; n < 61; n += 1) {
        esiti.push(await globalThis.__filoHandlers.handleMessage(
          { type: M.PRECARICO_GIUDICA, links: [{ url: new URL(`/p/tetto-${n}`, url).href, testo: `link ${n}` }] }, { wc, url }));
      }
      C.erroreVisto = vero;
      return { chiamate: globalThis.__giudizi.length, ultimo: esiti[60], primo: esiti[0], visti };
    }, page.url());
    expect(r.primo.giudizi).toEqual(['pagina']);
    expect(r.chiamate).toBe(60);
    expect(r.visti.filter((k) => k.includes('tetto'))).toEqual(['avviso:tetto_automatiche']);
    expect(r.ultimo).toMatchObject({ ok: true, motivo: 'tetto', giudizi: [null] });
    const avviso = page.locator('.sn-toast');
    await expect(avviso).toHaveCount(1, { timeout: 5000 });
    await expect(avviso).toContainText('60 controlli dei link');
  } finally { await sito.chiudi(); }
});

test('con la rete lenta i link a schermo aspettano, e partono quando la rete torna veloce', async ({ app, openTab }) => {
  const sito = await sitoCheConta();
  try {
    // Il giudizio arriva dopo tre secondi: intanto la rete diventa lenta, prima che un link a schermo possa partire.
    await modelloFinto(app, { ritardo: 3000 });
    const page = await openTab(`${sito.origin}/indice`);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 500, downloadThroughput: 50_000, uploadThroughput: 20_000, connectionType: 'cellular3g' });
    expect(await page.evaluate(() => navigator.connection.effectiveType)).toMatch(/^(?:slow-2g|2g|3g)$/);
    await expect.poll(() => giudiziChiesti(app), { timeout: 15_000 }).toBe(1);
    await page.waitForTimeout(6000);
    expect(sito.precarichi()).toEqual([]);
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await expect.poll(() => sito.precarichi().length, { timeout: 20_000 }).toBeGreaterThan(0);
  } finally { await sito.chiudi(); }
});
