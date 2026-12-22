// #2378.2, giro 2, r1 — un testo mai inviato non se ne va dal disco perché il riquadro si è chiuso dopo un altro clic.
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, quanti, ricarica, scrive, testo } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
const html = (dentro) => `<!doctype html><html><head><meta charset="utf-8"></head><body style="padding:24px"><h2>Il post del giorno sulle torte di mele</h2>${dentro}</body></html>`;

test('r1 una risposta a metà resta conservata se si preme «Rispondi» sotto un altro commento', async ({ app, openTab, testServer }) => {
  const commento = (i, t) => `<div><p>${t}</p><button class="r" data-i="${i}">Rispondi</button><div id="q-${i}" class="q"></div></div>`;
  const page = await testServer.openReady(openTab, html(`${commento('a', 'Marta: io ci metto la cannella e un limone')}${commento('b', 'Luca: da noi si usa il burro salato')}
    <script>document.querySelectorAll('.r').forEach((b) => { b.onclick = () => {
      document.querySelectorAll('.q').forEach((q) => q.replaceChildren());
      document.getElementById('q-' + b.dataset.i).innerHTML = ${JSON.stringify(EDITOR('id="box" aria-label="Scrivi una risposta"'))} + '<button>Invia</button>';
      document.getElementById('box').focus(); }; });</script>`));
  await page.locator('.r').first().click();
  await scrive(page, app, 'la cannella la metto anche io');
  await page.locator('.r').nth(1).click();
  await page.waitForTimeout(2500);
  expect(await quanti(app)).toBe(1);
  await ricarica(page);
  await page.locator('.r').first().click();
  await expect.poll(() => testo(page), { timeout: 8000 }).toBe('la cannella la metto anche io');
});

test('r1 un commento chiuso con un clic fuori, dopo aver messo una faccina, resta conservato', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, html(`<button id="apri">Commenta</button><div id="v"></div><p id="fuori" style="height:200px">fondo della pagina</p>
    <script>const v = document.getElementById('v'); document.getElementById('apri').onclick = () => {
      v.innerHTML = '<div>' + ${JSON.stringify(EDITOR())} + '<button id="f">😀</button><button>Pubblica</button></div>'; document.getElementById('box').focus();
      document.getElementById('f').onclick = () => document.getElementById('box').append('😀'); };
    document.getElementById('fuori').onclick = () => v.replaceChildren();</script>`));
  await page.locator('#apri').click();
  await scrive(page, app, 'che buona la torta');
  await page.locator('#f').click();
  await page.waitForTimeout(2500);
  await page.locator('#fuori').click();
  await page.waitForTimeout(2500);
  expect(await quanti(app)).toBe(1);
  await ricarica(page);
  await page.locator('#apri').click();
  await expect.poll(() => testo(page), { timeout: 8000 }).toBe('che buona la torta😀');
});
