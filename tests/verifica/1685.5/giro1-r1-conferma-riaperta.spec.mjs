// #1685.5 giro 1, rilievo 1 — una conferma rimasta da dare, ridata nella chat riaperta: all'OK si fa quello che il
// popup ha mostrato (la rinomina, la cancellazione dei file), e dopo la rinomina c'è il suo «Annulla».

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa, togliCartella } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, fillConfirmInput, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const chatsDellaHome = (app) => app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)));
const chatCon = async (app, testo) => (await chatsDellaHome(app)).find((c) => c.messages.some((m) => m.text === testo)) || null;
const dimenticaLaMemoria = (app, id) => app.evaluate((_e, c) => globalThis.SN_CONTESTO_FILO.dimentica(c), id);
async function riapri(app, page, id, testo) {
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
  await expect(page.locator('.dash-bubble-user', { hasText: testo })).toBeVisible({ timeout: 8_000 });
}
// Il turno chiede il sì e la conversazione si chiude senza risposta: riaperta dopo un riavvio, resta il bottone.
async function confermaLasciata(app, page, chiamata, testo, nelPopup) {
  await livelloAutonomia(app, 'conservativo');
  await modelloFinto(app, [{ text: 'Te lo chiedo.', toolCalls: [chiamata] }, { text: '' }, { text: '' }, { text: '' }]);
  await chiedi(page, testo);
  await expect.poll(() => confirmText(page), { timeout: 20_000 }).toContain(nelPopup);
  await expect.poll(async () => (await chatCon(app, testo))?.messages.flatMap((m) => m.esiti || []).map((v) => v.esito), { timeout: 8_000 })
    .toEqual(['chiesto']);
  const chat = await chatCon(app, testo);
  await dimenticaLaMemoria(app, chat.id);
  await riapri(app, page, chat.id, testo);
  await expect(page.locator(CONFIRM_HOST), 'riaperta, il popup di prima non c\'è più').toHaveCount(0, { timeout: 5_000 });
  const btn = page.locator('.dash-bubble-filo .dash-action-btn-primary').last();
  await expect(btn).toBeVisible({ timeout: 8_000 });
  await btn.click();
  await expect.poll(() => confirmText(page), { timeout: 10_000 }).toContain(nelPopup);
  if (await page.locator(`${CONFIRM_HOST} input`).count()) await fillConfirmInput(page, 'conferma');
  await clickConfirm(page, 'ok');
  return chat;
}

test('r1 la rinomina rimasta da confermare, confermata nella chat riaperta: il file prende il nome, e c\'è «Annulla»', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaInCasa('filo-verifica-');
  try {
    const page = await home(app);
    writeFileSync(join(dir, 'scan_00231.txt'), 'bolletta della luce marzo');
    const chiamata = { id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ percorsi: [join(dir, 'scan_00231.txt')], nome: 'Bolletta luce marzo' }) };
    const chat = await confermaLasciata(app, page, chiamata, 'chiama quel file bolletta luce marzo', 'Bolletta luce marzo');
    await expect.poll(() => readdirSync(dir), { timeout: 10_000, message: 'dato l\'OK al popup che mostrava il nome nuovo, il file si chiama così' })
      .toEqual(['Bolletta luce marzo.txt']);
    const annulla = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: /^↺ Annulla$/ });
    await expect(annulla, 'il nome di prima si rimette dal suo bottone').toHaveCount(1, { timeout: 8_000 });
    await page.waitForTimeout(1500);
    await riapri(app, page, chat.id, 'chiama quel file');
    await annulla.click();
    await expect.poll(() => readdirSync(dir), { timeout: 10_000 }).toEqual(['scan_00231.txt']);
    await page.waitForTimeout(1500);
    await riapri(app, page, chat.id, 'chiama quel file');
    await expect(page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Nomi di prima rimessi' })).toBeDisabled({ timeout: 8_000 });
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('r1 la cancellazione di un file rimasta da confermare, confermata nella chat riaperta: il file va nel cestino', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaInCasa('filo-verifica-');
  try {
    const page = await home(app);
    writeFileSync(join(dir, 'vecchio.txt'), 'da buttare');
    const chiamata = { id: 'e1', name: 'ELIMINA_FILE', arguments: JSON.stringify({ percorsi: [join(dir, 'vecchio.txt')] }) };
    await confermaLasciata(app, page, chiamata, 'butta via vecchio.txt', 'vecchio.txt');
    await expect.poll(() => readdirSync(dir), { timeout: 10_000, message: 'dato l\'OK al popup che mostrava il file, il file non c\'è più' }).toEqual([]);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});
