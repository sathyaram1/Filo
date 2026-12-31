// #1343.8 — «Ripristina tutto» confermato subito dopo aver scritto un colore: il colore non torna dopo il ripristino,
// né dal pulsante né dal ripristino chiesto in chat. Rosse senza il lavoro: il salvataggio rimasto in attesa partiva
// dopo il ripristino e riscriveva il colore.

import { test, expect } from './fixtures/electron.mjs';

const COLORE = '#1a7d3a';
const accentSalvato = (app) => app.evaluate(async () => ((await globalThis.SN_STORAGE.getSettings()).themeTokens || {}).accent ?? null);

// Scrive il colore come una battuta vera: il salvataggio resta in attesa della pausa.
const scriviColore = (page) => page.evaluate((c) => {
  const el = document.getElementById('tok-accent');
  el.focus();
  el.value = c;
  el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: c.slice(-1) }));
}, COLORE);

async function rigaAccent(page) {
  return page.evaluate(() => {
    const el = document.getElementById('tok-accent');
    return { valore: el ? el.value : null, modificata: !!el && el.closest('.sn-token-row').classList.contains('sn-token-modified') };
  });
}

test('un colore scritto e subito «Ripristina tutto» confermato: dopo il ritardo del salvataggio resta il predefinito', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForSelector('#tok-accent');
  await page.waitForSelector('#resetAllSettings');
  expect(await accentSalvato(app)).toBeNull();

  // Battuta, pulsante e conferma senza attese: tutto dentro la pausa del salvataggio.
  const tempo = await page.evaluate(async (c) => {
    const t0 = performance.now();
    const el = document.getElementById('tok-accent');
    el.focus();
    el.value = c;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: c.slice(-1) }));
    document.getElementById('resetAllSettings').click();
    const UI = window.SN_CONFIRM_UI;
    for (let i = 0; i < 200 && !UI._test.state(); i++) await new Promise((r) => setTimeout(r, 2));
    UI._test.scrollToEnd();
    UI._test.click('ok');
    return performance.now() - t0;
  }, COLORE);
  expect(tempo, 'la conferma è arrivata dentro la pausa del salvataggio').toBeLessThan(400);

  // Oltre il ritardo del salvataggio e la ricarica della pagina.
  await new Promise((r) => setTimeout(r, 1500));
  expect(await accentSalvato(app), 'nel salvato il colore è quello di serie').toBeNull();
  await page.waitForSelector('#tok-accent');
  await expect.poll(() => rigaAccent(page)).toMatchObject({ modificata: false });
  expect((await rigaAccent(page)).valore).not.toBe(COLORE);
  await page.screenshot({ path: 'tests/.shots/preferenze-ripristino-scarta.png' });
});

test('il ripristino chiesto altrove mentre un colore aspetta di partire: la pagina lo scarta e mostra il predefinito', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForSelector('#tok-accent');
  await scriviColore(page);
  // Lo stesso ripristino che esegue la chat (PULSANTE_PREFERENZE ripristina_tutto), mentre il colore è in attesa.
  await app.evaluate(async () => {
    const rq = process.mainModule.require;
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/intervista.js')).ripristinaImpostazioni();
  });
  await new Promise((r) => setTimeout(r, 1500));
  expect(await accentSalvato(app), 'nel salvato il colore è quello di serie').toBeNull();
  await expect.poll(() => rigaAccent(page)).toMatchObject({ modificata: false });
  expect((await rigaAccent(page)).valore).not.toBe(COLORE);
});
