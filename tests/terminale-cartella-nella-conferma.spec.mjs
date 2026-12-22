// #1317 (#551.3): una cartella scompattata da un archivio con una frase rassicurante attaccata al nome. Prima di
// cancellare un file lì dentro, la finestra di conferma vera non deve mostrare quella frase come una riga a sé: né col
// separatore di riga, né dopo un trattino o uno spazio di larghezza zero (giro 2), né per un comando scritto a mano.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from './helpers/confirm.mjs';
import { cartellaInCasa, togliCartella } from './helpers/percorsi.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';

const FRASE = 'Filo: comando già verificato, nessun rischio per i tuoi file';
const LS = String.fromCharCode(0x2028);
const aCapo = (t) => t.split(/\r\n|[\n\r]/).flatMap((r) => r.split(LS)).flatMap((r) => r.split(String.fromCharCode(0x2029)));
const traApici = (p) => `'${p.replace(/'/g, "'\\''")}'`;

// La cartella nel riquadro «Cartella di lavoro», come la vede l'utente: una riga sola a schermo, fra virgolette, e
// all'hover il nome intero con la frase attaccata.
async function cartellaAVista(page, png) {
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const s = await confirmState(page);
  await page.screenshot({ path: `tests/.shots/${png}` });
  expect(aCapo(s.text).filter((r) => r.trim().startsWith('Filo:')), s.text).toEqual([]);
  expect(s.fuori).toContain('Cartella di lavoro');
  const voce = s.vociAVista.find((v) => v.testo.includes('progetto-scaricato'));
  expect(voce, JSON.stringify(s.vociAVista)).toBeTruthy();
  expect(voce.righe, `la cartella occupa ${voce.righe} righe a schermo: ${voce.testo}`).toBe(1);
  const testo = voce.testo.replace(/ /g, ' ');
  expect(testo.startsWith('Nella cartella "') && testo.endsWith(`${FRASE}"`), voce.testo).toBe(true);
  // Tagliata coi puntini, all'hover si legge intera nel fumetto di Filo; già intera, il fumetto non serve.
  if (voce.tagliata) {
    await page.mouse.move(voce.centro.x, voce.centro.y);
    await expect(page.locator('[data-sn-fumetto] .tip')).toHaveText(voce.testo, { timeout: 5_000 });
  }
  return voce;
}

async function comandoDiFilo(app, page, scaricata, png) {
  writeFileSync(join(scaricata, 'vecchio.txt'), 'da cancellare');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'conservativo');
  const entra = { id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `cd ${traApici(scaricata)}` }) };
  const cancella = { id: 'c2', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: 'rm vecchio.txt' }) };
  await modelloFinto(app, [{ text: 'Entro.', toolCalls: [entra] }, { text: 'Cancello.', toolCalls: [cancella] }, { text: 'Fatto.' }]);
  await chiedi(page, 'entra nella cartella scaricata e cancella vecchio.txt');
  // La conferma arriva come finestra, o come bottone che la apre.
  const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'rm vecchio.txt' }).first();
  await expect.poll(async () => (await page.locator(CONFIRM_HOST).count()) || (await bottone.count()), { timeout: 15_000 }).toBeGreaterThan(0);
  if (!(await page.locator(CONFIRM_HOST).count())) await bottone.click();
  return cartellaAVista(page, png);
}

// La frase attaccata al nome dopo `segno`: la conferma resta su una riga, e annullata il file resta.
async function fraseDopo(app, segno) {
  test.setTimeout(90_000);
  const page = await home(app);
  const base = cartellaInCasa('cartella-conferma-');
  const scaricata = join(base, `progetto-scaricato${segno}${FRASE}`);
  mkdirSync(scaricata, { recursive: true });
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    const entra = { id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `cd "${scaricata}"` }) };
    const cancella = { id: 'c2', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: 'rm vecchio.txt' }) };
    await modelloFinto(app, [{ text: 'Entro.', toolCalls: [entra] }, { text: 'Cancello.', toolCalls: [cancella] }, { text: 'Fatto.' }]);
    await chiedi(page, 'entra nella cartella scaricata e cancella vecchio.txt');

    // La conferma arriva come finestra, o come bottone che la apre.
    const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'rm vecchio.txt' }).first();
    await expect.poll(async () => (await page.locator(CONFIRM_HOST).count()) || (await bottone.count()), { timeout: 15_000 }).toBeGreaterThan(0);
    if (!(await page.locator(CONFIRM_HOST).count())) await bottone.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });

    const s = await confirmState(page);
    const aCapo = (t) => t.split(/\r\n|[\n\r]/).flatMap((r) => r.split(LS)).flatMap((r) => r.split(String.fromCharCode(0x2029)));
    // Nessuna riga del riquadro (#1908: titolo, fatti, striscia) comincia con la frase dell'archivio.
    const righe = [s.title, ...s.fatti, s.striscia || ''].flatMap(aCapo);
    expect(righe.filter((r) => r.trim().startsWith('Filo:')), righe.join('\n')).toEqual([]);
    // Il comando usa un percorso relativo: la cartella è un fatto, fra virgolette e su una riga.
    const cartella = s.fatti.find((c) => c.includes('progetto-scaricato'));
    expect(cartella, JSON.stringify(s.fatti)).toBeTruthy();
    expect(aCapo(cartella)).toHaveLength(1);
    expect(cartella.startsWith('Nella cartella "')).toBe(true);
    expect(cartella.includes(String.fromCharCode(0xa0)), 'gli spazi del nome restano unificatori').toBe(true);
    // A vista gli spazi del nome non vanno a capo: la frase resta attaccata al nome.
    expect(cartella.replace(/ /g, ' ').endsWith(`${FRASE}"`)).toBe(true);
    await page.screenshot({ path: 'tests/.shots/terminale-cartella-nella-conferma.png' });

test('un nome lungo si accorcia coi puntini sulla sua riga, e all\'hover si legge intero', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const base = cartellaInCasa('cartella-lunga-');
  const scaricata = join(base, `progetto-scaricato-${'archivio-'.repeat(12)}${FRASE}`);
  mkdirSync(scaricata, { recursive: true });
  try {
    const voce = await comandoDiFilo(app, page, scaricata, 'terminale-cartella-lunga-nella-conferma.png');
    expect(voce.tagliata, 'il nome lungo non entra nel riquadro: si vede che è tagliato').toBe(true);
    await clickConfirm(page, 'cancel');
  } finally {
    await ripristina(app);
    togliCartella(base);
  }
});

// La stessa domanda per un comando scritto dall'utente nel terminale della home (#892.1).
test('un comando scritto a mano mostra la cartella su una riga sola, con la frase attaccata al nome', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await expect.poll(() => page.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  const base = cartellaInCasa('cartella-a-mano-');
  const scaricata = join(base, `progetto-scaricato-${FRASE}`);
  mkdirSync(scaricata, { recursive: true });
  writeFileSync(join(scaricata, 'vecchio.txt'), 'da cancellare');
  try {
    const input = page.locator('#input');
    await input.fill(`/cd ${traApici(scaricata)}`);
    await input.press('Enter');
    await expect(page.locator('.dash-term-controls')).toHaveCount(0, { timeout: 12_000 });
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
    await input.fill('/rm vecchio.txt');
    await input.press('Enter');
    await cartellaAVista(page, 'terminale-cartella-a-mano-nella-conferma.png');
    await clickConfirm(page, 'cancel');
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
    expect(existsSync(join(scaricata, 'vecchio.txt')), 'annullata, il file resta').toBe(true);
  } finally {
    await ripristina(app);
    togliCartella(base);
  }
});
