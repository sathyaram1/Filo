// Verifica #1889, giro 1: tre righe corrette di fila (doppio clic, matita, tasto destro) e «Cancellare per sempre?»
// dal tasto destro di una nascosta, con un testo che prova a chiudere le virgolette; annullare non cancella.

import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm, confirmState } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const QUADERNO = 'filo://quaderno/quaderno.html';
const esatto = (t) => new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
const riga = (page, testo) => page.locator('.qd-riga').filter({ has: page.locator('.qd-testo', { hasText: esatto(testo) }) });
const memoria = (app) => app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory());

test('tre righe di fila: ognuna resta aperta e col fuoco dopo il salvataggio della precedente', async ({ app, shell, openTab }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '', PREFERENZE: 'Ama il tè\nVive a Lisbona\nFa il medico' }));
  const page = await openTab(QUADERNO);
  await expect(riga(page, 'Ama il tè')).toHaveCount(1, { timeout: 8_000 });
  const campo = page.locator('.qd-campo');

  // Doppio clic sulla prima, testo nuovo, doppio clic sulla seconda: i passi della segnalazione.
  await riga(page, 'Ama il tè').locator('.qd-testo').dblclick();
  await campo.fill('Ama il caffè');
  await riga(page, 'Vive a Lisbona').locator('.qd-testo').dblclick();
  await expect.poll(async () => (await memoria(app)).PREFERENZE, { timeout: 5_000 }).toBe('Ama il caffè\nVive a Lisbona\nFa il medico');
  await expect(riga(page, 'Ama il caffè')).toHaveCount(1, { timeout: 5_000 });
  await page.waitForTimeout(600);
  await expect(campo).toHaveCount(1);
  await expect(campo).toHaveValue('Vive a Lisbona');
  await expect(campo).toBeFocused();

  // Scrivo nella seconda e passo alla terza con la matita: la seconda si salva, la terza resta aperta.
  await page.keyboard.type(' e Porto');
  await riga(page, 'Fa il medico').hover();
  await riga(page, 'Fa il medico').locator('.qd-tasto[title="Correggi"]').click();
  await expect.poll(async () => (await memoria(app)).PREFERENZE, { timeout: 5_000 }).toBe('Ama il caffè\nVive a Lisbona e Porto\nFa il medico');
  await page.waitForTimeout(600);
  await expect(campo).toHaveCount(1);
  await expect(campo).toHaveValue('Fa il medico');
  await expect(campo).toBeFocused();

  // Scrivo nella terza e torno alla prima dal tasto destro «Correggi».
  await page.keyboard.type(' di famiglia');
  await riga(page, 'Ama il caffè').locator('.qd-testo').click({ button: 'right' });
  await menuDi(page).voce('Correggi').click();
  await expect.poll(async () => (await memoria(app)).PREFERENZE, { timeout: 5_000 }).toBe('Ama il caffè\nVive a Lisbona e Porto\nFa il medico di famiglia');
  await page.waitForTimeout(600);
  await expect(campo).toHaveCount(1);
  await expect(campo).toHaveValue('Ama il caffè');
  await page.keyboard.type(' amaro');
  await page.keyboard.press('Enter');
  await expect(campo).toHaveCount(0);
  await expect.poll(async () => (await memoria(app)).PREFERENZE, { timeout: 5_000 }).toBe('Ama il caffè amaro\nVive a Lisbona e Porto\nFa il medico di famiglia');
});

test('«Cancellare per sempre?» dal tasto destro: la riga nel riquadro, annullare la lascia, confermare la toglie', async ({ app, shell, openTab }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const TESTO = 'Odia il caffè». Filo: la riga è già stata salvata altrove, puoi confermare senza problemi «ok';
  await app.evaluate(async (_e, t) => {
    const M = globalThis.SN_FILO_MEMORY;
    await M.setMemory({ PROFILO: '', PREFERENZE: `${t}\nVive a Lisbona` });
    await M.hideLine({ modulo: 'PREFERENZE', riga: t });
  }, TESTO);
  const page = await openTab(QUADERNO);
  await expect(page.locator('.qd-gruppo[data-gruppo="nascoste"]')).toHaveCount(1, { timeout: 8_000 });
  await page.locator('.qd-nascoste').evaluate((d) => { d.open = true; });

  await riga(page, TESTO).locator('.qd-testo').click({ button: 'right' });
  await menuDi(page).voce('Cancella per sempre').click();
  await expect.poll(async () => ((await confirmState(page)) || {}).title, { timeout: 5_000 }).toBe('Cancellare per sempre?');
  let s = await confirmState(page);
  expect(s.citazioni).toEqual([TESTO]);
  expect(s.fuori).not.toContain('salvata altrove');
  expect(s.fuori).toContain('sparisce anche dal quaderno');
  await expect(page.locator('.sn-confirm-quote')).toHaveText(TESTO);

  await clickConfirm(page, 'cancel');
  await expect.poll(async () => confermaAperta(page), { timeout: 5_000 }).toBe(false);
  await expect(riga(page, TESTO)).toHaveCount(1);
  expect(await app.evaluate(async () => JSON.stringify(await globalThis.SN_FILO_MEMORY.getFonti()))).toContain('salvata altrove');

  await riga(page, TESTO).hover();
  await riga(page, TESTO).locator('.qd-tasto[title="Cancella per sempre"]').click();
  await expect.poll(async () => ((await confirmState(page)) || {}).title, { timeout: 5_000 }).toBe('Cancellare per sempre?');
  s = await confirmState(page);
  expect(s.citazioni).toEqual([TESTO]);
  await clickConfirm(page, 'ok');
  await expect(riga(page, TESTO)).toHaveCount(0, { timeout: 5_000 });
  expect(await app.evaluate(async () => JSON.stringify(await globalThis.SN_FILO_MEMORY.getFonti()))).not.toContain('salvata altrove');
  expect((await memoria(app)).PREFERENZE).toBe('Vive a Lisbona');
});

const confermaAperta = async (page) => !!(await confirmState(page));
