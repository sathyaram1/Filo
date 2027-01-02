// #1378 — Scacchissimi, il gioco preinstallato: si apre dalla home e dal menu App, si gioca contro l'AI locale, la
// partita resta chiusa la scheda, e la sfida a un modello passa dal cancello di Filo o si spegne col motivo.
// Le foto vanno in tests/.shots/scacchissimi-*.png.

import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { conLeCarteSotto } from './helpers/tastiHome.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');
const URL_GIOCO = 'filo://scacchissimi/scacchissimi.html';

async function finestraCon(app, prefisso) {
  let w = null;
  await expect.poll(() => {
    w = app.windows().find((x) => { try { return x.url().startsWith(prefisso); } catch (_) { return false; } }) || null;
    return Boolean(w);
  }, { message: `nessuna finestra su ${prefisso}`, timeout: 10_000, intervals: [100] }).toBe(true);
  await w.waitForLoadState('domcontentloaded');
  return w;
}

async function apriDalMenuApp(shell, app, voce) {
  await shell.evaluate(() => document.getElementById('nav-apps')?.click());
  const popup = await finestraCon(app, 'data:text/html');
  const item = popup.locator('.item', { hasText: voce });
  await expect(item).toBeVisible();
  await expect(item.locator('.ico svg')).toHaveCount(1);
  await item.click();
}

const mosse = (gioco) => gioco.locator('#moves-list').innerText();

// Una partita contro l'avversario scelto: fazioni scelte, poi il primo pezzo del Bianco piazzato col clic.
async function iniziaPartita(gioco, modello) {
  await expect(gioco.locator('#main-menu')).toBeVisible();
  await gioco.click('#llm-challenge-btn');
  await expect(gioco.locator('#llm-menu')).toBeVisible();
  await gioco.click(`#llm-menu [data-model="${modello}"]`);
  await gioco.locator('.family-picker__options button').first().click();
  await gioco.locator('.family-picker__confirm').click();
  await expect(gioco.locator('#piece-gallery .piece-option').first()).toBeVisible();
}

async function piazzaUnPezzo(gioco) {
  const prima = await mosse(gioco);
  // Le copie di uno sciame hanno già il pezzo scelto: si sceglie solo se non c'è.
  if (!(await gioco.locator('#piece-gallery .piece-option.piece-selected').count())) {
    await gioco.locator('#piece-gallery .piece-option:not([disabled])').first().click();
  }
  for (const y of [9, 8, 7]) {
    for (let x = 0; x < 8; x++) {
      if (await gioco.locator(`#chessboard .square[data-x="${x}"][data-y="${y}"] .token`).count()) continue;
      await gioco.locator(`#chessboard .square[data-x="${x}"][data-y="${y}"]`).click();
      if ((await mosse(gioco)) !== prima) return;
    }
  }
  await gioco.screenshot({ path: join(SHOTS, 'scacchissimi-pezzo-rifiutato.png') });
  throw new Error('nessuna casella ha accettato il pezzo');
}

test('dalla home apro Scacchissimi, piazzo un pezzo contro l’AI locale, chiudo la scheda e dal menu App ritrovo la partita', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const casa = await conLeCarteSotto(app, await home(app));
  // La home intera, prima di cercare la carta: su main è il «prima» del confronto.
  await casa.waitForTimeout(1500);
  await casa.screenshot({ path: join(SHOTS, 'scacchissimi-home-di-filo.png') });
  const carta = casa.locator('#tieni .dash-carta[data-tipo="scacchissimi"]');
  await expect(carta).toBeVisible();
  await carta.screenshot({ path: join(SHOTS, 'scacchissimi-carta.png') });
  await expect(carta.locator('.dash-carta-tit')).toHaveText('Scacchissimi');
  await carta.locator('.dash-carta-az.principale', { hasText: 'Gioca' }).click();
  let gioco = await finestraCon(app, URL_GIOCO);
  const errori = [];
  gioco.on('pageerror', (e) => errori.push(String(e)));

  await iniziaPartita(gioco, 'AI');
  await piazzaUnPezzo(gioco);
  // L'AI locale risponde col suo pezzo: due righe nella cronologia.
  await expect.poll(async () => (await mosse(gioco)).split('\n').filter((r) => r.trim()).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  const partita = await mosse(gioco);
  await gioco.screenshot({ path: join(SHOTS, 'scacchissimi-partita.png') });

  // Chiusa come la chiude l'utente: la scheda di Filo, non solo la vista.
  await app.evaluate(({ BrowserWindow }, u) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      for (const t of tm ? tm.tabs.filter((x) => String(x.url).startsWith(u)) : []) tm.closeTab(t.id);
    }
  }, URL_GIOCO);
  await expect.poll(() => app.windows().some((w) => { try { return w.url().startsWith(URL_GIOCO); } catch (_) { return false; } })).toBe(false);
  await apriDalMenuApp(shell, app, 'Scacchissimi');
  gioco = await finestraCon(app, URL_GIOCO);
  // La stessa partita: le mosse di prima ci sono tutte (l'AI, se toccava a lei, intanto continua il suo turno).
  await expect.poll(async () => (await mosse(gioco)).startsWith(partita), { timeout: 15_000 }).toBe(true);
  await expect(gioco.locator('#main-menu')).toBeHidden();
  expect(errori).toEqual([]);
});

test('dentro il pacchetto: i caratteri a mano, i video del tutorial e le AI scritte dai modelli, senza rete', async ({ openTab }) => {
  test.setTimeout(60_000);
  const gioco = await openTab(URL_GIOCO);
  const errori = [];
  gioco.on('pageerror', (e) => errori.push(String(e)));
  await expect(gioco.locator('#main-menu')).toBeVisible();
  await expect.poll(() => gioco.evaluate(async () => {
    await document.fonts.ready;
    return document.fonts.check('20px Caveat') && document.fonts.check('20px "Patrick Hand"')
      && [...document.fonts].some((f) => f.family.includes('Caveat') && f.status === 'loaded');
  })).toBe(true);

  // Il tutorial: il video arriva dal pacchetto.
  await gioco.locator('#home-settings .home-settings__tutorial').click();
  await expect(gioco.locator('#tutorial-modal')).toBeVisible();
  const video = await gioco.evaluate(async () => {
    const v = document.getElementById('tutorial-video');
    v.preload = 'metadata';
    v.load();
    await new Promise((ok) => { v.onloadedmetadata = ok; v.onerror = ok; setTimeout(ok, 8000); });
    return { src: v.currentSrc, durata: v.duration, errore: v.error && v.error.code };
  });
  expect(video.src).toBe('filo://scacchissimi/tutorial/generale.mp4');
  expect(video.errore).toBeNull();
  expect(video.durata).toBeGreaterThan(60);
  await gioco.keyboard.press('Escape');

  // Un'AI scritta da un modello: il registro e il suo motore si caricano dal pacchetto.
  await gioco.click('#arena-challenge-btn');
  const avversari = gioco.locator('#arena-menu__grid .arena-menu__option');
  await expect(avversari.first()).toBeVisible();
  expect(await avversari.count()).toBeGreaterThanOrEqual(5);
  await avversari.last().click();
  await expect(gioco.locator('.family-picker__options button').first()).toBeVisible({ timeout: 15_000 });
  expect(errori).toEqual([]);
});

// #1378.1 — chi torna alla home con una partita a metà lo legge sulla carta, e «Riprendi» la apre dov'era.
test('con una partita lasciata a metà la carta della home dice contro chi e «Riprendi» la riapre', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await conLeCarteSotto(app, await home(app));
  const carta = casa.locator('#tieni .dash-carta[data-tipo="scacchissimi"]');
  await expect(carta).toBeVisible();
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Gioca');
  await carta.locator('.dash-carta-az.principale').click();
  const gioco = await finestraCon(app, URL_GIOCO);
  await iniziaPartita(gioco, 'AI');
  await piazzaUnPezzo(gioco);
  await expect.poll(async () => (await mosse(gioco)).split('\n').filter((r) => r.trim()).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  const partita = await mosse(gioco);

  // La home, già aperta, si aggiorna da sé.
  await expect(carta).toContainText('partita contro l\'AI del gioco', { timeout: 10_000 });
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Riprendi');
  await carta.screenshot({ path: join(SHOTS, 'scacchissimi-carta-partita.png') });
  // Anche ricaricata: il riassunto sta nel main, non nella pagina.
  await casa.reload();
  await expect(casa.locator('#tieni .dash-carta[data-tipo="scacchissimi"]')).toContainText('contro l\'AI del gioco');

  await app.evaluate(({ BrowserWindow }, u) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      for (const t of tm ? tm.tabs.filter((x) => String(x.url).startsWith(u)) : []) tm.closeTab(t.id);
    }
  }, URL_GIOCO);
  await casa.locator('#tieni .dash-carta[data-tipo="scacchissimi"] .dash-carta-az.principale', { hasText: 'Riprendi' }).click();
  const ripreso = await finestraCon(app, URL_GIOCO);
  await expect.poll(async () => (await mosse(ripreso)).startsWith(partita), { timeout: 15_000 }).toBe(true);
});

// #1378.1 — chi rivede il tutorial per ritrovare una regola sposta la barra: il video riparte da lì, non dall'inizio.
test('nel tutorial salto al minuto 1 e il video riparte da lì', async ({ openTab }) => {
  test.setTimeout(60_000);
  const gioco = await openTab(URL_GIOCO);
  await expect(gioco.locator('#main-menu')).toBeVisible();
  await gioco.locator('#home-settings .home-settings__tutorial').click();
  await expect(gioco.locator('#tutorial-modal')).toBeVisible();
  const esito = await gioco.evaluate(async () => {
    const v = document.getElementById('tutorial-video');
    v.preload = 'metadata';
    v.load();
    await new Promise((ok) => { v.onloadedmetadata = ok; setTimeout(ok, 15000); });
    const prima = Date.now();
    v.currentTime = 60;
    await new Promise((ok) => { v.onseeked = ok; setTimeout(ok, 8000); });
    await new Promise((ok) => { if (v.readyState >= 2) ok(); else { v.onloadeddata = ok; setTimeout(ok, 8000); } });
    return { durata: v.duration, posizione: v.currentTime, ms: Date.now() - prima, spostabile: v.seekable.length ? v.seekable.end(0) : 0 };
  });
  expect(esito.durata).toBeGreaterThan(60);
  expect(esito.spostabile).toBeGreaterThan(60);
  expect(esito.posizione).toBeGreaterThanOrEqual(59);
  // Il salto si misura: dal pacchetto, senza rete, è questione di un attimo.
  expect(esito.ms).toBeLessThan(3000);
});

// Il fornitore finto: registra le chiamate e piazza una Torre sulle righe del Nero, una casella nuova a ogni chiamata.
// `crediti: true` risponde come OpenRouter a credito finito.
// I modelli sono quelli del registro di prova, e quello di partenza della funzione «Scacchissimi» è deepseek-flash
// (`delGioco` lo cambia: '' è il campo che non ha toccato chi non apre i Modelli). Con `da` le impostazioni le manda
// quella pagina per la strada delle Preferenze, e il main le annuncia alle schede aperte.
async function fornitoreFinto(app, { crediti = false, delGioco = 'deepseek-flash', da = null } = {}) {
  const registro = await app.evaluate(() => globalThis.SN_TEST_MODELS.registry);
  const impostazioni = { useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: registro, delGioco };
  if (da) {
    const r = await da.evaluate((s) => {
      const C = globalThis.SN_CONST;
      const { delGioco: proprio, ...resto } = s;
      const settings = { ...resto, models: { [C.ACTIONS.FILO_CHAT]: 'deepseek', [C.ACTIONS.SCACCHISSIMI]: proprio } };
      return chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings });
    }, impostazioni);
    expect(r).toMatchObject({ ok: true });
  } else {
    await app.evaluate(async (_e, s) => {
      const C = globalThis.SN_CONST;
      const { delGioco: proprio, ...resto } = s;
      await globalThis.SN_STORAGE.updateSettings({ ...resto, models: { [C.ACTIONS.FILO_CHAT]: 'deepseek', [C.ACTIONS.SCACCHISSIMI]: proprio } });
    }, impostazioni);
  }
  await app.evaluate((_e, finiti) => {
    globalThis.__scacchi_chiamate = [];
    const caselle = ['a10', 'b10', 'c10', 'd10', 'e10', 'f10', 'g10', 'h10', 'a9', 'b9', 'c9', 'd9'];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      // Le altre funzioni di Filo (la home con una chiave) non contano: rispondono e basta.
      const delGioco = messages.some((m) => typeof m.content === 'string' && (/AVAILABLE:|MOVES:|<rules>/.test(m.content) || m.content === 'u'));
      if (!delGioco) return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'ok', finishReason: 'stop' };
      globalThis.__scacchi_chiamate.push({ modello: attempts[0] && attempts[0].model, messaggi: messages });
      if (finiti) throw Object.assign(new Error('OpenRouter 402: Insufficient credits'), { status: 402 });
      // La chat d'aiuto: una risposta, non una mossa.
      if (messages.some((m) => typeof m.content === 'string' && m.content.includes('<rules>'))) {
        return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'Il Ragno salta due caselle.', finishReason: 'stop' };
      }
      const n = globalThis.__scacchi_chiamate.length - 1;
      const domanda = String(messages.at(-1).content);
      const pezzo = ((domanda.match(/AVAILABLE: ([^(,\n]+)/) || [])[1] || 'Torre').trim();
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: `<move>${pezzo} ${caselle[n % caselle.length]}</move>`, finishReason: 'stop' };
    };
  }, crediti);
}
const chiamate = (app) => app.evaluate(() => globalThis.__scacchi_chiamate || []);

test('senza una chiave la sfida ai modelli è spenta col motivo e la via per Uso di Filo, senza rete pure; l’AI locale resta', async ({ openTab }) => {
  const gioco = await openTab(URL_GIOCO);
  await expect(gioco.locator('#main-menu')).toBeVisible();
  await gioco.click('#llm-challenge-btn');
  const spento = gioco.locator('#llm-menu__spento');
  await expect(spento).toContainText('serve la chiave di Filo o una tua');
  await expect(spento).not.toContainText(/crediti/i);
  await expect(spento.locator('a', { hasText: 'Apri Uso di Filo' })).toHaveAttribute('href', 'filo://credits/credits.html');
  // Nessun modello che non potrebbe partire: resta l'AI locale.
  await expect(gioco.locator('#llm-menu [data-model]')).toHaveCount(1);
  await expect(gioco.locator('#llm-menu [data-model="AI"]')).toBeEnabled();
  await expect(gioco.locator('#llm-menu .llm-menu__more')).toBeHidden();
  await gioco.waitForTimeout(2500); // il foglio finisce di scriversi
  await gioco.screenshot({ path: join(SHOTS, 'scacchissimi-senza-crediti.png') });

  await gioco.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    window.dispatchEvent(new Event('offline'));
  });
  await expect(spento).toContainText('Senza rete');
  await expect(spento.locator('a')).toHaveCount(0);
  await expect(gioco.locator('#llm-menu [data-model="AI"]')).toBeEnabled();
});

test('contro un modello di Filo la mossa del Nero passa dal cancello col modello scelto nel gioco', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await fornitoreFinto(app);
  const gioco = await openTab(URL_GIOCO);
  await gioco.click('#llm-challenge-btn');
  await expect(gioco.locator('#llm-menu__spento')).toBeHidden();
  // I modelli del registro di Filo, quello di partenza per primo dopo l'AI locale.
  const primo = gioco.locator('#llm-menu__featured [data-model]').nth(1);
  await expect(primo).toHaveAttribute('data-model', 'deepseek-flash');
  await expect(primo).toContainText('quello scelto in Filo per Scacchissimi');
  await expect(primo).toBeEnabled();
  expect(await gioco.locator('#llm-menu [data-model]').count()).toBeGreaterThan(3);
  // Con la propria chiave il costo è in dollari, dal listino; il tempo è un trattino finché non l'hai sfidato.
  const stima = primo.locator('.llm-menu__stima');
  // Senza rete verso OpenRouter il listino manca e il costo resta un trattino, detto all'hover.
  await expect(stima).toContainText(/(\$|–) e – s a mossa/);
  await expect(stima).toHaveAttribute('title', /OpenRouter/);
  await gioco.waitForTimeout(2500); // il foglio finisce di scriversi
  await gioco.screenshot({ path: join(SHOTS, 'scacchissimi-modelli.png') });
  await gioco.click('#llm-back-btn');

  await iniziaPartita(gioco, 'gemma');
  await piazzaUnPezzo(gioco);
  // Il Nero piazza dove ha detto il modello: la prima casella del fornitore finto.
  await expect.poll(async () => / a10\b/.test(await mosse(gioco)), { timeout: 20_000 }).toBe(true);
  const c = await chiamate(app);
  expect(c.length).toBeGreaterThan(0);
  expect(c[0].modello).toBe('google/gemma-4-31b-it');
  expect(c[0].messaggi[0].role).toBe('system');
  expect(c[0].messaggi.at(-1).content).toContain('AVAILABLE:');
  await expect(gioco.locator('#support-chat-body')).not.toContainText('non ha dato una mossa valida');
  // Il tempo della mossa resta per la stima accanto al modello.
  const tempi = await gioco.evaluate(() => JSON.parse(localStorage.getItem('scacchissimi.tempiPerModello') || '{}'));
  expect(tempi.gemma?.n).toBeGreaterThan(0);
});

test('a crediti finiti la partita contro un modello continua con l’AI del gioco, detto una volta in chat', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await fornitoreFinto(app, { crediti: true });
  const gioco = await openTab(URL_GIOCO);
  await iniziaPartita(gioco, 'deepseek-flash');
  await piazzaUnPezzo(gioco);
  // Il Nero piazza lo stesso, con l'AI del gioco, e la chat dice perché.
  await expect.poll(async () => (await mosse(gioco)).split('\n').filter((r) => r.trim()).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  const chat = gioco.locator('#support-chat-body');
  await expect(chat).toContainText('Intanto il Nero lo muove l\'AI del gioco');
  await expect(chat).not.toContainText('non ha dato una mossa valida');
  const prima = (await chiamate(app)).length;
  await piazzaUnPezzo(gioco);
  await expect.poll(async () => (await mosse(gioco)).split('\n').filter((r) => r.trim()).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(4);
  // Spenta, la sfida non richiama il fornitore a ogni mossa.
  expect((await chiamate(app)).length).toBe(prima);
  await gioco.screenshot({ path: join(SHOTS, 'scacchissimi-crediti-finiti.png') });

  // Comprati i crediti (qui: la chiave messa nelle Preferenze, in un'altra scheda), la sfida torna senza ricaricare il gioco.
  await fornitoreFinto(app, { da: await openTab('filo://options/options.html') });
  await expect.poll(() => gioco.evaluate(() => window.filoScacchissimi.motivoSpento('deepseek-flash'))).toBe('');
});

// #1378.1 — tornate la rete o la chiave, il gioco rilegge i modelli e la sfida si riaccende senza ricaricarlo.
test('la sfida ai modelli si riaccende da sola: chiave messa altrove, rete tornata', async ({ app, openTab }) => {
  const gioco = await openTab(URL_GIOCO);
  await expect(gioco.locator('#main-menu')).toBeVisible();
  await gioco.click('#llm-challenge-btn');
  const spento = gioco.locator('#llm-menu__spento');
  await expect(spento).toContainText('serve la chiave di Filo o una tua');
  await expect(gioco.locator('#llm-menu [data-model]')).toHaveCount(1);

  await fornitoreFinto(app, { da: await openTab('filo://options/options.html') });
  await expect(spento).toBeHidden();
  const primo = gioco.locator('#llm-menu__featured [data-model="deepseek-flash"]');
  await expect(primo).toBeEnabled();

  await gioco.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    window.dispatchEvent(new Event('offline'));
  });
  await expect(spento).toContainText('Senza rete');
  await expect(primo).toBeDisabled();
  await gioco.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    window.dispatchEvent(new Event('online'));
  });
  await expect(spento).toBeHidden();
  await expect(primo).toBeEnabled();
});

// #1378.1 — chi non ha mai aperto i Modelli ha vuoto il campo di Scacchissimi: la chat d'aiuto risponde col modello
// della chat. Lo stesso se il modello impostato non può partire: la regola è quella del menu della sfida.
async function aiutoColModelloDellaChat(app, openTab, delGioco) {
    await fornitoreFinto(app, { delGioco });
    const gioco = await openTab(URL_GIOCO);
    await gioco.click('#llm-challenge-btn');
    // Il menu propone per primo quello della chat, e la sfida resta accesa.
    await expect(gioco.locator('#llm-menu__featured [data-model]').nth(1)).toHaveAttribute('data-model', 'deepseek');
    await expect(gioco.locator('#llm-menu__featured [data-model]').nth(1)).toContainText('quello della chat di Filo');
    await expect(gioco.locator('#llm-menu__spento')).toBeHidden();
    await gioco.click('#llm-back-btn');
    await gioco.click('#local-game-btn');
    // Le fazioni le scelgono tutti e due i giocatori.
    for (let i = 0; i < 2 && await gioco.locator('.family-picker__confirm').isVisible({ timeout: 3000 }).catch(() => false); i++) {
      await gioco.locator('.family-picker__options button').first().click();
      await gioco.locator('.family-picker__confirm').click();
    }
    await gioco.fill('#support-chat-input', 'come si muove il ragno?');
    await gioco.press('#support-chat-input', 'Enter');
    await expect(gioco.locator('#support-chat-body')).toContainText('Il Ragno salta due caselle.', { timeout: 15_000 });
    expect((await chiamate(app)).map((x) => x.modello)).toEqual(['deepseek/deepseek-v4-pro']);
    // L'aiuto riuscito non spegne la sfida ai modelli.
    expect(await gioco.evaluate(() => window.filoScacchissimi.motivoSpento())).toBe('');
}
test('in una partita fra due persone la chat d’aiuto risponde col modello della chat, col campo vuoto', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await aiutoColModelloDellaChat(app, openTab, '');
});
test('in una partita fra due persone la chat d’aiuto risponde col modello della chat, con un modello impostato che non può partire', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await aiutoColModelloDellaChat(app, openTab, 'tolto-da-filo');
});

test('il cancello del gioco: solo dalla sua pagina, e il modello scelto passa dalle regole di Filo', async ({ app, openTab }) => {
  await fornitoreFinto(app);
  const gioco = await openTab(URL_GIOCO);
  await expect(gioco.locator('#main-menu')).toBeVisible();
  const chiedi = (page, m) => page.evaluate((x) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.SCACCHISSIMI_CHIEDI, ...x }), m);
  expect(await chiedi(gioco, { tipo: 'mossa', sistema: 's', utente: 'u' })).toMatchObject({ ok: false, codice: 'RIFIUTATA' });
  // Un nome che non è né del registro né del catalogo si ferma prima del fornitore.
  expect(await chiedi(gioco, { tipo: 'mossa', modello: 'nessuno-così', sistema: 's', utente: 'u' }))
    .toMatchObject({ ok: false, codice: 'MODELLO_SCONOSCIUTO', spento: false });
  const buona = await chiedi(gioco, { tipo: 'mossa', modello: 'gemma', sistema: 's', utente: 'u' });
  expect(buona).toMatchObject({ ok: true });
  // L'aiuto senza modello usa quello della funzione «Scacchissimi».
  expect(await chiedi(gioco, { tipo: 'aiuto', sistema: 's', utente: 'u' })).toMatchObject({ ok: true });

  const altra = await openTab('filo://decks/decks.html');
  await altra.waitForLoadState('domcontentloaded');
  const daAltrove = await altra.evaluate(() => chrome.runtime.sendMessage({
    type: window.SN_MSG.MSG.SCACCHISSIMI_CHIEDI, tipo: 'mossa', modello: 'gemma', sistema: 's', utente: 'u',
  }));
  expect(daAltrove).toMatchObject({ ok: false, codice: 'forbidden' });
  const c = await chiamate(app);
  expect(c.map((x) => x.modello)).toEqual(['google/gemma-4-31b-it', 'deepseek/deepseek-v4-flash']);
});
