// #1123 — l'accesso a Filo con Google si apre in una scheda di Filo, così Google mette i suoi cookie dove li trovano
// YouTube, Gmail e Drive. La scheda si chiude quando il codice arriva; se Google la rifiuta l'accesso passa da solo al
// browser di sistema, con una riga che lo dice. Chi era entrato prima collega i prodotti Google dal menu dell'account.
// L'accesso vero a Google non si prova qui: le sue pagine sono finte (tests/helpers/googleFinto.mjs), e se Google
// risponda davvero disallowed_useragent a una scheda di Filo lo dice solo una prova dal vivo.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { googleFinto, risposteFinte, schedeSu, indirizzoDellAccesso, rispondiAlLoopback } from './helpers/googleFinto.mjs';

const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '.shots');
const EMAIL = 'chi.accede@prova.test';

async function avviaAccesso(shell) {
  await shell.evaluate(() => { window.__esito = window.filoShell.auth.signIn(); });
}
const esito = (shell) => shell.evaluate(() => window.__esito);

async function paginaDi(app, prefisso) {
  const scade = Date.now() + 10_000;
  while (Date.now() < scade) {
    const p = app.windows().find((w) => { try { return w.url().startsWith(prefisso + '?'); } catch (_) { return false; } });
    if (p) return p;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('nessuna scheda sulla pagina d\'accesso');
}

async function vociMenuAccount(app, shell) {
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      try { if (w.webContents.getURL().startsWith('data:text/html')) w.destroy(); } catch (_) {}
    }
  });
  await shell.evaluate(() => document.getElementById('nav-account').click());
  const scade = Date.now() + 8_000;
  while (Date.now() < scade) {
    const popup = app.windows().find((w) => { try { return w.url().startsWith('data:text/html'); } catch (_) { return false; } });
    if (popup) {
      try {
        await popup.locator('.item').first().waitFor({ timeout: 1000 });
        return { popup, voci: await popup.locator('.item').allInnerTexts() };
      } catch (_) { /* non ancora pronto */ }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return { popup: null, voci: [] };
}

test('l\'accesso si apre in una scheda di Filo, il codice arriva al loopback e la scheda si chiude', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await risposteFinte(app, EMAIL);
  const prima = (await shell.evaluate(() => window.filoShell.tabs.snapshot())).tabs.length;
  await avviaAccesso(shell);

  const url = await indirizzoDellAccesso(app, pagina);
  expect(url, 'la pagina d\'accesso deve aprirsi in una scheda').toBeTruthy();
  const [scheda] = await schedeSu(app, pagina);
  expect(scheda.attiva, 'la scheda d\'accesso va davanti').toBe(true);
  const q = new URL(url).searchParams;
  expect(q.get('code_challenge_method')).toBe('S256');
  expect(q.get('prompt'), 'basta scegliere l\'account, niente consenso a ogni accesso').toBe('select_account');
  expect(q.has('access_type')).toBe(false);
  expect(new URL(q.get('redirect_uri')).hostname).toBe('127.0.0.1');

  const page = await paginaDi(app, pagina);
  await page.locator('#continua').click();
  const r = await esito(shell);
  expect(r.ok, r.error).toBe(true);
  expect(r.profile.email).toBe(EMAIL);

  await expect.poll(() => schedeSu(app, pagina).then((s) => s.length), { message: 'la scheda d\'accesso resta aperta' }).toBe(0);
  const snap = await shell.evaluate(() => window.filoShell.tabs.snapshot());
  expect(snap.tabs.length).toBe(prima);
  expect(snap.tabs.some((t) => /127\.0\.0\.1:\d+\/\?code=/.test(t.url || '')), 'una scheda è rimasta sulla pagina del loopback').toBe(false);
  expect(await app.evaluate(() => globalThis.__aperture.length), 'il browser di sistema non serviva').toBe(0);
});

test('Google rifiuta la scheda: l\'accesso passa da solo al browser di sistema, con una riga che lo dice, e riesce', async ({ app, shell, testServer, avvisi }) => {
  const pagina = await googleFinto(app, testServer, { rifiuta: true });
  await risposteFinte(app, EMAIL);
  await avviaAccesso(shell);

  await expect.poll(() => app.evaluate(() => globalThis.__aperture.length), { timeout: 10_000 }).toBe(1);
  const nelBrowser = await app.evaluate(() => globalThis.__aperture[0]);
  expect(nelBrowser.startsWith(pagina + '?'), 'nel browser va lo stesso indirizzo d\'accesso').toBe(true);
  await expect.poll(() => schedeSu(app, pagina).then((s) => s.length)).toBe(0);
  const snap = await shell.evaluate(() => window.filoShell.tabs.snapshot());
  expect(snap.tabs.some((t) => /signin\/rejected/.test(t.url || '')), 'la pagina del rifiuto è rimasta in una scheda').toBe(false);

  const vista = await avvisi();
  const riga = vista.locator('.shell-notif-msg', { hasText: 'Google non accetta l\'accesso dentro Filo' });
  await expect(riga).toBeVisible({ timeout: 8_000 });
  await expect(riga).toContainText('continua nel browser');
  mkdirSync(SHOTS, { recursive: true });
  await vista.screenshot({ path: join(SHOTS, '1123-ripiego-browser.png') });

  // Lo stesso flusso: il browser di sistema completa l'accesso a Filo.
  expect(await rispondiAlLoopback(nelBrowser)).toBe(200);
  const r = await esito(shell);
  expect(r.ok, r.error).toBe(true);
  expect(r.profile.email).toBe(EMAIL);
  // Dentro Filo, «continua nel browser» non ha più niente da dire.
  await expect(shell.locator('.shell-notif-msg', { hasText: 'continua nel browser' })).toHaveCount(0, { timeout: 8_000 });
});

test('chiudere la scheda dell\'accesso lo annulla subito, e lo dice', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);
  const r = await esito(shell);
  expect(r.ok).toBe(false);
  expect(r.code).toBe('annullato');
  expect(r.error).toBe('Accesso annullato: riprova quando vuoi.');
  expect(await app.evaluate(() => globalThis.__aperture.length)).toBe(0);
});

test('«Annulla» nella pagina di Google: la scheda si chiude e l\'accesso dice che è annullato', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await avviaAccesso(shell);
  const page = await paginaDi(app, pagina);
  await page.locator('#annulla').click();
  const r = await esito(shell);
  expect(r.code).toBe('annullato');
  await expect.poll(() => schedeSu(app, pagina).then((s) => s.length)).toBe(0);
});

test('chiedere di nuovo l\'accesso mentre la scheda aspetta la riporta davanti, senza aprirne un\'altra', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await risposteFinte(app, EMAIL);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  await shell.evaluate(() => window.filoShell.tabs.open('filo://history/history.html'));
  await expect.poll(() => schedeSu(app, pagina).then((s) => s[0] && s[0].attiva)).toBe(false);
  await shell.evaluate(() => { window.__secondo = window.filoShell.auth.signIn(); });
  await expect.poll(() => schedeSu(app, pagina).then((s) => s.map((x) => `${x.id}:${x.attiva}`).join())).toBe(`${scheda.id}:true`);
  const page = await paginaDi(app, pagina);
  await page.locator('#continua').click();
  const [a, b] = await shell.evaluate(() => Promise.all([window.__esito, window.__secondo]));
  expect(a.ok && b.ok, 'tutti e due i gesti hanno lo stesso esito').toBe(true);
});

test('una scheda d\'accesso dove l\'utente ha aperto altro resta sua: non torna davanti e non si chiude', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await risposteFinte(app, EMAIL);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  const altro = testServer.html('<p>un altro sito</p>').replace('127.0.0.1', 'blocked.test');
  await shell.evaluate(([id, u]) => window.filoShell.tabs.navigate(id, u), [scheda.id, altro]);
  await expect.poll(() => schedeSu(app, altro).then((s) => s.length)).toBe(1);

  await shell.evaluate(() => { window.__secondo = window.filoShell.auth.signIn(); });
  await expect.poll(() => schedeSu(app, pagina).then((s) => s.length), { message: 'serve una pagina d\'accesso nuova' }).toBe(1);
  const [nuova] = await schedeSu(app, pagina);
  expect(nuova.id).not.toBe(scheda.id);
  await (await paginaDi(app, pagina)).locator('#continua').click();
  expect((await shell.evaluate(() => window.__secondo)).ok).toBe(true);
  await expect.poll(() => schedeSu(app, pagina).then((s) => s.length)).toBe(0);
  expect((await schedeSu(app, altro)).map((s) => s.id), 'la scheda dell\'utente è rimasta').toEqual([scheda.id]);
});

test('chi è dentro Filo senza Google nelle schede: invito una volta, voce nel menu, accesso web con l\'email già scritta', async ({ app, shell, testServer, avvisi }) => {
  const pagina = await googleFinto(app, testServer);
  await risposteFinte(app, EMAIL);
  await avviaAccesso(shell);
  await (await paginaDi(app, pagina)).locator('#continua').click();
  expect((await esito(shell)).ok).toBe(true);
  await expect.poll(() => schedeSu(app, pagina).then((s) => s.length)).toBe(0);

  const stato = await shell.evaluate(() => window.filoShell.auth.status());
  expect(stato.googleNelleSchede).toBe(false);

  // L'invito, una volta sola.
  const invita = () => app.evaluate(() => {
    const M = process.getBuiltinModule('module');
    const k = Object.keys(M._cache).find((x) => /auth[\\/]prodottiGoogle\.js$/.test(x));
    return M._cache[k].exports.invitaSeServe();
  });
  expect(await invita()).toBe(true);
  const vista = await avvisi();
  const invito = vista.locator('.shell-notif', { hasText: 'YouTube, Gmail e Drive nelle schede' });
  await expect(invito).toBeVisible({ timeout: 8_000 });
  mkdirSync(SHOTS, { recursive: true });
  await vista.screenshot({ path: join(SHOTS, '1123-invito.png') });
  expect(await invita(), 'l\'invito non torna').toBe(false);

  // «Collega» dall'invito: l'accesso web a Google in una scheda, con l'email del profilo e YouTube come arrivo.
  await invito.locator('.shell-notif-action', { hasText: 'Collega' }).click();
  const url = await indirizzoDellAccesso(app, pagina);
  expect(url).toBeTruthy();
  const q = new URL(url).searchParams;
  expect(q.get('Email')).toBe(EMAIL);
  expect(q.get('continue')).toBe('https://www.youtube.com/');
  const [scheda] = await schedeSu(app, pagina);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);

  // Il menu dell'account, finché Google nelle schede non c'è: la voce per collegarlo e l'uscita che parla solo di Filo.
  for (const tema of ['light', 'dark']) {
    await app.evaluate(({ nativeTheme }, t) => { nativeTheme.themeSource = t; }, tema);
    const { popup, voci } = await vociMenuAccount(app, shell);
    expect(voci).toContain('Collega anche i prodotti Google');
    expect(voci).toContain('Esci da Filo');
    await popup.screenshot({ path: join(SHOTS, `1123-menu-${tema}.png`) });
  }
  await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'system'; });

  // La voce del menu fa la stessa cosa dell'invito.
  const { popup } = await vociMenuAccount(app, shell);
  // Il menu si chiude al clic: la chiusura può arrivare prima che Playwright chiuda il suo giro.
  await popup.locator('.item', { hasText: 'Collega anche i prodotti Google' }).click({ noWaitAfter: true }).catch(() => {});
  await expect.poll(() => schedeSu(app, pagina).then((s) => s.length)).toBe(1);

  // Google entra nelle schede: la voce sparisce, l'uscita dice che Google resta, e i suoi domini diventano protetti.
  await app.evaluate(({ session }) => session.defaultSession.cookies.set({
    url: 'https://accounts.google.com/', domain: '.google.com', name: 'SID', value: 'sid-prova', secure: true,
    expirationDate: Math.floor(Date.now() / 1000) + 3600,
  }));
  await expect.poll(() => shell.evaluate(() => window.filoShell.auth.status().then((s) => s.googleNelleSchede))).toBe(true);
  const dopo = await vociMenuAccount(app, shell);
  expect(dopo.voci).not.toContain('Collega anche i prodotti Google');
  expect(dopo.voci).toContain('Esci da Filo (Google resta collegato)');
  await dopo.popup.screenshot({ path: join(SHOTS, '1123-menu-collegato.png') });
  await expect.poll(() => app.evaluate(async () => {
    const s = await globalThis.SN_STORAGE.getSettings();
    return (s.security && s.security.cookies && s.security.cookies.loggedSites) || [];
  })).toContain('google.com');

  // Uscire da Filo non scollega Google nelle schede.
  await shell.evaluate(() => window.filoShell.auth.signOut());
  const sid = await app.evaluate(({ session }) => session.defaultSession.cookies.get({ name: 'SID' }).then((l) => l.length));
  expect(sid).toBe(1);
});

test('collegare i prodotti Google quando Google rifiuta la scheda: la scheda si chiude e una riga lo dice', async ({ app, shell, testServer, avvisi }) => {
  const pagina = await googleFinto(app, testServer, { rifiuta: true });
  const r = await shell.evaluate(() => window.filoShell.message({ type: 'auth_collega_google' }));
  expect(r.ok).toBe(true);
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif-msg', { hasText: 'Google non accetta l\'accesso dentro Filo, quindi YouTube, Gmail e Drive nelle schede restano scollegati' })).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => schedeSu(app, pagina).then((s) => s.length)).toBe(0);
  expect(await app.evaluate(() => globalThis.__aperture.length), 'il browser di sistema non collega le schede: non si apre').toBe(0);
});

test('un sito non può aprire l\'accesso ai prodotti Google', async ({ app, shell }) => {
  void shell;
  const r = await app.evaluate(async () => {
    const MSG = globalThis.SN_MSG.MSG;
    return globalThis.SN_HANDLE_MESSAGE({ type: MSG.AUTH_COLLEGA_GOOGLE }, { url: 'https://sito.example/', tab: null });
  });
  expect(r.ok).toBe(false);
  expect(r.code).toBe('forbidden');
});

test('Privacy: un account Google visto nelle schede rende persistente il jar di Google e ci porta i cookie', async ({ app, shell }) => {
  void shell;
  const out = await app.evaluate(async ({ session }) => {
    const M = process.getBuiltinModule('module');
    const mod = (re) => M._cache[Object.keys(M._cache).find((x) => re.test(x))].exports;
    const { applySettingsUpdate } = mod(/services[\\/]handlers\.js$/);
    const Cookies = mod(/services[\\/]cookies\.js$/);
    await applySettingsUpdate({ security: { cookies: { mode: 'privacy', trustedSites: [] } } });
    const effimera = Cookies.sessioneDelleSchede('https://accounts.google.com/');
    const giaYoutube = Cookies.sessioneDelleSchede('https://www.youtube.com/') === effimera;
    await effimera.cookies.set({
      url: 'https://accounts.google.com/', domain: '.google.com', name: 'SID', value: 'sid-privacy', secure: true,
      expirationDate: Math.floor(Date.now() / 1000) + 3600,
    });
    const persistente = session.fromPartition('persist:filo-priv-google.com');
    const scade = Date.now() + 8000;
    let sid = [];
    while (Date.now() < scade) {
      sid = await persistente.cookies.get({ name: 'SID' });
      if (sid.length) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const s = await globalThis.SN_STORAGE.getSettings();
    return {
      giaYoutube,
      fidati: s.security.cookies.trustedSites,
      sid: sid.map((c) => c.value),
      dopo: Cookies.sessioneDelleSchede('https://www.youtube.com/') === persistente,
    };
  });
  expect(out.giaYoutube, 'Google e YouTube nello stesso jar').toBe(true);
  expect(out.fidati).toContain('google.com');
  expect(out.sid).toEqual(['sid-privacy']);
  expect(out.dopo, 'una scheda nuova su YouTube trova il jar persistente').toBe(true);
  const stato = await shell.evaluate(() => window.filoShell.auth.status());
  expect(stato.googleNelleSchede).toBe(true);
});

test('il menu dell\'account si apre subito anche quando il token di Filo va rinnovato', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  // Firebase dà un token che scade subito, e il suo rinnovo impiega quattro secondi.
  await app.evaluate((_e, email) => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const jwt = `${b64({ alg: 'none' })}.${b64({ user_id: 'uid-prova', sub: 'uid-prova', email })}.x`;
    const vero = globalThis.fetch;
    const risposta = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } });
    globalThis.fetch = async (input, init) => {
      const u = String(input && input.url ? input.url : input);
      if (u.startsWith('https://oauth2.googleapis.com/token')) return risposta({ id_token: jwt });
      if (u.includes('accounts:signInWithIdp')) return risposta({ idToken: jwt, refreshToken: 'rt', email, displayName: 'X', expiresIn: '60' });
      if (u.includes('securetoken')) { await new Promise((r) => setTimeout(r, 4000)); return risposta({ id_token: jwt, expires_in: '3600' }); }
      return vero(input, init);
    };
  }, EMAIL);
  await avviaAccesso(shell);
  await (await paginaDi(app, pagina)).locator('#continua').click();
  expect((await esito(shell)).ok).toBe(true);
  const t0 = Date.now();
  const { voci } = await vociMenuAccount(app, shell);
  expect(voci).toContain('Esci da Filo');
  expect(Date.now() - t0, 'il menu aspetta il rinnovo del token').toBeLessThan(2000);
});

test('l\'accesso chiesto dalla finestra incognito porta davanti la finestra con la scheda di Google', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await shell.evaluate(() => window.filoShell.openIncognito());
  let inc = null;
  const scade = Date.now() + 15_000;
  while (!inc && Date.now() < scade) {
    inc = app.windows().find((w) => { try { return /shell\.html\?incognito=1/.test(w.url()); } catch (_) { return false; } });
    if (!inc) await new Promise((r) => setTimeout(r, 100));
  }
  await inc.waitForFunction(() => !!(window.filoShell && window.filoShell.auth));
  // Senza un gestore di finestre il fuoco non si legge: si conta la richiesta di venire davanti.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    globalThis.__davanti = 0;
    const focus = w.focus.bind(w);
    w.focus = (...a) => { globalThis.__davanti++; return focus(...a); };
  });
  await inc.evaluate(() => { window.__esito = window.filoShell.auth.signIn(); });
  expect(await indirizzoDellAccesso(app, pagina)).toBeTruthy();
  expect(await app.evaluate(() => globalThis.__davanti), 'la finestra normale resta dietro quella incognito').toBeGreaterThan(0);
  const [scheda] = await schedeSu(app, pagina);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);
  expect((await inc.evaluate(() => window.__esito)).code).toBe('annullato');
});

// Riaperta dopo un riavvio o dall'archivio, la pagina d'accesso porterebbe a un ritorno che non ascolta più.
test('la pagina d\'accesso in attesa non si riapre al prossimo avvio, e chiusa non finisce nell\'archivio', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  const altra = testServer.html('<title>Mia</title><p>mia</p>', { pubblico: true });
  await shell.evaluate((u) => window.filoShell.tabs.open(u), altra);
  await avviaAccesso(shell);
  expect(await indirizzoDellAccesso(app, pagina)).toBeTruthy();
  const salvate = () => app.evaluate(async () => {
    const s = await globalThis.SN_STORAGE.getRaw('sn_open_tabs', null);
    return (s && s.tabs) || [];
  });
  await expect.poll(salvate, { message: 'la scheda dell\'utente si salva' }).toContain(altra);
  await new Promise((r) => setTimeout(r, 1000));
  expect((await salvate()).filter((u) => u.startsWith(pagina + '?'))).toEqual([]);

  const [scheda] = await schedeSu(app, pagina);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);
  expect((await esito(shell)).code).toBe('annullato');
  await new Promise((r) => setTimeout(r, 1000));
  const archivio = await app.evaluate(async () => {
    const l = await globalThis.SN_ARCHIVED_TABS.list();
    return (Array.isArray(l) ? l : (l && l.items) || []).map((x) => x.url);
  });
  expect(archivio.filter((u) => String(u).startsWith(pagina + '?'))).toEqual([]);
});

test('«Collega anche i prodotti Google» chiesto di nuovo riporta davanti la stessa pagina d\'accesso', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await shell.evaluate(() => window.filoShell.message({ type: 'auth_collega_google' }));
  expect(await indirizzoDellAccesso(app, pagina)).toBeTruthy();
  const [scheda] = await schedeSu(app, pagina);
  await shell.evaluate(() => window.filoShell.tabs.open('filo://history/history.html'));
  await expect.poll(() => schedeSu(app, pagina).then((s) => s[0] && s[0].attiva)).toBe(false);
  await shell.evaluate(() => window.filoShell.message({ type: 'auth_collega_google' }));
  await expect.poll(() => schedeSu(app, pagina).then((s) => s.map((x) => `${x.id}:${x.attiva}`).join())).toBe(`${scheda.id}:true`);
});

test('una pagina d\'accesso che non si carica: si continua nel browser con il motivo vero, e l\'invito a collegare resta', async ({ app, shell, testServer, avvisi }) => {
  await googleFinto(app, testServer);
  // Una porta dove nessuno risponde: la pagina d'accesso non si carica.
  await app.evaluate(() => {
    const M = process.getBuiltinModule('module');
    const k = Object.keys(M._cache).find((x) => /auth[\\/]config\.js$/.test(x));
    M._cache[k].exports.authEndpoint = 'http://sito-pubblico.test:9/o/oauth2/v2/auth';
  });
  await avviaAccesso(shell);
  await expect.poll(() => app.evaluate(() => globalThis.__aperture.length), { timeout: 15_000 }).toBe(1);
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif-msg', { hasText: 'non si è caricata' })).toBeVisible({ timeout: 8_000 });
  expect((await vista.locator('.shell-notif-msg').allInnerTexts()).join(' | ')).not.toContain('Google non accetta');
  const invitoSegnato = await app.evaluate(({ app: a }) => {
    const fs = process.getBuiltinModule('fs');
    const path = process.getBuiltinModule('path');
    return fs.existsSync(path.join(a.getPath('userData'), 'invito-prodotti-google'));
  });
  expect(invitoSegnato, 'l\'invito a collegare i prodotti Google non deve sparire per una pagina non caricata').toBe(false);
});

// #1281 — la scheda dell'accesso segue finestra e destino giusti: appena esce da Google è dell'utente, da incognito
// non porta niente nella finestra normale, e l'icona del profilo durante l'attesa la riporta davanti.
test('la scheda d\'accesso portata su un altro sito torna dell\'utente: si salva, chiusa va nell\'archivio, nessun «Accesso annullato»', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  const altro = testServer.html('<title>Altro</title><p>un altro sito</p>').replace('127.0.0.1', 'blocked.test');
  await shell.evaluate(([id, u]) => window.filoShell.tabs.navigate(id, u), [scheda.id, altro]);
  await expect.poll(() => schedeSu(app, altro).then((s) => s.length)).toBe(1);
  const salvate = () => app.evaluate(async () => ((await globalThis.SN_STORAGE.getRaw('sn_open_tabs', null)) || {}).tabs || []);
  await expect.poll(salvate, { message: 'la scheda dell\'utente si salva fra quelle da riaprire', timeout: 8_000 }).toContain(altro);

  await shell.evaluate(() => { window.__chiuso = null; window.__esito.then((r) => { window.__chiuso = r; }); });
  await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);
  const archivio = () => app.evaluate(async () => {
    const l = await globalThis.SN_ARCHIVED_TABS.list();
    return (Array.isArray(l) ? l : (l && l.items) || []).map((x) => x.url);
  });
  await expect.poll(archivio, { message: 'chiusa, la scheda dell\'utente va nell\'archivio', timeout: 8_000 }).toContain(altro);
  expect(await shell.evaluate(() => window.__chiuso), 'una scheda che mostra altro non annulla l\'accesso').toBe(null);
});

test('«Collega anche i prodotti Google» da incognito: arrivo YouTube, niente della pagina incognito nella finestra normale', async ({ app, shell, testServer }) => {
  const SEGRETO = 'https://www.youtube.com/watch?v=visto-in-incognito';
  const pagina = await googleFinto(app, testServer);
  await shell.evaluate(() => window.filoShell.openIncognito());
  let inc = null;
  await expect.poll(() => {
    inc = app.windows().find((w) => { try { return /shell\.html\?incognito=1/.test(w.url()); } catch (_) { return false; } });
    return !!inc;
  }, { timeout: 15_000 }).toBe(true);
  await inc.waitForFunction(() => !!(window.filoShell && window.filoShell.message));
  await app.evaluate(({ BrowserWindow }, u) => {
    BrowserWindow.getAllWindows().find((x) => x._filoTabs && x._filoIncognito)._filoTabs.openTab(u, { activate: true });
  }, SEGRETO);
  const r = await inc.evaluate(() => window.filoShell.message({ type: 'auth_collega_google' }));
  expect(r && r.ok, JSON.stringify(r)).toBe(true);
  const url = await indirizzoDellAccesso(app, pagina);
  expect(url).toBeTruthy();
  expect(new URL(url).searchParams.get('continue'), 'dopo l\'accesso la finestra normale va su YouTube').toBe('https://www.youtube.com/');
  const normale = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return w._filoTabs.tabs.map((t) => String(t.url || ''));
  });
  expect(normale.some((u) => u.startsWith(pagina)), 'la pagina d\'accesso sta nella finestra normale').toBe(true);
  expect(normale.filter((u) => u.includes('visto-in-incognito')), 'nessun indirizzo dell\'incognito fra le schede normali').toEqual([]);
});

// #1806.1 — la scheda è dell'utente appena Filo la porta altrove, anche su una sua pagina; i passaggi che fanno le
// pagine dell'accesso (il login di un'azienda, Microsoft o Okta) restano dell'accesso.
function loginAziendale(testServer) {
  return testServer.html(`<title>Login aziendale</title><button id="entra">Entra</button>
<script>document.getElementById('entra').onclick = () => { location.href = new URLSearchParams(location.search).get('torna'); };</script>`)
    .replace('127.0.0.1', 'blocked.test');
}
// Dalla pagina di Google al login dell'azienda, che poi rimanda a `torna` (di solito di nuovo Google).
async function passaDallAzienda(app, pagina, azienda, torna = null) {
  const google = await paginaDi(app, pagina);
  await google.evaluate(([a, t]) => { location.href = a + '?torna=' + encodeURIComponent(t || location.href); }, [azienda, torna]);
  return paginaDi(app, azienda);
}
const salvateFra = (app) => app.evaluate(async () => ((await globalThis.SN_STORAGE.getRaw('sn_open_tabs', null)) || {}).tabs || []);
const attiva = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activeId);
const esiste = (app, id) => app.evaluate(({ BrowserWindow }, i) => !!BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.find((x) => x.id === i), id);

test('la scheda d\'accesso portata sulla home di Filo è dell\'utente: l\'icona del profilo non la riporta davanti, chiusa non annulla', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  await shell.evaluate((id) => window.filoShell.tabs.navigate(id, 'filo://newtab/'), scheda.id);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, id) => {
    const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.find((x) => x.id === id);
    return t ? String(t.url || '') : 'chiusa';
  }, scheda.id), { timeout: 8_000 }).toMatch(/^filo:\/\/newtab/);

  await shell.evaluate(() => window.filoShell.tabs.open('filo://history/history.html'));
  await expect.poll(() => attiva(app)).not.toBe(scheda.id);
  const storia = await attiva(app);
  await vociMenuAccount(app, shell);
  await new Promise((r) => setTimeout(r, 800));
  expect(await attiva(app), 'il clic sul profilo non riporta davanti la home come se fosse Google').toBe(storia);

  await shell.evaluate(() => { window.__chiuso = null; window.__esito.then((r) => { window.__chiuso = r; }); });
  await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);
  await new Promise((r) => setTimeout(r, 1500));
  expect(await shell.evaluate(() => window.__chiuso), 'una scheda che mostra la home non annulla l\'accesso').toBe(null);
});

test('un account di lavoro passa dal login della sua azienda: la scheda resta dell\'accesso, che riesce e la chiude', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await risposteFinte(app, EMAIL);
  const prima = (await shell.evaluate(() => window.filoShell.tabs.snapshot())).tabs.length;
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  const azienda = loginAziendale(testServer);
  const login = await passaDallAzienda(app, pagina, azienda);

  // Sul login dell'azienda la scheda è ancora dell'accesso: non si salva, e chiedere l'accesso la riporta davanti.
  await shell.evaluate(() => window.filoShell.tabs.open('filo://history/history.html'));
  await expect.poll(() => attiva(app)).not.toBe(scheda.id);
  await shell.evaluate(() => { window.__secondo = window.filoShell.auth.signIn(); });
  await expect.poll(() => attiva(app), { timeout: 5_000 }).toBe(scheda.id);
  expect((await salvateFra(app)).filter((u) => String(u).startsWith(azienda)), 'il login dell\'azienda non si riapre al prossimo avvio').toEqual([]);

  await login.locator('#entra').click();
  await (await paginaDi(app, pagina)).locator('#continua').click();
  const r = await esito(shell);
  expect(r.ok, r.error).toBe(true);
  expect((await shell.evaluate(() => window.__secondo)).ok).toBe(true);
  await expect.poll(() => esiste(app, scheda.id), { message: 'la scheda dell\'accesso resta sul ritorno a Filo' }).toBe(false);
  const snap = await shell.evaluate(() => window.filoShell.tabs.snapshot());
  expect(snap.tabs.length, 'resta solo la cronologia aperta durante l\'attesa').toBe(prima + 1);
  expect((await salvateFra(app)).filter((u) => /127\.0\.0\.1:\d+\/\?code=/.test(String(u)))).toEqual([]);
});

test('dopo il login dell\'azienda Google rifiuta la scheda: Filo se ne accorge e l\'accesso passa al browser di sistema', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const azienda = loginAziendale(testServer);
  const login = await passaDallAzienda(app, pagina, azienda, `${new URL(pagina).origin}/v3/signin/rejected?rrk=46`);
  await login.locator('#entra').click();
  await expect.poll(() => app.evaluate(() => globalThis.__aperture.length), { timeout: 10_000 }).toBe(1);
  expect((await app.evaluate(() => globalThis.__aperture[0])).startsWith(pagina + '?')).toBe(true);
  const snap = await shell.evaluate(() => window.filoShell.tabs.snapshot());
  expect(snap.tabs.some((t) => /signin\/rejected/.test(t.url || '')), 'la pagina del rifiuto è rimasta in una scheda').toBe(false);
});

test('collegare i prodotti Google passando dal login dell\'azienda: un rifiuto di Google dopo si vede ancora', async ({ app, shell, testServer, avvisi }) => {
  const pagina = await googleFinto(app, testServer);
  expect((await shell.evaluate(() => window.filoShell.message({ type: 'auth_collega_google' }))).ok).toBe(true);
  await indirizzoDellAccesso(app, pagina);
  const azienda = loginAziendale(testServer);
  const login = await passaDallAzienda(app, pagina, azienda, `${new URL(pagina).origin}/v3/signin/rejected?rrk=46`);
  await login.locator('#entra').click();
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif-msg', { hasText: 'YouTube, Gmail e Drive nelle schede restano scollegati' })).toBeVisible({ timeout: 8_000 });
  const snap = await shell.evaluate(() => window.filoShell.tabs.snapshot());
  expect(snap.tabs.some((t) => /signin\/rejected/.test(t.url || '')), 'la pagina del rifiuto è rimasta in una scheda').toBe(false);
});

test('la scheda presa dall\'utente e riportata sull\'accesso: arrivata al ritorno a Filo si chiude lo stesso', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await risposteFinte(app, EMAIL);
  await avviaAccesso(shell);
  const url = await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  const altro = testServer.html('<title>Altro</title><p>un altro sito</p>').replace('127.0.0.1', 'blocked.test');
  await shell.evaluate(([id, u]) => window.filoShell.tabs.navigate(id, u), [scheda.id, altro]);
  await expect.poll(() => schedeSu(app, altro).then((s) => s.length)).toBe(1);
  await shell.evaluate(([id, u]) => window.filoShell.tabs.navigate(id, u), [scheda.id, url]);
  await (await paginaDi(app, pagina)).locator('#continua').click();
  expect((await esito(shell)).ok).toBe(true);
  await expect.poll(() => esiste(app, scheda.id), { message: 'la scheda resta sul ritorno a Filo' }).toBe(false);
});

test('con l\'accesso in attesa, il clic sull\'icona del profilo riporta davanti la scheda di Google e apre il menu', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  const { popup } = await vociMenuAccount(app, shell);
  await popup.locator('.item', { hasText: 'Accedi con Google' }).click();
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  await shell.evaluate(() => window.filoShell.tabs.open('filo://history/history.html'));
  await expect.poll(() => schedeSu(app, pagina).then((s) => s[0] && s[0].attiva)).toBe(false);
  expect(await shell.evaluate(() => document.getElementById('nav-account').dataset.tip)).toMatch(/Accesso in corso/);
  const { voci } = await vociMenuAccount(app, shell);
  await expect.poll(() => schedeSu(app, pagina).then((s) => s.map((x) => `${x.id}:${x.attiva}`).join()), { timeout: 5_000 })
    .toBe(`${scheda.id}:true`);
  expect(voci, 'il menu dell\'attesa resta com\'è').toEqual(expect.arrayContaining(['Lascia stare']));
  expect(await app.evaluate(() => globalThis.__aperture.length), 'il browser di sistema non si riapre per il clic').toBe(0);
});

const tornaAllaScheda = (app) => app.evaluate(() => {
  const M = process.getBuiltinModule('module');
  const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
  return M._cache[k].exports.tornaAllaScheda();
});

// #1806.1 — una ricerca scritta nella barra della scheda d'accesso va su Google (qui: un'altra pagina del sito
// d'accesso), e da lì l'utente apre un risultato: la scheda è sua anche se il risultato l'ha aperto un link.
async function cercaEApriRisultato(app, shell, testServer, pagina) {
  const risultato = testServer.html('<title>Risultato</title><p>un articolo</p>').replace('127.0.0.1', 'blocked.test');
  const ricerca = testServer.html(`<title>Ricerca</title><a id="r" href="${risultato}">Primo risultato</a>`, { pubblico: true });
  const [scheda] = await schedeSu(app, pagina);
  await shell.evaluate(([id, u]) => window.filoShell.tabs.navigate(id, u), [scheda.id, ricerca]);
  const suRicerca = () => app.windows().find((w) => { try { return w.url() === ricerca; } catch (_) { return false; } });
  await expect.poll(() => !!suRicerca(), { timeout: 10_000 }).toBe(true);
  await suRicerca().locator('#r').click();
  await expect.poll(() => schedeSu(app, risultato).then((s) => s.length)).toBe(1);
  return { scheda, risultato };
}

test('una ricerca nella scheda d\'accesso e un risultato aperto: la scheda è dell\'utente e resta quando l\'accesso scade', async ({ app, shell, testServer }) => {
  // I dieci minuti dell'attesa dell'accesso, accorciati.
  await app.evaluate(() => {
    const vero = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...a) => vero(fn, ms === 10 * 60 * 1000 ? 3000 : ms, ...a);
  });
  const pagina = await googleFinto(app, testServer);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const { scheda, risultato } = await cercaEApriRisultato(app, shell, testServer, pagina);
  expect(await tornaAllaScheda(app), 'il clic sul profilo riporterebbe davanti il risultato come se fosse Google').toBe(false);
  expect((await esito(shell)).code).toBe('scaduto');
  await new Promise((r) => setTimeout(r, 800));
  expect(await esiste(app, scheda.id), 'la scheda col risultato si è chiusa da sola').toBe(true);
  expect((await schedeSu(app, risultato)).length).toBe(1);
});

test('una ricerca nella scheda d\'accesso e un risultato aperto: chiuderla non annulla l\'accesso', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const { scheda } = await cercaEApriRisultato(app, shell, testServer, pagina);
  await shell.evaluate(() => { window.__chiuso = null; window.__esito.then((r) => { window.__chiuso = r; }); });
  await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);
  await new Promise((r) => setTimeout(r, 1500));
  expect(await shell.evaluate(() => window.__chiuso), 'una scheda qualunque chiusa dà l\'accesso per annullato').toBe(null);
});

test('il login dell\'azienda che non si carica: la pagina d\'errore resta dell\'accesso, che torna davanti e chiusa si annulla', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  // Il login dell'azienda fuori dalla rete dell'ufficio: la connessione viene rifiutata.
  const google = await paginaDi(app, pagina);
  await google.evaluate(() => { location.href = 'http://blocked.test:9/sso'; });
  await expect.poll(() => app.evaluate(({ BrowserWindow }, id) => {
    const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.find((x) => x.id === id);
    try { return t ? t.view.webContents.getURL() : 'chiusa'; } catch (_) { return ''; }
  }, scheda.id), { timeout: 10_000 }).toMatch(/^filo:/);
  await shell.evaluate(() => window.filoShell.tabs.open('filo://history/history.html'));
  await expect.poll(() => attiva(app)).not.toBe(scheda.id);
  expect(await tornaAllaScheda(app), 'il clic sul profilo non riporta più la scheda dell\'accesso').toBe(true);
  await expect.poll(() => attiva(app)).toBe(scheda.id);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);
  const r = await esito(shell);
  expect(r.code, 'chiusa la scheda dell\'accesso, l\'accesso resta in attesa').toBe('annullato');
});

// #1806.2 — una navigazione di Filo verso un passo che l'accesso ha già attraversato (ricarica, «Riprova», Indietro)
// lascia la scheda all'accesso: il clic sul profilo la riporta davanti, e chiuderla annulla l'accesso.
const schedaDi = (id) => BrowserWindowTrova(id);
function BrowserWindowTrova() { return null; }
const statoScheda = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.find((x) => x.id === i);
  if (!t) return { url: 'chiusa', carica: false };
  try { return { url: t.view.webContents.getURL(), carica: t.view.webContents.isLoading() }; } catch (_) { return { url: '', carica: true }; }
}, id);
// Le navigazioni che la scheda avvisa da qui in poi, per sapere quando quella chiesta è partita.
const segnaPercorso = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.find((x) => x.id === i);
  const vero = t._sorvegliante;
  globalThis.__percorso = [];
  t._sorvegliante = (ev, d) => { globalThis.__percorso.push(`${ev} ${(d && d.url) || ''}`); return vero(ev, d); };
}, id);
async function arrivataDopo(app, id, verso) {
  await expect.poll(() => app.evaluate(() => globalThis.__percorso), { timeout: 10_000 })
    .toEqual(expect.arrayContaining([expect.stringMatching(new RegExp('^naviga ' + verso.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))]));
  await expect.poll(() => statoScheda(app, id).then((s) => s.carica), { timeout: 10_000 }).toBe(false);
}
async function ancoraDellAccesso(app, shell, id, perche) {
  await shell.evaluate(() => window.filoShell.tabs.open('filo://history/history.html'));
  await expect.poll(() => attiva(app)).not.toBe(id);
  expect(await tornaAllaScheda(app), perche).toBe(true);
  await expect.poll(() => attiva(app)).toBe(id);
  await shell.evaluate((i) => window.filoShell.tabs.close(i), id);
  const r = await shell.evaluate(() => Promise.race([window.__esito, new Promise((ok) => setTimeout(() => ok({ code: 'in attesa' }), 4000))]));
  expect(r.code, 'chiusa la scheda dell\'accesso, l\'accesso è annullato').toBe('annullato');
}

test('ricaricato il login dell\'azienda, la scheda resta dell\'accesso', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  const azienda = loginAziendale(testServer);
  await passaDallAzienda(app, pagina, azienda);
  await segnaPercorso(app, scheda.id);
  await shell.evaluate((id) => window.filoShell.tabs.reload(id), scheda.id);
  await arrivataDopo(app, scheda.id, azienda);
  await ancoraDellAccesso(app, shell, scheda.id, 'ricaricata, la scheda non è più dell\'accesso');
});

test('«Riprova» sulla pagina d\'errore del login dell\'azienda, la scheda resta dell\'accesso', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  const sso = 'http://blocked.test:9/sso';
  await (await paginaDi(app, pagina)).evaluate((u) => { location.href = u; }, sso);
  const errore = await paginaDi(app, 'filo://error/error.html');
  await segnaPercorso(app, scheda.id);
  await errore.locator('#err-retry').click();
  await arrivataDopo(app, scheda.id, sso);
  await ancoraDellAccesso(app, shell, scheda.id, 'dopo «Riprova» la scheda non è più dell\'accesso');
});

test('Indietro da Google al login dell\'azienda, la scheda resta dell\'accesso', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  const azienda = loginAziendale(testServer);
  const login = await passaDallAzienda(app, pagina, azienda);
  await login.locator('#entra').click();
  await expect.poll(() => statoScheda(app, scheda.id).then((s) => s.url)).toMatch(new RegExp('^' + pagina.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  await segnaPercorso(app, scheda.id);
  await shell.evaluate((id) => window.filoShell.tabs.back(id), scheda.id);
  await arrivataDopo(app, scheda.id, azienda);
  await ancoraDellAccesso(app, shell, scheda.id, 'tornata indietro dentro l\'accesso, la scheda non è più sua');
});

test('Indietro fra due passi di Google a pagina intera, la scheda resta dell\'accesso', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  const scelta = testServer.html('<title>Scegli un account</title><p>Scegli un account</p>', { pubblico: true });
  const consenso = testServer.html('<title>Consenso</title><p>Consenso</p>', { pubblico: true });
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  await (await paginaDi(app, pagina)).evaluate((u) => { location.href = u; }, scelta);
  await expect.poll(() => statoScheda(app, scheda.id).then((s) => s.url)).toBe(scelta);
  await app.windows().find((w) => { try { return w.url() === scelta; } catch (_) { return false; } }).evaluate((u) => { location.href = u; }, consenso);
  await expect.poll(() => statoScheda(app, scheda.id).then((s) => s.url)).toBe(consenso);
  await segnaPercorso(app, scheda.id);
  await shell.evaluate((id) => window.filoShell.tabs.back(id), scheda.id);
  await arrivataDopo(app, scheda.id, scelta);
  await ancoraDellAccesso(app, shell, scheda.id, 'tornata al passo prima, la scheda non è più dell\'accesso');
});
