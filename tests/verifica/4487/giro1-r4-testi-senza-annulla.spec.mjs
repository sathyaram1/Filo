import { test, expect } from '../../fixtures/electron.mjs';

const sistema = (app, di) => app.evaluate((_e, di) => {
  const rq = process.mainModule.require;
  const { prova } = rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js'));
  prova.piattaforma = 'linux';
  prova.programmi = Object.fromEntries(Object.entries(di).map(([e, nome]) => [e, { chi: `${nome}.desktop`, nome }]));
}, di);

test('r4 Preferenze su Linux: anche «Testo e codice», cambiata col clic, lo conferma e offre «Annulla»', async ({ app, openTab }) => {
  await sistema(app, { js: 'Editor', json: 'Editor' });
  const p = await openTab('filo://preferences/preferences.html#sec-doppio-clic');
  await expect(p.locator('.dc-riga[data-tipo="testi"]')).toContainText('Editor');
  await p.locator('.dc-riga[data-tipo="testi"]').click();
  await expect(p.locator('#editorCodicePredefinito')).toBeChecked();
  await expect.poll(async () => {
    for (const w of app.windows()) if (await w.locator('.sn-toast, .shell-notif.show', { hasText: 'Annulla' }).first().isVisible().catch(() => false)) return true;
    return false;
  }, { timeout: 8000, message: 'nessun avviso con «Annulla»' }).toBe(true);
});

test('r5 i testi: un solo tipo in più si scrive, e «le foto» vogliono «le»', async ({ app, openTab }) => {
  await sistema(app, { jpg: 'Visore', jpeg: 'Visore', gif: 'Visore', webp: 'Visore', png: 'filo-apri' });
  const p = await openTab('filo://preferences/preferences.html#sec-doppio-clic');
  await expect(p.locator('.dc-riga[data-tipo="foto"]')).toContainText('Visore per');
  await expect.soft(p.locator('.dc-riga[data-tipo="foto"]')).not.toContainText('altre 1');
  await sistema(app, { jpg: 'filo-apri', png: 'filo-apri' });
  const r = await app.evaluate(() => { const rq = process.mainModule.require; return rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js')).scegli('foto', false, { avvisa: false }); });
  expect(r.frase).not.toContain('li apra');
});
