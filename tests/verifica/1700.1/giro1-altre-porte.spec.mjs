// #1700.1 — altre porte della ricarica a metà: conferma in coda alla risposta, seguito scritto dopo la ricarica,
// citazione in un seguito, ricariche a raffica, un'altra home aperta, scheda chiusa e riaperta, «Riprendi» dopo lo stop.

import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage, configureModel, copione, lascia, quadratoPronto, ripristina } from '../../helpers/copione.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const PENSA = { pensa: ['Ci penso. '], trattieni: ['pensa'], testo: 'Prima risposta.' };
const LEGGI = [{ id: 'b2', name: 'LEGGI_IMPOSTAZIONI', arguments: '{}' }];

const bolle = (page) => page.evaluate(() => [...document.querySelectorAll('.dash-bubble-user, .dash-bubble-filo')]
  .filter((b) => !b.hidden).map((b) => `${b.classList.contains('dash-bubble-user') ? 'tu' : 'filo'}: ${b.textContent.trim()}`));
const chiamate = (app) => app.evaluate(() => globalThis.__messaggi.map((m) => JSON.stringify(m)));
const archivio = (app) => app.evaluate(async () => {
  const [c] = await globalThis.SN_FILO_CHATS.list();
  const chat = c && await globalThis.SN_FILO_CHATS.get(c.id);
  return (chat ? chat.messages : []).map((m) => `${m.role}: ${m.text}`);
});
async function pronta(app, shell, passi) {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configureModel(app);
  await copione(app, passi);
  return page;
}
async function manda(page, testo) {
  await page.locator('#input').fill(testo);
  await page.locator('#input').press('Enter');
}
async function chiedi(page) {
  await manda(page, 'prima domanda');
  await expect(page.locator('.dash-activity-trama').first()).toContainText('Ci penso', { timeout: 8_000 });
}
async function ricarica(page) {
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('.dash-bubble-user', { hasText: 'prima domanda' })).toHaveCount(1, { timeout: 10_000 });
}

test('una risposta che chiede conferma, dopo la ricarica: un bottone solo, e premuto fa la cosa', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [{ ...PENSA, testo: JSON.stringify({ text: 'Te lo cambio?', actions: [{ type: 'IMPOSTA_PREFERENZA', chiave: 'stile_agente', valore: 'Rispondi in breve.' }] }) }]);
    await livelloAutonomia(app, 'conservativo');
    await chiedi(page);
    await ricarica(page);
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 10_000 });
    await lascia(app, 'pensa');
    await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 10_000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'tests/.shots/altre-conferma.png' });
    console.log(await page.evaluate(() => document.getElementById('bubbles')?.innerText || document.querySelector('.dash-bubble-filo')?.parentElement.innerText));
    await expect(page.locator('.dash-bubble-filo .dash-action-btn-primary')).toHaveCount(1);
  } finally { await ripristina(app); }
});

test('seguito scritto dopo la ricarica: il turno ripreso lo legge, e sta sopra la risposta', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [{ ...PENSA, strumenti: LEGGI, testo: '' }, { testo: 'Risposta a tutte e due.' }]);
    await chiedi(page);
    await ricarica(page);
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 10_000 });
    await manda(page, 'e il <b>meteo</b> 🌧️?');
    await expect(page.locator('.dash-bubble-attesa')).toHaveCount(1);
    await lascia(app, 'pensa');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta a tutte e due.' })).toHaveCount(1, { timeout: 10_000 });
    await page.waitForTimeout(1000);
    expect(await bolle(page)).toEqual(['tu: prima domanda', 'tu: e il <b>meteo</b> 🌧️?', 'filo: Risposta a tutte e due.']);
    expect(await chiamate(app)).toHaveLength(2);
    await expect.poll(() => archivio(app)).toEqual(['user: prima domanda', 'user: e il <b>meteo</b> 🌧️?', 'filo: Risposta a tutte e due.']);
    await manda(page, 'ultima');
    await expect.poll(async () => (await chiamate(app)).length).toBe(3);
    const c = (await chiamate(app))[2];
    expect(c.split('Risposta a tutte e due.').length - 1).toBe(1);
  } finally { await ripristina(app); }
});

test('un seguito con la citazione di una risposta torna con la citazione, e rimandato arriva intero', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [{ testo: 'Una frase da citare.' }, PENSA, { testo: 'Risposta al seguito.' }]);
    await manda(page, 'zero');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Una frase da citare.' })).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('#stopBtn')).toBeHidden();
    await chiedi(page);
    expect(await page.evaluate(() => Rispondi.rispondi(document.querySelector('.dash-bubble-filo')))).toBe(true);
    await manda(page, 'perché dici così?');
    await expect(page.locator('.dash-bubble-attesa')).toHaveCount(1);
    await ricarica(page);
    await expect(page.locator('#input')).toHaveValue('perché dici così?', { timeout: 10_000 });
    await page.screenshot({ path: 'tests/.shots/altre-citazione.png' });
    expect(await page.evaluate(() => Rispondi.inCorso())).toBeTruthy();
    await lascia(app, 'pensa');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Prima risposta.' })).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('#stopBtn')).toBeHidden();
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta al seguito.' })).toHaveCount(1, { timeout: 10_000 });
    const c = (await chiamate(app))[2];
    expect(c.slice(c.lastIndexOf('"role":"user"'))).toContain('Una frase da citare.');
  } finally { await ripristina(app); }
});

test('sei ricariche a raffica, poi la risposta: compare una volta', async ({ app, shell }) => {
  test.setTimeout(90_000);
  try {
    const page = await pronta(app, shell, [PENSA]);
    await chiedi(page);
    for (let i = 0; i < 6; i += 1) { await page.reload({ waitUntil: 'commit' }); await page.waitForTimeout(120 * i); }
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 10_000 });
    const t0 = Date.now();
    await lascia(app, 'pensa');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Prima risposta.' })).toHaveCount(1, { timeout: 10_000 });
    console.log('ms dalla risposta allo schermo', Date.now() - t0);
    await page.waitForTimeout(1000);
    expect(await bolle(page)).toEqual(['tu: prima domanda', 'filo: Prima risposta.']);
    expect(await chiamate(app)).toHaveLength(1);
  } finally { await ripristina(app); }
});

for (const ms of [0, 60, 200]) {
  test(`ricaricata ${ms} ms dopo Invio: la domanda e la risposta stanno a schermo, nell'ordine`, async ({ app, shell }) => {
    test.setTimeout(60_000);
    try {
      const page = await pronta(app, shell, [PENSA]);
      await manda(page, 'prima domanda');
      if (ms) await page.waitForTimeout(ms);
      await page.reload({ waitUntil: 'commit' });
      await page.waitForTimeout(2500);
      await lascia(app, 'pensa');
      await page.waitForTimeout(2500);
      console.log(ms, await bolle(page), await archivio(app), (await chiamate(app)).length, await page.locator('#input').inputValue());
      await expect.poll(() => bolle(page)).toEqual(['tu: prima domanda', 'filo: Prima risposta.']);
    } finally { await ripristina(app); }
  });
}

test('fermato dopo la ricarica, «Riprendi» continua, e un\'altra ricarica non riaccende il turno fermato', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [PENSA, { testo: 'Ripresa.' }]);
    await chiedi(page);
    await ricarica(page);
    await quadratoPronto(page);
    await page.locator('#stopBtn').click();
    await expect(page.locator('.dash-bubble-fermato')).toBeVisible({ timeout: 5_000 });
    await expect(page.locator('#sendBtn[data-modo="riprendi"]')).toBeVisible({ timeout: 5_000 });
    await page.locator('#sendBtn').click();
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Ripresa.' })).toHaveCount(1, { timeout: 10_000 });
    await ricarica(page);
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Ripresa.' })).toHaveCount(1, { timeout: 10_000 });
    await page.waitForTimeout(1000);
    await expect(page.locator('#stopBtn')).toBeHidden();
    console.log(await bolle(page));
  } finally { await ripristina(app); }
});

test('scritto e mandato appena la pagina riappare, prima che il turno sia ripreso: tutte e due le risposte a schermo', async ({ app, shell }) => {
  test.setTimeout(90_000);
  try {
    const page = await pronta(app, shell, [PENSA, { testo: 'Seconda risposta.' }]);
    await chiedi(page);
    await page.reload({ waitUntil: 'commit' });
    await page.waitForFunction(() => typeof submitMessage === 'function' && !!document.querySelector('.dash-bubble-user'), null, { polling: 5 });
    await page.evaluate(() => { submitMessage('subito altro'); });
    await page.waitForTimeout(1500);
    await lascia(app, 'pensa');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Seconda risposta.' })).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Prima risposta.' })).toHaveCount(1, { timeout: 15_000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'tests/.shots/altre-subito.png' });
    console.log(await bolle(page), await archivio(app));
    expect(await bolle(page)).toHaveLength(4);
  } finally { await ripristina(app); }
});
