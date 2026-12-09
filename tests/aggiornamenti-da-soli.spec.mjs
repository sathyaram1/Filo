// #786 — «Installa gli aggiornamenti da solo» spenta: niente parte da sola, la carta in home ha «Installa», che scarica
// e installa quando il sistema lo prevede. Si sceglie anche in Preferenze o in chat, con conferma. L'aggiornatore è
// finto, nel main; foto in tests/.shots/. Regola della piattaforma: patterns/un-test-chiede-al-sistema-non-presume-quello-su-cui-e-nato.md.

import { test, expect } from './fixtures/electron.mjs';
import { clickConfirm, confirmState, fillConfirmWords, scrollConfirmToEnd } from './helpers/confirm.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';

const SHOTS = 'tests/.shots';
// La piattaforma la sceglie la prova, mai quella che la esegue: così il caso Windows (installa all'apertura dopo,
// #1039) gira anche dove gira la suite, e non diventa rosso solo sulla macchina dell'owner (#1171).
const SISTEMI = [
  { nome: 'Linux', piattaforma: 'linux', allaChiusura: true },
  { nome: 'Windows', piattaforma: 'win32', allaChiusura: false },
];
const suSistema = (app, s) => app.evaluate((_e, p) => { globalThis.__filoUpdater.perProva({ piattaforma: p }); }, s.piattaforma);

async function trovaPagina(app, prova, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const p = app.windows().find((w) => { try { return prova(w.url()); } catch (_) { return false; } });
    if (p) { await p.waitForLoadState('domcontentloaded'); return p; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('pagina non trovata');
}
const homeDi = (app) => trovaPagina(app, (u) => u.startsWith('filo://newtab') && !u.includes('incognito'));
const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());
const finto = (app) => app.evaluate(() => {
  const u = globalThis.__aggFinto;
  return { scaricamenti: u.scaricamenti, autoDownload: u.autoDownload, autoInstallOnAppQuit: u.autoInstallOnAppQuit };
});

// L'aggiornatore finto: trova la `versione` sul feed, nella release `etichetta`; lo scaricamento si ferma al 37%
// finché la prova non lo finisce.
async function aggiornatoreFinto(app, { automatici, versione = '9.9.9', etichetta = `v${versione}` }) {
  await app.evaluate(async (_e, { automatici: auto, versione: v, etichetta: t }) => {
    const ascolta = {};
    const u = {
      autoDownload: true,
      autoInstallOnAppQuit: true,
      scaricamenti: 0,
      on(e, f) { (ascolta[e] ||= []).push(f); return u; },
      emit(e, ...a) { for (const f of ascolta[e] || []) f(...a); },
      async checkForUpdates() {
        u.emit('update-available', { version: v, tag: t });
        return { downloadPromise: u.autoDownload ? u.downloadUpdate() : null };
      },
      checkForUpdatesAndNotify() { return u.checkForUpdates(); },
      downloadUpdate() {
        u.scaricamenti += 1;
        setTimeout(() => u.emit('download-progress', { percent: 37.4 }), 50);
        return new Promise((ok) => { u.finisci = () => { u.emit('update-downloaded', { version: v }); ok([]); }; });
      },
    };
    globalThis.__aggFinto = u;
    // Come all'avvio vero, l'aggiornatore parte dalla preferenza salvata: un cambio di tema non la ribalta.
    await globalThis.SN_STORAGE.updateSettings({ aggiornamenti: { automatici: auto } });
    await globalThis.__filoUpdater.avviaAggiornatore(u, {
      automatici: auto, annuncia: () => globalThis.__filoHandlers.broadcastLiveUpdate(),
    });
  }, { automatici, versione, etichetta });
}

async function tema(page, t) {
  await page.evaluate((x) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: x } }), t);
  await expect(page.locator('html')).toHaveAttribute('data-sn-theme', t);
}

for (const s of SISTEMI) test(`spenta: la versione nuova non parte da sola; «Installa» sulla carta la scarica, mostra a che punto è e la installa quando il sistema lo prevede (${s.nome})`, async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await homeDi(app);
  await suSistema(app, s);
  await aggiornatoreFinto(app, { automatici: false });
  const quando = s.allaChiusura ? 'quando chiudi Filo' : 'la prossima volta che apri Filo';

  const carta = home.locator('#accade .dash-carta[data-tipo="avviso"]', { hasText: 'versione 9.9.9' });
  await expect(carta).toBeVisible({ timeout: 8_000 });
  await expect(carta.locator('.dash-carta-tit')).toHaveText('Aggiornamento');
  await expect(carta.locator('.dash-carta-stato')).toContainText('C\'è la versione 9.9.9 di Filo.');
  await expect(carta).toContainText(`si installa ${quando}`);
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Installa');
  await expect(carta.locator('.dash-carta-az.secondaria')).toHaveText('Chiudi');
  expect(await finto(app)).toEqual({ scaricamenti: 0, autoDownload: false, autoInstallOnAppQuit: false });

  // Il tasto destro offre le stesse azioni dei pulsanti, e la strada per la preferenza.
  await carta.click({ button: 'right', position: { x: 30, y: 12 } });
  // A icone (#2555): ogni azione è un'icona col suo nome.
  const menu = menuDi(home);
  await expect(menu.principale).toBeVisible();
  await expect(menu.voce('Installa')).toHaveCount(1);
  await expect(menu.voce('Preferenze sugli aggiornamenti')).toHaveCount(1);
  mkdirSync(SHOTS, { recursive: true });
  const foto = (nome) => `${SHOTS}/aggiornamenti-carta-${nome}-${s.piattaforma}.png`;
  await home.screenshot({ path: foto('menu') });
  await home.keyboard.press('Escape');

  for (const t of ['light', 'dark']) {
    await tema(home, t);
    await home.mouse.move(640, 300);
    await home.waitForTimeout(250);
    await home.screenshot({ path: foto(t) });
  }
  await tema(home, 'light');

  await carta.locator('.dash-carta-az.principale').click();
  await expect(carta.locator('.dash-carta-stato')).toHaveText('Scarico la versione 9.9.9: 37%', { timeout: 5_000 });
  await expect(carta.locator('.dash-carta-avanza')).toBeVisible();
  // Finché l'installazione non parte la richiesta si ritira (#786.1).
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Annulla');
  expect(await finto(app)).toEqual({ scaricamenti: 1, autoDownload: false, autoInstallOnAppQuit: s.allaChiusura });
  await home.screenshot({ path: foto('scarica') });

  await app.evaluate(() => globalThis.__aggFinto.finisci());
  await expect(carta.locator('.dash-carta-stato')).toHaveText(`La versione 9.9.9 è pronta. Si installa ${quando}.`, { timeout: 5_000 });
  await home.screenshot({ path: foto('pronta') });
  // Chiusa, la carta di questa versione non torna a un nuovo controllo.
  await carta.hover();
  await carta.locator('.dash-carta-togli').click();
  await expect(carta).toHaveCount(0);
  await aggiornatoreFinto(app, { automatici: false });
  await home.waitForTimeout(500);
  await expect(home.locator('#accade .dash-carta[data-tipo="avviso"]', { hasText: 'versione 9.9.9' })).toHaveCount(0);
});

for (const s of SISTEMI) test(`accesa: tutto come prima, la versione nuova si scarica da sola e in home non compare niente (${s.nome})`, async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await homeDi(app);
  await suSistema(app, s);
  await aggiornatoreFinto(app, { automatici: true });
  expect(await finto(app)).toEqual({ scaricamenti: 1, autoDownload: false, autoInstallOnAppQuit: s.allaChiusura });
  await home.waitForTimeout(500);
  await expect(home.locator('#accade .dash-carta[data-tipo="avviso"]')).toHaveCount(0);
});

for (const s of SISTEMI) test(`Preferenze, Impostazioni avanzate: l'opzione è accesa di serie, spenta vale subito e si riaccende (${s.nome})`, async ({ app, shell, openTab }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await suSistema(app, s);
  await aggiornatoreFinto(app, { automatici: true });
  const pref = await openTab('filo://preferences/preferences.html');
  const casella = pref.locator('#sec-advanced #sec-aggiornamenti #aggiornamentiAutomatici');
  await expect(casella).toBeChecked({ timeout: 8_000 });
  await expect(pref.locator('#sec-aggiornamenti')).toContainText('Installa gli aggiornamenti da solo');

  await casella.uncheck();
  await expect.poll(async () => (await impostazioni(app)).aggiornamenti?.automatici).toBe(false);
  // Già scaricata all'avvio, spenta adesso: alla chiusura non si installa.
  expect((await finto(app)).autoInstallOnAppQuit).toBe(false);
  await pref.locator('#sec-aggiornamenti').scrollIntoViewIfNeeded();
  mkdirSync(SHOTS, { recursive: true });
  for (const t of ['light', 'dark']) {
    await tema(pref, t);
    await pref.locator('#sec-aggiornamenti').screenshot({ path: `${SHOTS}/aggiornamenti-preferenze-${t}-${s.piattaforma}.png` });
  }
  await tema(pref, 'light');

  await casella.check();
  await expect.poll(async () => (await impostazioni(app)).aggiornamenti?.automatici).toBe(true);
  expect((await finto(app)).autoInstallOnAppQuit).toBe(s.allaChiusura);
});

test('la voce del tasto destro della carta porta alla preferenza, anche in fondo alla pagina', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await homeDi(app);
  await aggiornatoreFinto(app, { automatici: false });
  const carta = home.locator('#accade .dash-carta[data-tipo="avviso"]', { hasText: 'versione 9.9.9' });
  await expect(carta).toBeVisible({ timeout: 8_000 });
  await carta.click({ button: 'right', position: { x: 30, y: 12 } });
  await menuDi(home).scegli('Preferenze sugli aggiornamenti');
  const pref = await trovaPagina(app, (u) => u.startsWith('filo://preferences/'));
  const casella = pref.locator('#aggiornamentiAutomatici');
  await expect(casella).not.toBeChecked({ timeout: 8_000 });
  await expect(casella).toBeInViewport({ timeout: 5_000 });
});

// Il modello finto della chat: un giro per elemento, come in impostazioni-dalla-chat.spec.mjs.
async function modelloFinto(app, giri) {
  await app.evaluate(async (_e, g) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    let n = 0;
    globalThis.__chiamateFinte = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      globalThis.__chiamateFinte.push(JSON.parse(JSON.stringify(messages)));
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {},
        text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop',
      };
    };
  }, giri);
}

test('«non aggiornarti da solo» in chat: la conferma spiega il rischio, e solo dopo l\'OK l\'opzione si spegne', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await aggiornatoreFinto(app, { automatici: true });
  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#aggiornamentiAutomatici')).toBeChecked({ timeout: 8_000 });

  // Ferma sulla conferma, col testo il modello riparte (#1130): la frase è il giro 2. Con un giro solo il finto lo
  // ripeterebbe fino al tetto dei giri, e la bolla arrivava solo lì (#2796).
  await modelloFinto(app, [
    { text: 'Ti chiedo conferma.', toolCalls: [{ id: 'a1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'aggiornamenti_automatici', valore: false }) }] },
    { text: 'Ti chiedo conferma.' },
  ]);
  await chat.bringToFront();
  await chat.locator('#input').fill('non aggiornarti da solo');
  await chat.locator('#sendBtn').click();
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Ti chiedo conferma.' })).toBeVisible({ timeout: 10_000 });
  expect(await app.evaluate(() => globalThis.__chiamateFinte.length), 'il turno finisce sulla risposta').toBe(2);
  await expect.poll(async () => (await confirmState(chat))?.title || '', { timeout: 5_000 }).toBe('Spegnere gli aggiornamenti automatici?');
  expect((await confirmState(chat)).text).toMatch(/problemi di sicurezza già corretti/);
  expect((await confirmState(chat)).etichetta).toBe('Scrivi spegni aggiornamenti per procedere');
  expect((await impostazioni(app)).aggiornamenti.automatici, 'cambiata prima dell\'OK').toBe(true);
  mkdirSync(SHOTS, { recursive: true });
  await chat.screenshot({ path: `${SHOTS}/aggiornamenti-chat-conferma.png` });

  // Spegnerli abbassa una difesa (#530): vuole le parole del riquadro a ogni livello.
  await fillConfirmWords(chat);
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'danger');
  await expect.poll(async () => (await impostazioni(app)).aggiornamenti.automatici, { timeout: 5_000 }).toBe(false);
  expect((await finto(app)).autoInstallOnAppQuit).toBe(false);
  // La versione trovata all'avvio, che non si installerà più da sola, diventa la carta con «Installa».
  const carta = chat.locator('#accade .dash-carta[data-tipo="avviso"]', { hasText: 'versione 9.9.9' });
  await expect(carta).toBeVisible({ timeout: 5_000 });
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Installa');
  // Le Preferenze già aperte seguono il cambio.
  await expect(pref.locator('#aggiornamentiAutomatici')).not.toBeChecked({ timeout: 5_000 });
});

for (const s of SISTEMI) test(`«aggiornati» in chat, anche con la carta chiusa: la versione nuova si scarica e si installerà quando il sistema lo prevede (${s.nome})`, async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await suSistema(app, s);
  await aggiornatoreFinto(app, { automatici: false });
  const carta = chat.locator('#accade .dash-carta[data-tipo="avviso"]', { hasText: 'versione 9.9.9' });
  await expect(carta).toBeVisible({ timeout: 8_000 });
  await carta.locator('.dash-carta-az.secondaria').click();
  await expect(carta).toHaveCount(0);

  await modelloFinto(app, [
    { toolCalls: [{ id: 'i1', name: 'INSTALLA_AGGIORNAMENTO', arguments: '{}' }] },
    { text: 'La scarico: si installa quando chiudi Filo.' },
  ]);
  await chat.bringToFront();
  await chat.locator('#input').fill('installa la versione nuova');
  await chat.locator('#sendBtn').click();
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'si installa quando chiudi Filo' })).toBeVisible({ timeout: 10_000 });
  expect(await finto(app)).toEqual({ scaricamenti: 1, autoDownload: false, autoInstallOnAppQuit: s.allaChiusura });
  // La riga del diario, nella parte compressa «Come ha lavorato», dice la versione.
  await expect(chat.getByText('Scarico la versione 9.9.9', { exact: false }).first()).toBeAttached({ timeout: 5_000 });
  expect((await impostazioni(app)).aggiornamenti.automatici, 'installare una versione non riaccende l\'opzione').toBe(false);
});

// #1119 — La «latest» spostata su una release vecchia, col numero gonfiato nel suo latest.yml: per Filo non c'è.
test('una release col numero diverso dalla sua etichetta non si scarica, non fa carte, e «aggiornati» lo dice', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  const s = SISTEMI[0];
  await suSistema(app, s);
  await aggiornatoreFinto(app, { automatici: true, etichetta: 'v0.2.100' });
  expect(await finto(app)).toEqual({ scaricamenti: 0, autoDownload: false, autoInstallOnAppQuit: s.allaChiusura });

  await aggiornatoreFinto(app, { automatici: false, etichetta: 'v0.2.100' });
  await chat.waitForTimeout(500);
  await expect(chat.locator('#accade .dash-carta[data-tipo="avviso"]', { hasText: 'versione 9.9.9' })).toHaveCount(0);

  await modelloFinto(app, [
    { toolCalls: [{ id: 'r1', name: 'INSTALLA_AGGIORNAMENTO', arguments: '{}' }] },
    { text: 'Quella versione non la installo.' },
  ]);
  await chat.bringToFront();
  await chat.locator('#input').fill('aggiornati');
  await chat.locator('#sendBtn').click();
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Quella versione non la installo.' })).toBeVisible({ timeout: 10_000 });
  const esito = JSON.stringify((await app.evaluate(() => globalThis.__chiamateFinte)).at(-1));
  expect(esito).toContain('non supera il controllo di sicurezza e non la scarico');
  expect((await finto(app)).scaricamenti).toBe(0);
});
