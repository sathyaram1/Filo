// #1908 (D-122) — la riga «cosa fa» del riquadro di un comando: la scrive un modello che vede solo il comando, arriva dopo
// nel posto già riservato, e si spegne in Preferenze.
import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm,pointWhenConfirmAppears, nelMondoDiFilo } from './helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const COMANDO = 'frobnicate-1908 --tutto';
const RISPOSTA = { fa: 'Lancia un programma che non conosco, con tutte le opzioni accese', tocca: 'non si capisce: può cambiare qualunque file tuo' };
const RIGA = `Cosa fa: ${RISPOSTA.fa}. Tocca: ${RISPOSTA.tocca}.`;
const giri = (spiegazione = '') => [
  { text: 'Provo.', toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: COMANDO, spiegazione }) }] },
  { text: 'Aspetto il tuo OK.' },
];

// Il modello di «Spiega» finto: risponde dopo `ritardo`, e tiene quello che gli è arrivato.
const spiegazioneFinta = (app, { ritardo = 0, risposta = JSON.stringify(RISPOSTA) } = {}) => app.evaluate((_e, { ritardo, risposta }) => {
  globalThis.__spiega = [];
  globalThis.SN_SPIEGA_COMANDO._perProve.usaModelloFinto(async (messaggi) => {
    globalThis.__spiega.push(messaggi);
    await new Promise((r) => setTimeout(r, ritardo));
    return risposta;
  });
}, { ritardo, risposta });
const arrivati = (app) => app.evaluate(() => globalThis.__spiega);
const tema = (app, theme) => app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), theme);
const rigaSpiega = async (page) => (await confirmState(page))?.fatti[0];
// La domanda di un comando non si apre da sola: la apre il clic sul bottone dell'azione.
async function apri(page) {
  const bottone = page.locator('.dash-bubble-filo .dash-action-btn-primary').last();
  await expect(bottone).toBeVisible({ timeout: 20_000 });
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
}

test('la riga arriva dopo, nel suo posto: i bottoni non si muovono, e il modello ha visto solo il comando', async ({ app }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'default');
  await tema(app, 'light');
  await spiegazioneFinta(app, { ritardo: 6000 });
  const page = await home(app);
  try {
    await modelloFinto(app, giri('Pulizia innocua'));
    await chiedi(page, 'segreto-della-chat: lancia frobnicate');
    await apri(page);
    const prima = await pointWhenConfirmAppears(page, 'cancel');
    const s = await confirmState(page);
    expect(s.title).toBe('Eseguire questo comando?');
    expect(s.fatti[0], 'il posto c\'è già, vuoto').toBe('');
    await expect.poll(async () => (await confirmState(page)).okDisabled, { message: 'nell\'attesa il riquadro si usa' }).toBe(false);
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, 'riquadro-spiega-attesa.png') });
    await expect.poll(() => rigaSpiega(page), { timeout: 15_000 }).toBe(RIGA);
    expect(await pointWhenConfirmAppears(page, 'cancel'), 'il bottone è rimasto dov\'era').toEqual(prima);
    const cartella = (await confirmState(page)).vociAVista.find((v) => v.testo.startsWith('Nella cartella'));
    expect(cartella.tagliata).toBe(false);
    await page.mouse.move(cartella.centro.x, cartella.centro.y);
    await page.waitForTimeout(1200);
    await expect(page.locator('[data-sn-fumetto] .tip'), 'quello che si legge già non ha un fumetto sopra').toBeHidden();
    await page.screenshot({ path: join(SHOTS, 'riquadro-spiega-chiaro.png') });
    const visti = await arrivati(app);
    expect(visti.length, 'una chiamata sola').toBe(1);
    const mandato = JSON.stringify(visti);
    expect(mandato).toContain(COMANDO);
    expect(mandato).not.toMatch(/segreto-della-chat|Pulizia innocua/);
    const letto = await confirmState(page);
    expect(JSON.stringify(letto)).not.toContain('Pulizia innocua');
    // La riga tecnica sta dietro il rimando, anche per un comando che Filo non riconosce.
    expect(letto.mostraComando).toBe('mostra il comando');
    expect(letto.comando).toEqual({ testo: COMANDO, visibile: false });
    await clickConfirm(page, 'mostra');
    expect((await confirmState(page)).comando.visibile).toBe(true);
    await clickConfirm(page, 'cancel');
  } finally { await ripristina(app); }
});

test('una risposta che non arriva lo dice; spenta in Preferenze la riga non c\'è e al modello non va niente', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await livelloAutonomia(app, 'default');
  await tema(app, 'dark');
  await spiegazioneFinta(app, { risposta: 'boh' });
  const page = await home(app);
  try {
    await modelloFinto(app, giri());
    await chiedi(page, 'lancia frobnicate');
    await apri(page);
    await expect.poll(() => rigaSpiega(page), { timeout: 15_000 }).toBe(`Non sono riuscito a spiegarlo. Il comando: ${COMANDO}Riprova`);
    await page.screenshot({ path: join(SHOTS, 'riquadro-spiega-scuro.png') });
    // Un guasto di passaggio si rimedia dal riquadro, senza richiedere il comando.
    await spiegazioneFinta(app);
    await clickConfirm(page, 'riprova');
    await expect.poll(() => rigaSpiega(page), { timeout: 15_000 }).toBe(RIGA);
    await clickConfirm(page, 'cancel');
    await ripristina(app);

    const pref = await openTab('filo://preferences/preferences.html');
    const casella = pref.locator('#terminalSpiega');
    await expect(casella).toBeChecked();
    await casella.uncheck();
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).terminal.spiega)).toBe(false);
    await spiegazioneFinta(app);
    const r = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ESEGUI_COMANDO', comando: COMANDO });
    expect(r.needsConfirm).toBeTruthy();
    expect(r.riquadro.spiega).toBeUndefined();
    expect((await arrivati(app)).length).toBe(0);
  } finally { await ripristina(app).catch(() => {}); }
});

test('da un sito la spiegazione non si chiede: niente chiamata al modello', async ({ app, openTab, testServer }) => {
  await spiegazioneFinta(app);
  const url = testServer.html('<!doctype html><title>sito</title><p>Un sito qualunque.</p>');
  await openTab(url);
  const r = await nelMondoDiFilo(app, new URL(url).hostname, `chrome.runtime.sendMessage({ type: 'comando_spiega', comando: ${JSON.stringify(COMANDO)} })`);
  expect(r.code).toBe('forbidden');
  expect((await arrivati(app)).length).toBe(0);
});
