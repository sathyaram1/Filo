// #2935 giro 1, rilievo 1: una spiegazione del comando oltre i 300 caratteri si legge intera prima dell'OK.

import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { confirmText, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const SPIEGAZIONE = 'Creo una struttura di cartelle annidate per organizzare i documenti del progetto: prima la cartella principale dei clienti, poi dentro quella dell\'anno in corso, poi quella del trimestre e infine quella delle fatture emesse, così ogni fattura avrà il suo posto preciso. Non cancello e non sposto niente di quello che c\'è già: aggiungo solo cartelle vuote che prima non esistevano.';
const piatto = (s) => String(s || '').replace(/\s+/g, ' ');

test('r1 una spiegazione lunga del comando si legge intera sul pulsante e nella finestra di conferma', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('v2935-');
  try {
    const page = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    const comando = `mkdir -p "${join(dir, 'clienti', 'fatture')}"`;
    await modelloFinto(app, [
      { text: 'Creo le cartelle.', toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando, spiegazione: SPIEGAZIONE }) }] },
      { text: 'Aspetto il tuo OK.' },
    ]);
    await chiedi(page, 'crea le cartelle per le fatture');
    const bottone = page.locator('.dash-bubble-filo .dash-cmd-btn').first();
    await expect(bottone).toBeVisible({ timeout: 10_000 });
    expect(SPIEGAZIONE.length).toBeGreaterThan(300);
    expect(piatto(await bottone.innerText()), 'sul pulsante la spiegazione si legge per intero, fino all\'ultima parola')
      .toContain(SPIEGAZIONE);
    await bottone.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
    expect(piatto(await confirmText(page)), 'nella finestra di conferma la spiegazione è intera').toContain(SPIEGAZIONE);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});
