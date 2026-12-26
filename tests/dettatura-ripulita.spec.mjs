// #1369 — la dettatura ripulita: la frase trascritta passa dal modello della dettatura ripulita, che sa dove andrà, prima
// di entrare nel campo. Microfono finto (un tono), trascrizione e modello finti nel main; il resto è il codice di Filo.
// Asserisce quello che vede chi detta: nel campo entra la frase ripulita, non quella trascritta.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { nelMondoDiFilo } from './helpers/riquadri.mjs';
import { livelloPrivacy } from './helpers/privacy.mjs';

const SHOTS = 'tests/.shots';
const TRASCRITTA = 'Ehm, ciao satya ram, ci vediamo alle tre, anzi alle quattro.';

async function newtabPage(app) {
  let win = null;
  await expect.poll(() => {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    return Boolean(win);
  }, { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  return win;
}

async function preparaFinti(app) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models },
    });
    await globalThis.chrome.storage.local.set({ sn_personal_dict: ['Sathyaram'] });
    globalThis.__trascritta = '';
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => {
      globalThis.__trascrittaAlle = performance.now();
      return { text: globalThis.__trascritta, usage: { seconds: 1, costUsd: 0.00001 }, generationId: null };
    };
    globalThis.__ripulite = [];
    globalThis.__risposta = '';
    globalThis.__lento = false;
    // Le altre funzioni che girano intanto (la chat della home) ricevono una risposta vuota e non si contano.
    const sistema = globalThis.SN_CONST.PROMPTS.dettaturaPulitaSistema();
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, signal }) => {
      const nostra = messages[0] && messages[0].content === sistema;
      if (nostra) globalThis.__ripulite.push({ modello: attempts[0].model, messaggi: JSON.parse(JSON.stringify(messages)), trascrittaAlle: globalThis.__trascrittaAlle, t: performance.now() });
      // Un fornitore lento che non ascolta nemmeno l'interruzione: non risponde mai.
      if (nostra && globalThis.__lento) {
        signal.addEventListener('abort', () => { globalThis.__ripulite[0].scadutaAlle = performance.now(); }, { once: true });
        return new Promise(() => {});
      }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: nostra ? globalThis.__risposta : '', finishReason: 'stop' };
    };
  });
}

const imposta = (app, trascritta, risposta) => app.evaluate((_e, [t, r]) => { globalThis.__trascritta = t; globalThis.__risposta = r; }, [trascritta, risposta]);
const ripulite = (app) => app.evaluate(() => globalThis.__ripulite);

async function pagina(app) {
  const page = await newtabPage(app);
  await page.waitForFunction(() => typeof window.SN_TTS?.startDictation === 'function', null, { timeout: 8_000 });
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ac = new AudioContext();
      const osc = ac.createOscillator();
      osc.frequency.value = 220;
      const gain = ac.createGain();
      gain.gain.value = 0;
      const dest = ac.createMediaStreamDestination();
      osc.connect(gain); gain.connect(dest); osc.start();
      try { await ac.resume(); } catch (_) {}
      window.__fakeMic = { ac, osc, gain };
      return dest.stream;
    };
    document.body.insertAdjacentHTML('beforeend',
      '<textarea id="campoTesto" aria-label="Messaggio" style="position:fixed;top:60px;left:20px;width:420px;height:60px;z-index:9"></textarea>'
      + '<input id="campoRicerca" type="search" placeholder="Cerca" style="position:fixed;top:140px;left:20px;width:420px;z-index:9">'
      + '<form role="search" style="position:fixed;top:190px;left:20px;z-index:9"><input id="campoZona" placeholder="Parole" style="width:420px"></form>'
      + '<textarea id="campoCommento" aria-label="Cerca di essere gentile" style="position:fixed;top:240px;left:20px;width:420px;height:60px;z-index:9"></textarea>');
  });
  return page;
}

// Una frase detta nel campo: tasto destro sul campo (lo cattura), Detta, voce e pausa, stop.
async function detta(page, selettore, { attesa = 10_000 } = {}) {
  const giaScritto = await page.locator(selettore).inputValue();
  await page.locator(selettore).click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => { if (window.__fakeMic) window.__fakeMic.gain.gain.value = 0.4; });
  await page.evaluate(() => window.SN_TTS.startDictation());
  await page.evaluate(() => { if (window.__fakeMic) window.__fakeMic.gain.gain.value = 0.4; });
  await expect(page.locator('.sn-dictate-pill')).toBeVisible({ timeout: 5_000 });
  await page.waitForTimeout(1800);
  await page.evaluate(() => { window.__fakeMic.gain.gain.value = 0; });
  await expect.poll(() => page.locator(selettore).inputValue(), { timeout: attesa }).not.toBe(giaScritto);
  await page.evaluate(() => window.SN_TTS.stopDictation());
  await expect(page.locator('.sn-dictate-pill')).toHaveCount(0, { timeout: 10_000 });
  return page.locator(selettore).inputValue();
}

test('nel campo entra la frase ripulita: nome giusto, senza esitazione, solo la correzione', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await preparaFinti(app);
  await imposta(app, TRASCRITTA, 'Ciao Sathyaram, ci vediamo alle quattro.');
  const page = await pagina(app);

  const t0 = Date.now();
  expect(await detta(page, '#campoTesto')).toBe('Ciao Sathyaram, ci vediamo alle quattro. ');
  console.log(`[misura] frase dettata e ripulita nel campo in ${Date.now() - t0} ms (modello finto, pausa compresa)`);
  await page.screenshot({ path: `${SHOTS}/1369-campo-ripulito.png` });

  const [chiamata] = await ripulite(app);
  expect(chiamata.modello, 'il modello è quello della dettatura ripulita').toBe('deepseek/deepseek-v4-flash');
  const utente = chiamata.messaggi[1].content;
  expect(utente).toContain('Sathyaram');
  expect(utente).toContain('<dettato>\nCiao satya ram, ci vediamo alle tre, anzi alle quattro.\n</dettato>');
  expect(utente).toContain('Etichetta del campo: Messaggio');

  // Nel campo di ricerca il testo resta corto, senza punto finale.
  await imposta(app, 'Ehm, ricette di pasta al forno.', 'Ricette di pasta al forno.');
  expect(await detta(page, '#campoRicerca')).toBe('Ricette di pasta al forno ');
  expect((await ripulite(app))[1].messaggi[1].content).toContain('CAMPO: campo di ricerca');
});

test('il modello che aggiunge cose non dette non scrive nel campo: entra la frase detta, senza esitazioni', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await preparaFinti(app);
  await imposta(app, 'Ehm, grazie, ci sentiamo domani.', 'Grazie, ci sentiamo domani. Sathyaram, via Garibaldi 12, Bergamo');
  const page = await pagina(app);
  expect(await detta(page, '#campoTesto')).toBe('Grazie, ci sentiamo domani. ');
  expect(await ripulite(app)).toHaveLength(1);
});

test('il microfono della chat di Filo ripulisce allo stesso modo, sapendo che è una chat', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await preparaFinti(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ dictation: { autoSend: false } }));
  await imposta(app, TRASCRITTA, 'Ciao Sathyaram, ci vediamo alle quattro.');
  const page = await pagina(app);
  const mic = page.locator('.dash-input-wrap .sn-voce-btn');
  await mic.click();
  await expect(mic).toHaveAttribute('data-stato', 'ascolta', { timeout: 5_000 });
  await page.evaluate(() => { window.__fakeMic.gain.gain.value = 0.4; });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__fakeMic.gain.gain.value = 0; });
  await expect(page.locator('#input')).toHaveValue('Ciao Sathyaram, ci vediamo alle quattro.', { timeout: 15_000 });
  const [chiamata] = await ripulite(app);
  expect(chiamata.messaggi[1].content).toContain('CAMPO: richiesta scritta alla chat di Filo');
});

test('se il modello della ripulitura non può partire la frase entra lo stesso, e un avviso dice perché', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await preparaFinti(app);
  // Solo pesi aperti, e per la ripulitura un modello chiuso senza un equivalente aperto: la trascrizione passa, lei no.
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({
      openWeightsOnly: true,
      modelRegistry: { ...s.modelRegistry, chiuso: { label: 'Un modello chiuso', provider: 'openrouter', model: 'openai/gpt-5-mini' } },
      models: { ...s.models, [C.ACTIONS.DICTATION_CLEANUP]: 'chiuso' },
    });
  });
  await imposta(app, TRASCRITTA, 'Ciao Sathyaram, ci vediamo alle quattro.');
  const page = await pagina(app);
  expect(await detta(page, '#campoTesto')).toBe('Ciao satya ram, ci vediamo alle tre, anzi alle quattro. ');
  const avviso = page.locator('.sn-toast', { hasText: /senza ripulirlo/ });
  await expect(avviso).toHaveCount(1, { timeout: 5_000 });
  await expect(avviso).toContainText(/pesi aperti/i);
  expect(await ripulite(app)).toHaveLength(0);
});

test('spenta in Preferenze (con la stima accanto) o chiedendolo a Filo, la frase entra com\'è trascritta', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await preparaFinti(app);
  const pref = await openTab('filo://preferences/preferences.html#sec-microfono');
  const casella = pref.locator('#dictationRipulisci');
  await expect(casella).toBeChecked();
  await expect(pref.locator('#sec-microfono')).toContainText('al mese');
  await pref.locator('#sec-microfono').screenshot({ path: `${SHOTS}/1369-preferenze.png` });
  await casella.uncheck();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).dictation?.ripulisci)).toBe(false);

  await imposta(app, TRASCRITTA, 'Ciao Sathyaram, ci vediamo alle quattro.');
  await shell.locator('.tab').first().click();
  const page = await pagina(app);
  expect(await detta(page, '#campoTesto')).toBe(`${TRASCRITTA} `);
  expect(await ripulite(app), 'spenta, il modello non si chiama').toHaveLength(0);

  // La stessa scelta dalla chat la scrive nello stesso posto.
  const P = await app.evaluate(() => globalThis.SN_PREF.buildPreferencePartial('ripulisci_dettatura', 'sì').partial);
  expect(P).toEqual({ dictation: { ripulisci: true } });
});

// #1369.1 — i nomi che la trascrizione scrive con un altro suono, e una frase fatta solo di riempitivi.
test('un nome del dizionario detto con un altro suono entra scritto giusto; una frase di soli riempitivi non scrive niente', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await preparaFinti(app);
  await app.evaluate(() => globalThis.chrome.storage.local.set({ sn_personal_dict: [...Array.from({ length: 400 }, (_, i) => `voce${i}`), 'Siobhan'] }));
  await imposta(app, 'domani chiamo shivon', 'Domani chiamo Siobhan.');
  const page = await pagina(app);
  expect(await detta(page, '#campoTesto')).toBe('Domani chiamo Siobhan. ');
  expect((await ripulite(app))[0].messaggi[1].content, 'il nome aggiunto per ultimo arriva al modello').toContain('Siobhan');

  await imposta(app, 'Ehm, cioè, tipo.', '');
  await page.locator('#campoCommento').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.SN_TTS.startDictation());
  await page.evaluate(() => { window.__fakeMic.gain.gain.value = 0.4; });
  await expect(page.locator('.sn-dictate-pill')).toBeVisible({ timeout: 5_000 });
  await page.waitForTimeout(1800);
  await page.evaluate(() => { window.__fakeMic.gain.gain.value = 0; });
  await expect.poll(async () => (await ripulite(app)).length, { timeout: 10_000 }).toBe(2);
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.SN_TTS.stopDictation());
  expect(await page.locator('#campoCommento').inputValue()).toBe('');
});

test('in un campo che ha già del testo al modello arriva quello prima del cursore, e la frase lo continua', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await preparaFinti(app);
  await imposta(app, 'gli ho detto di sì', 'gli ho detto di sì.');
  const page = await pagina(app);
  await page.locator('#campoTesto').fill('Ho visto Marco e ');
  expect(await detta(page, '#campoTesto')).toBe('Ho visto Marco e gli ho detto di sì. ');
  expect((await ripulite(app))[0].messaggi[1].content).toMatch(/TESTO GIÀ NEL CAMPO, PRIMA DEL CURSORE:[\s\S]*Ho visto Marco e/);
});

test('un modello che non risponde non ferma la frase: dopo otto secondi entra com\'è trascritta', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await preparaFinti(app);
  await imposta(app, 'Ehm, ci vediamo domani.', 'Ci vediamo domani.');
  // Anche i passi prima del modello sono lenti: il tetto è l'attesa di chi detta, dalla trascrizione, e li comprende.
  // Contato dalla chiamata al modello usciva corto su una macchina lenta (#3242).
  await app.evaluate(() => {
    globalThis.__lento = true;
    const vero = globalThis.SN_COSTS.isOverLimit;
    globalThis.SN_COSTS.isOverLimit = async (...a) => { await new Promise((r) => setTimeout(r, 1500)); return vero(...a); };
  });
  const page = await pagina(app);
  expect(await detta(page, '#campoTesto', { attesa: 20_000 })).toBe('Ci vediamo domani. ');
  const { attesa, preparazione, tetto } = await app.evaluate(() => {
    const [r] = globalThis.__ripulite;
    return { attesa: performance.now() - r.trascrittaAlle, preparazione: r.t - r.trascrittaAlle, tetto: r.scadutaAlle - r.trascrittaAlle };
  });
  console.log(`[misura] frase entrata ${Math.round(attesa)} ms dopo la trascrizione: modello chiamato a ${Math.round(preparazione)} ms, lasciato a ${Math.round(tetto)} ms`);
  expect(preparazione, 'i passi prima del modello sono stati lenti davvero').toBeGreaterThanOrEqual(1_400);
  expect(tetto, 'il modello non si lascia prima').toBeGreaterThanOrEqual(7_500);
  expect(tetto, 'i passi prima del modello stanno dentro il tetto').toBeLessThan(9_300);
  expect(attesa).toBeLessThan(14_000);
});

test('se un campo è una ricerca lo decide la regola della pulizia delle schede', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await preparaFinti(app);
  const page = await pagina(app);
  // Nella zona di ricerca della pagina, anche senza la parola «cerca»: niente punto finale.
  await imposta(app, 'ricette di pasta.', 'Ricette di pasta.');
  expect(await detta(page, '#campoZona')).toBe('Ricette di pasta ');
  expect((await ripulite(app))[0].messaggi[1].content).toContain('CAMPO: campo di ricerca');
  // Un'area di commento con «Cerca» nell'etichetta resta un testo.
  await imposta(app, 'grazie a tutti.', 'Grazie a tutti.');
  expect(await detta(page, '#campoCommento')).toBe('Grazie a tutti. ');
  expect((await ripulite(app))[1].messaggi[1].content).not.toContain('campo di ricerca');
});

// Sui siti si ascolta nella cornice: il microfono finto sta lì, e Detta si accende dal mondo dei content script.
async function micNellaCornice(shell) {
  await shell.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ac = new AudioContext();
      const osc = ac.createOscillator();
      osc.frequency.value = 220;
      const gain = ac.createGain();
      gain.gain.value = 0.4;
      const dest = ac.createMediaStreamDestination();
      osc.connect(gain); gain.connect(dest); osc.start();
      try { await ac.resume(); } catch (_) {}
      window.__micFinto = { gain };
      return dest.stream;
    };
  });
}

async function dettaSulSito(app, shell, page, selettore) {
  const giaScritto = await page.locator(selettore).inputValue();
  await shell.evaluate(() => { window.__micFinto = null; });
  // Detta dal menu nello strato, come l'utente: il microfono vuole un clic che il main ha visto (#1056).
  await page.locator(selettore).click({ button: 'right' });
  await menuDi(page).icona('dictate').click();
  await expect.poll(() => shell.evaluate(() => Boolean(window.__micFinto)), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(1800);
  await shell.evaluate(() => { window.__micFinto.gain.gain.value = 0; });
  await expect.poll(() => page.locator(selettore).inputValue(), { timeout: 15_000 }).not.toBe(giaScritto);
  await nelMondoDiFilo(app, page, () => globalThis.SN_TTS.stopDictation());
  return page.locator(selettore).inputValue();
}

test('in un campo password la frase non passa dal modello', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await preparaFinti(app);
  await micNellaCornice(shell);
  await imposta(app, 'cavallo batteria graffetta', 'Cavallo, batteria, graffetta.');
  const page = await testServer.openReady(openTab,
    '<!doctype html><title>Accesso</title><input id="pw" type="password" style="width:300px">', { pubblico: true });
  expect(await dettaSulSito(app, shell, page, '#pw')).toBe('cavallo batteria graffetta ');
  expect(await ripulite(app), 'il modello della ripulitura non riceve niente').toHaveLength(0);
});

test('dove Filo chiede prima di mandare, al modello arrivano solo la frase e il tipo di campo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await preparaFinti(app);
  await livelloPrivacy(app, 'delicate');
  await micNellaCornice(shell);
  await imposta(app, 'ti mando i dati domani', 'Ti mando i dati domani.');
  const page = await testServer.openReady(openTab, '<!doctype html><title>Estratto conto riservato</title>'
    + '<textarea id="nota" aria-label="Nota per il consulente" placeholder="Scrivi al consulente" style="width:400px;height:80px">Il mio conto IT60X0542811101000000123456 e </textarea>',
  { pubblico: true });
  await app.evaluate(async (_e, u) => { await globalThis.SN_DELICATE.segnaCampi(u); }, page.url());
  expect(await dettaSulSito(app, shell, page, '#nota')).toBe('Il mio conto IT60X0542811101000000123456 e Ti mando i dati domani. ');
  const [chiamata] = await ripulite(app);
  const utente = chiamata.messaggi[1].content;
  expect(utente).toContain('<dettato>\nti mando i dati domani\n</dettato>');
  expect(utente).toContain('CAMPO: ');
  for (const segreto of ['Estratto conto', 'consulente', 'IT60X', 'sito-pubblico', 'TESTO GIÀ NEL CAMPO']) expect(utente).not.toContain(segreto);
});
