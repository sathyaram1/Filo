// #2935 giro 1, rilievo 2: riaperta la chat, di un comando eseguito si leggono ancora spiegazione e comando interi.

import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { clickConfirm, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const SPIEGAZIONE = 'Creo le cartelle annidate per clienti, anno, trimestre e fatture, senza toccare niente di quello che c\'è già.';
const CARTELLE = ['clienti-principali-della-ditta-individuale', 'anno-duemilaventisei-esercizio-fiscale', 'trimestre-quarto-ottobre-novembre-dicembre', 'fatture-emesse-e-ricevute-con-note-di-credito', 'documenti-da-archiviare-entro-fine-mese-corrente', 'copie-di-sicurezza'];
const senzaSpazi = (s) => String(s || '').replace(/\s+/g, '');

test('r2 riaperta la chat, il comando eseguito si legge intero e con la sua spiegazione', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('v2935-');
  try {
    const page = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    const comando = `mkdir -p "${join(dir, ...CARTELLE)}"`;
    await modelloFinto(app, [
      { text: 'Creo le cartelle.', toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando, spiegazione: SPIEGAZIONE }) }] },
      { text: 'Aspetto il tuo OK.' },
      { text: 'Fatto.' },
    ]);
    await chiedi(page, 'crea le cartelle delle fatture');
    const bottone = page.locator('.dash-bubble-filo .dash-cmd-btn').first();
    await expect(bottone).toBeVisible({ timeout: 10_000 });
    await bottone.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
    if (await page.locator(`${CONFIRM_HOST} input`).count()) await fillConfirmInput(page, 'conferma');
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toBeVisible({ timeout: 10_000 });
    // Prima della riapertura la chat li mostra interi: la prova guarda solo cosa resta dopo.
    expect(senzaSpazi((await page.locator('.dash-bubble-filo').allInnerTexts()).join(''))).toContain(senzaSpazi(comando));

    const chats = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)));
    const chat = chats.find((c) => c.messages.some((m) => m.text === 'crea le cartelle delle fatture'));
    await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), chat.id);
    await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(chat.id)}`);
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toBeVisible({ timeout: 8_000 });
    const riga = page.locator('.dash-activity-row', { hasText: 'mkdir' }).first();
    await expect(riga).toBeVisible();
    const visibile = senzaSpazi(await riga.innerText());
    const passandoci = senzaSpazi(await riga.evaluate((el) => (el.closest('[title]') || el.querySelector('[title]') || {}).title || ''));
    expect(visibile.includes(senzaSpazi(comando)) || passandoci.includes(senzaSpazi(comando)),
      'il comando eseguito si legge intero, sulla riga o passandoci sopra').toBe(true);
    expect(senzaSpazi((await page.locator('.dash-bubble-filo').allInnerTexts()).join('')),
      'la spiegazione di cosa ha fatto il comando resta nella chat riaperta').toContain(senzaSpazi(SPIEGAZIONE));
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});
