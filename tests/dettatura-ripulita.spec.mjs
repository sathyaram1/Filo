// #1369 — la dettatura ripulita: la frase trascritta passa dal modello della dettatura ripulita, che sa dove andrà, prima
// di entrare nel campo. Microfono finto (un tono), trascrizione e modello finti nel main; il resto è il codice di Filo.
// Asserisce quello che vede chi detta: nel campo entra la frase ripulita, non quella trascritta.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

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
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => ({ text: globalThis.__trascritta, usage: { seconds: 1, costUsd: 0.00001 }, generationId: null });
    globalThis.__ripulite = [];
    globalThis.__risposta = '';
    globalThis.__lento = false;
    // Le altre funzioni che girano intanto (la chat della home) ricevono una risposta vuota e non si contano.
    const sistema = globalThis.SN_CONST.PROMPTS.dettaturaPulitaSistema();
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const nostra = messages[0] && messages[0].content === sistema;
      if (nostra) globalThis.__ripulite.push({ modello: attempts[0].model, messaggi: JSON.parse(JSON.stringify(messages)), t: Date.now() });
      // Un fornitore lento che non ascolta nemmeno l'interruzione: non risponde mai.
      if (nostra && globalThis.__lento) return new Promise(() => {});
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
