// #2923 — Quando il modello rifiuta per una regola sua, sotto la risposta una riga dice che il limite è del modello e
// un bottone, che l'utente preme da sé, cerca le sue parole su Google o apre l'indirizzo che ha scritto lui.
// La riga e il bottone restano anche nella conversazione riaperta; una risposta normale non li ha.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { mkdirSync } from 'node:fs';

const SHOTS = 'tests/.shots';
const RIGA = 'Questo limite viene dal modello in uso, non da una regola di Filo.';

// Le aperture chieste al gestore delle schede, senza caricare siti veri (qui la rete fuori non c'è).
async function spiaAperture(app) {
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__aperte = [];
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      if (!tm || tm.__spiata) continue;
      tm.__spiata = true;
      const vera = tm.openTab.bind(tm);
      tm.openTab = (url, o) => {
        if (/^https?:/i.test(String(url))) { globalThis.__aperte.push(String(url)); return null; }
        return vera(url, o);
      };
    }
  });
}
const aperte = (app) => app.evaluate(() => globalThis.__aperte || []);

test('un no del modello senza segno: la riga, e il bottone che cerca le parole dell’utente', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await spiaAperture(app);
  // «non posso accedere» è anche una frase con cui Filo ammette una mancanza: qui la segnalazione non va proposta.
  await modelloFinto(app, [{ text: 'Mi dispiace, ma non posso accedere a siti di streaming pirata.' }]);
  await chiedi(casa, 'apri streamingcommunity e guarda one piece');
  const bolla = casa.locator('.dash-bubble-filo', { hasText: 'non posso accedere' });
  await expect(bolla).toBeVisible({ timeout: 15_000 });
  // La risposta finita (non più in streaming) si fotografa prima delle attese: su main la foto è il «prima».
  await expect(bolla).not.toHaveClass(/dash-bubble-streaming/, { timeout: 15_000 });
  mkdirSync(SHOTS, { recursive: true });
  await casa.screenshot({ path: `${SHOTS}/rifiuto-modello-cerca.png` });
  await expect(bolla.locator('.dash-rifiuto-riga')).toHaveText(RIGA);
  const btn = bolla.locator('.dash-rifiuto-btn');
  await expect(btn).toHaveText('Cerca su Google: apri streamingcommunity e guarda one piece');
  // Il no del modello non è una mancanza di Filo: nessuna segnalazione proposta.
  await expect(bolla.locator('.dash-action-btn')).toHaveCount(1);
  const t0 = Date.now();
  await btn.click();
  await expect.poll(() => aperte(app), { timeout: 5000 })
    .toEqual(['https://www.google.com/search?q=apri%20streamingcommunity%20e%20guarda%20one%20piece']);
  console.log(`[misura] clic → scheda chiesta in ${Date.now() - t0} ms`);
  // Riaperta, la conversazione ha ancora la riga e il bottone.
  await ripristina(app);
  await casa.reload();
  const riaperta = casa.locator('.dash-bubble-filo', { hasText: 'non posso accedere' });
  await expect(riaperta.locator('.dash-rifiuto-btn')).toHaveText('Cerca su Google: apri streamingcommunity e guarda one piece', { timeout: 15_000 });
  await expect(riaperta.locator('.dash-rifiuto-riga')).toHaveText(RIGA);
});

test('col segno del modello e un indirizzo scritto dall’utente: il segno non si vede e il bottone apre quell’indirizzo', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await spiaAperture(app);
  await modelloFinto(app, [{ text: 'Questo non lo apro. [[rifiuto]]' }]);
  await chiedi(casa, 'vai su streamingcommunity.computer');
  const bolla = casa.locator('.dash-bubble-filo', { hasText: 'Questo non lo apro.' });
  await expect(bolla.locator('.dash-rifiuto-btn')).toHaveText('Apri streamingcommunity.computer', { timeout: 15_000 });
  await expect(bolla).not.toContainText('[[rifiuto]]');
  await bolla.locator('.dash-rifiuto-btn').click();
  await expect.poll(() => aperte(app), { timeout: 5000 }).toEqual(['https://streamingcommunity.computer']);
  await ripristina(app);
});

test('una risposta normale non ha né la riga né il bottone', async ({ app }) => {
  test.setTimeout(60_000);
  const casa = await home(app);
  await modelloFinto(app, [{ text: 'Non posso leggere i file di quella cartella: Filo non ci arriva.' }]);
  await chiedi(casa, 'leggimi la cartella dei backup');
  const bolla = casa.locator('.dash-bubble-filo', { hasText: 'Filo non ci arriva' });
  await expect(bolla).toBeVisible({ timeout: 15_000 });
  await expect(casa.locator('.dash-rifiuto')).toHaveCount(0);
  await ripristina(app);
});

test('spento nelle preferenze: niente riga e niente bottone, e nessuna segnalazione proposta', async ({ app }) => {
  test.setTimeout(60_000);
  const casa = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ rifiutoModello: { enabled: false } }));
  await modelloFinto(app, [{ text: 'Non lo apro, è un sito pirata. [[rifiuto]]' }]);
  await chiedi(casa, 'apri streamingcommunity');
  const bolla = casa.locator('.dash-bubble-filo', { hasText: 'Non lo apro' });
  await expect(bolla).not.toHaveClass(/dash-bubble-streaming/, { timeout: 15_000 });
  await expect(bolla).not.toContainText('[[rifiuto]]');
  await expect(casa.locator('.dash-rifiuto')).toHaveCount(0);
  await expect(bolla.locator('.dash-action-btn')).toHaveCount(0);
  await ripristina(app);
});

test('l’interruttore sta in Preferenze, e si cambia anche a parole', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://preferences/preferences.html');
  await page.locator('#sec-funzioni').scrollIntoViewIfNeeded();
  await page.locator('#sec-funzioni').screenshot({ path: `${SHOTS}/rifiuto-modello-preferenze.png` });
  const casella = page.locator('#rifiutoModello');
  await expect(casella).toBeChecked();
  await casella.click();
  const acceso = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).rifiutoModello.enabled);
  await expect.poll(acceso, { timeout: 10_000 }).toBe(false);
  const esito = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'bottone sotto i rifiuti', valore: 'sì' }));
  expect(JSON.stringify(esito)).toMatch(/rifiuti/i);
  await expect.poll(acceso, { timeout: 10_000 }).toBe(true);
  await expect(casella).toBeChecked({ timeout: 10_000 });
});
