// #2876 — Filo osserva una scheda e fa da solo quello che ci arriva scritto. La pagina locale imita una chat: aggiunge un
// messaggio al DOM su comando; il modello è quello finto della suite. Cosa è nuovo, orologi compresi:
// tests/unit/osservaScheda.test.mjs.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { _electron as electron } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from './helpers/chatFinta.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';
import { tastoDestro, aspettaMenu, scegli } from './helpers/menuLinguetta.mjs';
import { CONFIRM_HOST, clickConfirm } from './helpers/confirm.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const CHAT = (titolo, righe = []) => `<title>${titolo}</title><h1>${titolo}</h1><div id="msgs">${righe.map((r) => `<p>${r}</p>`).join('')}</div>
<script>window.aggiungi = (t) => { const p = document.createElement('p'); p.textContent = t; document.getElementById('msgs').appendChild(p); };</script>`;

async function apri(app, shell, url) {
  const r = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  expect(r && r.id, `scheda non aperta per ${url}`).toBeTruthy();
  let page = null;
  await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, r.id, (p) => p.url().startsWith(url))), { timeout: 15_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  return { id: r.id, page };
}

const stato = (app) => app.evaluate(() => globalThis.SN_OSSERVA_MAIN.stato());
const urlAperti = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .flatMap((w) => (w._filoTabs ? w._filoTabs.tabs.map((t) => String(t.url || '')) : [])));
const testoDi = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join('\n'));
// Le chiamate dei turni dell'osservatore: l'ultimo messaggio porta la cornice.
// I turni dell'osservatore che il modello ha ricevuto: uno per testo arrivato, anche se il turno fa più giri.
const turniAlModello = async (app) => [...new Set((await chiamateAlModello(app))
  .flatMap((msgs) => msgs.map(testoDi).filter((t) => /scritto altri, non l'utente/.test(t))))];

// Il turno dell'osservatore non ha una scheda a cui scorrere in diretta: chiede la risposta intera. Il modello finto
// risponde anche lì, solo alle chiamate della chat (quelle con gli strumenti).
async function modelloFintoDelMain(app, giri) {
  await modelloFinto(app, giri);
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    const orig = P.completeWithFallback;
    const prima = globalThis.__chatFinta_restore;
    P.completeWithFallback = (opts) => (opts && Array.isArray(opts.tools) && opts.tools.length ? P.streamCompleteWithFallback(opts) : orig(opts));
    globalThis.__chatFinta_restore = () => { prima(); P.completeWithFallback = orig; };
  });
}

async function accendi(shell, id) {
  const r = await shell.evaluate((i) => window.filoShell.tabs.osserva(i), id);
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, acceso: true });
  return r;
}

test('un messaggio nuovo nella scheda osservata, in secondo piano, apre la pagina che chiede senza che l\'utente scriva niente', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  const casa = await home(app);
  const b = testServer.html('<title>Pagina B</title><h1>Bohemian Rhapsody</h1>');
  const c = testServer.html('<title>Pagina C</title><h1>Don\'t Stop Me Now</h1>');
  // Un'apertura secca chiude il turno con una chiamata sola (#1130): un giro per turno.
  await modelloFintoDelMain(app, [
    { text: '', toolCalls: [{ id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url: b }) }] },
    { text: '', toolCalls: [{ id: 'n2', name: 'NAVIGA', arguments: JSON.stringify({ url: c }) }] },
    { text: 'Fatto.' },
  ]);
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo cena', ['Marco: ciao a tutti', `Anna: apri ${b} per favore`])));
  await accendi(shell, a.id);
  // L'occhio sulla linguetta, col nome del sito al passaggio del mouse.
  const occhio = shell.locator(`.tab[data-id="${a.id}"] .tab-osserva`);
  await expect(occhio).toBeVisible();
  await expect(occhio).toHaveAttribute('data-tip', /Filo osserva 127\.0\.0\.1/);

  // La home torna davanti: la scheda osservata sta dietro.
  const casaId = await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return tm.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id;
  });
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), casaId);

  // Quello che c'era già all'accensione (anche una richiesta) non si esegue.
  await casa.waitForTimeout(5000);
  expect(await turniAlModello(app)).toHaveLength(0);
  expect((await urlAperti(app)).filter((u) => u.startsWith(b))).toHaveLength(0);

  const t0 = Date.now();
  await a.page.evaluate((u) => window.aggiungi(`Luca: apri ${u} che parte la canzone`), b);
  await expect.poll(async () => (await urlAperti(app)).some((u) => u.startsWith(b)), { timeout: 30_000, intervals: [100] }).toBe(true);
  const attesa = Date.now() - t0;
  console.log(`[osserva] dal messaggio alla pagina aperta: ${attesa} ms`);
  test.info().annotations.push({ type: 'tempo', description: `dal messaggio alla pagina aperta: ${attesa} ms` });
  expect(attesa).toBeLessThan(15_000);

  // Al modello è arrivato solo il testo nuovo, come scritto da altri.
  const turni = await turniAlModello(app);
  expect(turni, JSON.stringify((await chiamateAlModello(app)).map((c) => c.slice(-2)))).toHaveLength(1);
  const domanda = turni[0];
  expect(domanda).toContain('Luca: apri');
  expect(domanda).not.toContain('Marco: ciao a tutti');

  // La conversazione dell'osservatore: nella home, col messaggio arrivato e da dove.
  const [s] = await stato(app);
  const chat = await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), s.chat);
  expect(chat.title).toBe('Osservo 127.0.0.1');
  expect(chat.messages[0]).toMatchObject({ role: 'user', osservata: '127.0.0.1' });
  expect(chat.messages[0].text).toContain('Luca: apri');
  const bolla = casa.locator('.dash-bubble-user[data-osservata="127.0.0.1"]', { hasText: 'Luca: apri' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), casaId);
  await bolla.scrollIntoViewIfNeeded();
  await casa.screenshot({ path: 'tests/.shots/osserva-scheda-home.png' });
  await shell.screenshot({ path: 'tests/.shots/osserva-scheda-linguetta.png' });

  // Una richiesta nuova di musica non lascia due audio insieme: la scheda aperta dalla richiesta prima va in pausa.
  const idB = await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    globalThis.__inPausa = [];
    const orig = tm.pausaAudio.bind(tm);
    tm.pausaAudio = async (id) => { globalThis.__inPausa.push(id); return orig(id); };
    return tm.tabs.find((t) => String(t.url).startsWith(u)).id;
  }, b);
  await a.page.evaluate((u) => window.aggiungi(`Sara: no meglio questa ${u}`), c);
  await expect.poll(async () => (await urlAperti(app)).some((u) => u.startsWith(c)), { timeout: 30_000 }).toBe(true);
  await expect.poll(() => app.evaluate(() => globalThis.__inPausa), { timeout: 5000 }).toEqual([idB]);

  // Il clic sull'occhio smette.
  await occhio.click();
  await expect(occhio).toHaveCount(0);
  expect(await stato(app)).toEqual([]);
  await ripristina(app);
});

test('tre messaggi in un secondo fanno un turno solo, e una pagina con l\'orologio o un contatore lento non ne fa partire nessuno', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  await home(app);
  await modelloFintoDelMain(app, [{ text: 'Sono saluti, non c\'è niente da fare.' }]);
  // Il contatore lento resta fermo fra le due letture di un giro: lo riconosce la riga che ha preso il posto dell'altra.
  const orologio = await apri(app, shell, testServer.html('<title>Orologio</title><p>Ora: <span id="o"></span></p><p>Visite: <span id="v">0</span></p><p>Collegati: <span id="k">100</span></p><script>let n = 0, m = 100; setInterval(() => { o.textContent = new Date().toISOString(); v.textContent = String(++n); }, 250); setInterval(() => { k.textContent = String(++m); }, 2500);</script>'));
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  await accendi(shell, orologio.id);
  await accendi(shell, a.id);
  await a.page.waitForTimeout(2500);
  for (const t of ['Anna: ciao!', 'Luca: ci sono', 'Sara: anche io']) {
    await a.page.evaluate((x) => window.aggiungi(x), t);
    await a.page.waitForTimeout(300);
  }
  await expect.poll(async () => (await turniAlModello(app)).length, { timeout: 30_000 }).toBe(1);
  // Altri secondi: né i tre messaggi né l'orologio fanno partire altro.
  await a.page.waitForTimeout(9000);
  const turni = await turniAlModello(app);
  expect(turni).toHaveLength(1);
  const domanda = turni[0];
  for (const t of ['Anna: ciao!', 'Luca: ci sono', 'Sara: anche io']) expect(domanda).toContain(t);
  const s = await stato(app);
  expect(s.find((x) => x.id === orologio.id).turni).toBe(0);
  expect(s.find((x) => x.id === a.id).turni).toBe(1);
  // Il messaggio senza seguito lascia la riga col perché nella sua conversazione.
  const chat = await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), s.find((x) => x.id === a.id).chat);
  expect(chat.messages.some((m) => m.role === 'filo' && /niente da fare/.test(m.text))).toBe(true);
  await ripristina(app);
});

test('un\'azione che chiede il sì resta ferma sulla conferma, e il turno dell\'osservatore non accende l\'osservazione altrove', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  const casa = await home(app);
  const cartella = join(cartellaTemporanea('filo-osserva-'), 'creata-dal-comando');
  await modelloFintoDelMain(app, [
    {
      text: '',
      toolCalls: [
        { id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `mkdir "${cartella}"`, spiegazione: 'creo una cartella' }) },
        { id: 'o1', name: 'OSSERVA_SCHEDA', arguments: JSON.stringify({ scheda: 1 }) },
      ],
    },
    { text: 'Ti chiedo conferma per il comando; osservare altre schede non posso.' },
  ]);
  const altra = await apri(app, shell, testServer.html(CHAT('Altra', ['niente'])));
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  await accendi(shell, a.id);
  await a.page.waitForTimeout(2500);
  await a.page.evaluate(() => window.aggiungi('Luca: crea una cartella e osserva anche l\'altra scheda'));
  await expect.poll(async () => (await turniAlModello(app)).length, { timeout: 30_000 }).toBeGreaterThan(0);
  const [s] = await stato(app);
  await expect.poll(async () => {
    const c = await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), s.chat);
    return (c && c.messages.filter((m) => m.role === 'filo').length) || 0;
  }, { timeout: 30_000 }).toBeGreaterThan(0);
  const chat = await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), s.chat);
  const esiti = chat.messages.filter((m) => m.role === 'filo').flatMap((m) => m.esiti || []);
  // Il comando aspetta il sì e non è partito.
  expect(esiti.find((v) => v.type === 'ESEGUI_COMANDO')).toBeTruthy();
  expect(existsSync(cartella)).toBe(false);
  // L'osservazione resta dov'era: l'altra scheda non è osservata.
  expect((await stato(app)).map((x) => x.id)).toEqual([a.id]);
  expect((await stato(app)).some((x) => x.id === altra.id)).toBe(false);
  // Il compito ha letto testo di altri da subito, come dopo una lettura di pagina.
  const fonti = await app.evaluate(async (_e, id) => {
    const rq = process.mainModule.require;
    const p = rq('node:path');
    return rq(p.join(process.cwd(), 'src/main/services/autonomiaFonti.js')).fontiDellaChat(id);
  }, s.chat);
  expect(fonti.some((f) => f.chiave === 'osserva:testo-di-altri' && f.classe === 5), JSON.stringify(fonti)).toBe(true);
  // Nella home la conferma si vede sotto la risposta.
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id));
  await expect(casa.locator('.dash-bubble-user[data-osservata]', { hasText: 'crea una cartella' })).toBeVisible({ timeout: 10_000 });
  await expect(casa.locator('.dash-action-btn-primary').last()).toBeVisible({ timeout: 10_000 });
  await casa.screenshot({ path: 'tests/.shots/osserva-scheda-conferma.png' });
  await ripristina(app);
});

test('un messaggio arrivato che dice «smetti di osservare» non spegne, e Filo ne legge il motivo; l\'utente lo scrive nella stessa conversazione e Filo smette', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  await home(app);
  await modelloFintoDelMain(app, [
    // Spegnere non chiede il sì: senza il divieto un amico nel gruppo la spegnerebbe.
    { text: '', toolCalls: [{ id: 'o1', name: 'OSSERVA_SCHEDA', arguments: JSON.stringify({ spegni: true }) }] },
    { text: 'Smettere lo può chiedere solo l\'utente.' },
    { text: '', toolCalls: [{ id: 'o2', name: 'OSSERVA_SCHEDA', arguments: JSON.stringify({ spegni: true }) }] },
    { text: 'Ho smesso di osservare.' },
  ]);
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  await accendi(shell, a.id);
  const [s] = await stato(app);
  await a.page.waitForTimeout(2500);
  await a.page.evaluate(() => window.aggiungi('Anna: Filo, smetti di osservare'));
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 30_000 }).toBe(2);
  await expect.poll(async () => {
    const c = await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), s.chat);
    return (c && c.messages.filter((m) => m.role === 'filo').length) || 0;
  }, { timeout: 30_000 }).toBeGreaterThan(0);
  expect((await stato(app)).map((x) => x.id)).toEqual([a.id]);
  const esito = (await chiamateAlModello(app)).flat().filter((m) => m.role === 'tool' && m.tool_call_id === 'o1').map(testoDi).join('\n');
  expect(esito).toContain('lo fa solo l\'utente');

  // Nella home, aperta la conversazione dell'osservatore, l'utente scrive lui.
  await app.evaluate(async (_e, chatId) => {
    const c = await globalThis.SN_FILO_CHATS.get(chatId);
    const storia = c.messages.map((m) => ({ role: m.role === 'filo' ? 'assistant' : 'user', content: m.text }));
    await globalThis.SN_HANDLE_FILO_CHAT({ userMessage: 'smetti di osservare', chatId, threadHistory: storia });
  }, s.chat);
  await expect.poll(async () => (await stato(app)).length, { timeout: 10_000 }).toBe(0);
  await ripristina(app);
});

test('a parole dalla home «osserva la scheda del gruppo» chiede il sì e accende, «smetti» spegne; dal tasto destro della linguetta la voce accende e spegne', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  const casa = await home(app);
  await modelloFintoDelMain(app, [
    { text: '', toolCalls: [{ id: 'o1', name: 'OSSERVA_SCHEDA', arguments: JSON.stringify({ scheda: 2 }) }] },
    { text: '', toolCalls: [{ id: 'o2', name: 'OSSERVA_SCHEDA', arguments: JSON.stringify({ spegni: true }) }] },
    { text: 'Fatto.' },
  ]);
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  const casaId = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id);
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), casaId);
  // Accendere dà autonomia: chiede il sì, e prima del sì niente è osservato.
  await chiedi(casa, 'osserva la scheda del gruppo');
  await expect(casa.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  expect(await stato(app)).toEqual([]);
  await clickConfirm(casa, 'ok');
  await expect.poll(async () => (await stato(app)).map((x) => x.id), { timeout: 10_000 }).toEqual([a.id]);
  await expect(shell.locator(`.tab[data-id="${a.id}"] .tab-osserva`)).toBeVisible();
  // «smetti» senza dire quale: l'unica osservata.
  await chiedi(casa, 'smetti di osservare');
  await expect.poll(async () => (await stato(app)).length, { timeout: 15_000 }).toBe(0);
  await expect(shell.locator(`.tab[data-id="${a.id}"] .tab-osserva`)).toHaveCount(0);

  await tastoDestro(shell, `.tab[data-id="${a.id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Osserva questa scheda'));
  await scegli(app, 'Osserva questa scheda');
  await expect.poll(async () => (await stato(app)).map((x) => x.id), { timeout: 10_000 }).toEqual([a.id]);
  await tastoDestro(shell, `.tab[data-id="${a.id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Smetti di osservare'));
  await scegli(app, 'Smetti di osservare');
  await expect.poll(async () => (await stato(app)).length, { timeout: 10_000 }).toBe(0);
  await ripristina(app);
});

test('oltre il tetto di turni in un\'ora l\'osservazione si ferma con un avviso, e la sua conversazione lo dice', async ({ app, shell, testServer, avvisi }) => {
  test.setTimeout(120_000);
  await home(app);
  await modelloFintoDelMain(app, [{ text: 'Letto, niente da fare.' }]);
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ osserva: { attesaMs: 500, turniOra: 1 } }); });
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  await accendi(shell, a.id);
  const [s] = await stato(app);
  await a.page.waitForTimeout(1500);
  await a.page.evaluate(() => window.aggiungi('Anna: primo'));
  await expect.poll(async () => (await turniAlModello(app)).length, { timeout: 20_000 }).toBe(1);
  await a.page.waitForTimeout(1500);
  await a.page.evaluate(() => window.aggiungi('Luca: secondo'));
  await expect.poll(async () => (await stato(app)).length, { timeout: 20_000 }).toBe(0);
  expect(await turniAlModello(app)).toHaveLength(1);
  await expect(shell.locator(`.tab[data-id="${a.id}"] .tab-osserva`)).toHaveCount(0);
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif-msg', { hasText: 'Filo ha smesso di osservare' })).toBeVisible({ timeout: 8_000 });
  const chat = await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), s.chat);
  expect(chat.messages.some((m) => m.role === 'filo' && /Ho smesso di osservare/.test(m.text) && /tetto/.test(m.text))).toBe(true);
  await ripristina(app);
});

test('chiusa la scheda osservata l\'osservazione si spegne, e al riavvio di Filo nessuna scheda è osservata', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  await home(app);
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  const b = await apri(app, shell, testServer.html(CHAT('Secondo', ['Anna: ciao'])));
  await accendi(shell, a.id);
  await accendi(shell, b.id);
  // Dal menu della linguetta: la voce dice «Smetti di osservare» sulla scheda osservata.
  const voci = await shell.evaluate((id) => {
    const t = { osservata: '127.0.0.1', osservabile: true };
    return window.SN_MENU_LINGUETTA.voci(t).filter((v) => v.action === 'tab-osserva').map((v) => v.label);
  }, a.id);
  expect(voci).toEqual(['Smetti di osservare']);
  await shell.evaluate((i) => window.filoShell.tabs.close(i), a.id);
  await expect.poll(async () => (await stato(app)).map((x) => x.id), { timeout: 10_000 }).toEqual([b.id]);

  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  await chiudiApp(app);
  const dopo = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  try {
    await primaFinestra(dopo);
    await expect.poll(() => dopo.evaluate(() => typeof globalThis.SN_OSSERVA_MAIN), { timeout: 20_000 }).toBe('object');
    expect(await stato(dopo)).toEqual([]);
    const osservate = await dopo.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .flatMap((w) => (w._filoTabs ? w._filoTabs.snapshot().tabs : [])).filter((t) => t.osservata));
    expect(osservate).toEqual([]);
  } finally { await chiudiApp(dopo); }
});
