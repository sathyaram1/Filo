// #1313 — la mappa dei costi del terminale nell'app vera: il riquadro dice quale file esce e chiede la fiducia in un
// autore; dopo il sì il suo codice chiede come quello dell'utente, e in Preferenze l'autore si vede e si toglie.

import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmInput, scrollConfirmToEnd } from './helpers/confirm.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

// Il cestino del sistema visto dal main: i percorsi che riceve e il testo che c'era, poi il cestino vero.
const spiaDelCestino = (app) => app.evaluate(({ shell }) => {
  globalThis.__cestinati = [];
  const vero = shell.trashItem.bind(shell);
  shell.trashItem = async (p) => {
    let testo = null;
    try { testo = globalThis.require ? globalThis.require('node:fs').readFileSync(p, 'utf8') : null; } catch (_) { testo = null; }
    globalThis.__cestinati.push({ p, testo });
    return vero(p);
  };
});
const cestinati = (app) => app.evaluate(() => globalThis.__cestinati || []);

const CHIAVE = 'filo_terminale_fiducia';
const esegui = (app, action, opzioni = {}) => app.evaluate((_e, [a, o]) => globalThis.SN_EXECUTE_FILO_ACTION(a, o), [action, opzioni]);
const disco = (app) => app.evaluate((_e, k) => globalThis.SN_STORAGE.getRaw(k, {}), CHIAVE);

async function newtabPage(app) {
  let win = null;
  await expect.poll(() => {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null;
    return Boolean(win);
  }, { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  await expect(win.locator('#input')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => win.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  return win;
}

test('spedire un file delicato: il riquadro dice quale file esce e vuole la parola', async ({ app }) => {
  const dir = cartellaTemporanea('filo-1313-esce-');
  const chiave = path.join(dir, '.ssh', 'id_rsa');
  mkdirSync(path.dirname(chiave), { recursive: true });
  writeFileSync(chiave, 'non è una chiave vera');
  const page = await newtabPage(app);
  const input = page.locator('#input');
  await input.fill(`/curl -T "${chiave}" http://127.0.0.1:9/`);
  const prima = Date.now();
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const attesa = Date.now() - prima;
  const st = await confirmState(page);
  const tutto = `${st.text || ''}\n${st.fuori || ''}`;
  expect(tutto, 'il file che esce, scritto intero').toContain(chiave);
  expect(tutto).toMatch(/Il file che esce:/);
  expect(tutto).toMatch(/spedisce un file delicato o che contiene un segreto/);
  expect(st.hasInput, 'un file delicato vuole la parola «conferma»').toBe(true);
  expect(attesa, `il riquadro arriva in ${attesa} ms`).toBeLessThan(5_000);
  await page.screenshot({ path: 'tests/.shots/1313-file-che-esce.png' }).catch(() => {});
  await clickConfirm(page, 'cancel');
});

test('la fiducia in un autore: la prima volta la parola, dopo il sì un OK, e in Preferenze si toglie', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-1313-fiducia-');
  const progetto = path.join(dir, 'progetto');
  mkdirSync(progetto);
  const script = path.join(progetto, 'ciao.js');
  writeFileSync(script, 'console.log("ciao dal progetto")');
  // Il progetto è arrivato col terminale da github.com/tizio: lo ricorda il main come dopo un clone.
  await app.evaluate((_e, [k, v]) => globalThis.SN_STORAGE.setRaw(k, v), [CHIAVE, { fidati: [], arrivati: [{ percorso: progetto, autore: 'github.com/tizio', cartella: true }] }]);
  await openTab('filo://newtab/');
  const action = { type: 'ESEGUI_COMANDO', comando: `node "${script}"`, spiegazione: 'Lancio lo script del progetto appena scaricato' };

  const primo = await esegui(app, action);
  expect(primo.executed, 'senza un sì non parte').toBe(false);
  expect(primo.needsConfirm, 'la prima volta vuole la parola').toBe(3);
  expect(JSON.stringify(primo.parti), 'chiede la fiducia nell\'autore').toMatch(/È la prima volta che lanci codice di .*github\.com\/tizio.*ti fidi di chi l'ha scritto\?/);

  const fatto = await esegui(app, action, { confirmed: true });
  expect(fatto.executed, JSON.stringify(fatto.output)).toBe(true);
  expect(String(fatto.output.stdout)).toContain('ciao dal progetto');
  await expect.poll(async () => (await disco(app)).fidati).toEqual(['github.com/tizio']);

  const dopo = await esegui(app, action);
  expect(dopo.needsConfirm, 'dopo il sì il suo codice chiede come il tuo: un OK').toBe(2);
  expect(JSON.stringify(dopo.parti)).not.toMatch(/ti fidi/);

  const pref = await openTab('filo://preferences/preferences.html');
  const riga = pref.locator('#terminaleFidati .mem-riga', { hasText: 'github.com/tizio' });
  await expect(riga).toBeVisible({ timeout: 10_000 });
  await riga.scrollIntoViewIfNeeded();
  await pref.screenshot({ path: 'tests/.shots/1313-fidati-preferenze.png' }).catch(() => {});
  await riga.locator('.mem-via').click();
  await expect(pref.locator('#terminaleFidatiBlocco')).toBeHidden();
  await expect.poll(async () => (await disco(app)).fidati).toEqual([]);
  const ancora = await esegui(app, action);
  expect(ancora.needsConfirm, 'tolta la fiducia, torna la parola').toBe(3);
});

test('scritto a mano: col sì il file sostituito passa dal cestino, e con un nome sbagliato resta al suo posto', async ({ app }) => {
  const dir = cartellaTemporanea('filo-1313-mano-');
  const nuovo = path.join(dir, 'bozza.txt');
  const vecchio = path.join(dir, 'tesi-finale.txt');
  writeFileSync(nuovo, 'la bozza');
  writeFileSync(vecchio, 'la tesi intera');
  const page = await newtabPage(app);
  if (process.env.SPIA) await spiaDelCestino(app);
  const input = page.locator('#input');

  // Un nome sbagliato: la copia fallisce, e la tesi non deve sparire nel cestino per niente.
  await input.fill(`/cp "${path.join(dir, 'bozzza.txt')}" "${vecchio}"`);
  await input.press('Enter');
  await clickConfirm(page, 'ok', { timeout: 10_000 });
  await expect(page.locator('.dash-term-exit').first()).toBeVisible({ timeout: 12_000 });
  expect(await cestinati(app), 'senza la sorgente niente va nel cestino').toEqual([]);
  expect(readFileSync(vecchio, 'utf8')).toBe('la tesi intera');

  await input.fill(`/cp "${nuovo}" "${vecchio}"`);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  expect((await confirmState(page)).fuori || '').toMatch(/prima lo sposto nel cestino/);
  await clickConfirm(page, 'ok');
  try { await expect(page.locator('.dash-term-exit')).toHaveCount(2, { timeout: 12_000 }); } catch (e) { console.log('DEBUG', await page.locator('body').innerText()); throw e; }
  const testo = () => (existsSync(vecchio) ? readFileSync(vecchio, 'utf8') : '');
  expect(testo(), await page.locator('.dash-term-out, .dash-term-err, .dash-term-exit').allInnerTexts().then((t) => t.join(' | '))).toBe('la bozza');
  expect(await cestinati(app), 'il testo di prima è passato dal cestino del sistema').toEqual([{ p: vecchio, testo: 'la tesi intera' }]);
});

test('scritto a mano: il codice di un progetto arrivato da fuori vuole la parola, e dopo l\'autore è fidato', async ({ app }) => {
  const dir = cartellaTemporanea('filo-1313-mano-fiducia-');
  const progetto = path.join(dir, 'progetto');
  mkdirSync(progetto);
  const script = path.join(progetto, 'ciao.js');
  const segno = path.join(progetto, 'partito.txt');
  writeFileSync(script, `require('fs').writeFileSync(${JSON.stringify(segno)}, 'si')`);
  await app.evaluate((_e, [k, v]) => globalThis.SN_STORAGE.setRaw(k, v), [CHIAVE, { fidati: [], arrivati: [{ percorso: progetto, autore: 'github.com/caio', cartella: true }] }]);
  const page = await newtabPage(app);
  const input = page.locator('#input');
  await input.fill(`/node "${script}"`);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const st = await confirmState(page);
  expect(`${st.text || ''}\n${st.fuori || ''}`).toMatch(/ti fidi di chi l'ha scritto\?/);
  expect(st.hasInput, 'la prima volta vuole la parola').toBe(true);
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(() => existsSync(segno), { timeout: 12_000 }).toBe(true);
  await expect.poll(async () => (await disco(app)).fidati).toEqual(['github.com/caio']);
});
