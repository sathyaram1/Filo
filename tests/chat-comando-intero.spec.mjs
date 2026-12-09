// #2935 — in chat la spiegazione di un comando e il comando stesso si leggono interi: nel diario del lavoro, nella riga
// «Conferma chiesta» e sul bottone che aspetta l'OK, prima e dopo averlo dato. Modello finto e nessuna rete.

import { test, expect } from './fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';

const SPIEGA_LS = 'Elenco i file della cartella dei progetti per vedere quali sono stati modificati di recente e quali invece sono fermi da mesi, così decidiamo insieme cosa archiviare';
const SPIEGA_MKDIR = 'Creo una cartella nuova dentro quella dei progetti, con un nome lungo che descrive per bene il contenuto, così la ritrovi subito anche fra un anno';

test('#2935 spiegazione e comando si leggono interi nel diario e sul bottone', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('comando-intero-');
  const sotto = join(dir, 'una-cartella-dal-nome-molto-lungo-per-vedere-se-il-comando-resta-intero-in-chat');
  mkdirSync(sotto, { recursive: true });
  const nuova = join(dir, 'archivio-dei-progetti-fermi-da-piu-di-sei-mesi-con-un-nome-che-non-finisce-mai');
  const ls = { id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `ls -la "${sotto}"`, spiegazione: SPIEGA_LS }) };
  const mk = { id: 'c2', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `mkdir "${nuova}"`, spiegazione: SPIEGA_MKDIR }) };
  try {
    const page = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [{ text: '', toolCalls: [ls] }, { text: 'Ora creo l\'archivio.', toolCalls: [mk] }, { text: 'Aspetto il tuo OK.' }]);
    await chiedi(page, 'sistema i progetti');
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'tests/.shots/comando-intero-1.png' });
    const testa = page.locator('.dash-activity-head').last();
    if (await testa.isVisible()) await testa.click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'tests/.shots/comando-intero-2.png' });
    await page.locator('.dash-activity-seg-head').first().click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'tests/.shots/comando-intero-3.png' });
    await page.locator('.dash-activity-seg-head').nth(1).click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'tests/.shots/comando-intero-4.png' });
    const id = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.find((c) => c.messages.some((m) => m.text === 'sistema i progetti')).id));
    await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
    await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'tests/.shots/comando-intero-5.png' });
    const t2 = page.locator('.dash-activity-head').last();
    if (await t2.isVisible()) await t2.click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'tests/.shots/comando-intero-6.png' });
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});
