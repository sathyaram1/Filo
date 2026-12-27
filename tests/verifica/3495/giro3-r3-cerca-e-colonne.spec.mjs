// Giro 3, rilievi 3 e 4: il suggerimento copre quante righe ha trovato la ricerca; testi tagliati con spazio libero accanto.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

async function apri(app, testo) {
  const file = join(cartellaInCasa('filo-foglio-'), 'voci.csv');
  writeFileSync(file, testo);
  await home(app);
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://foglio/'), 'il foglio non si è aperto');
  await expect(page.locator('.fg-corpo .fg-riga').first()).toBeVisible();
  return page;
}

test('r3 cercando con Ctrl+F si legge quante righe ha trovato', async ({ app }) => {
  const page = await apri(app, `Voce;Euro\n${Array.from({ length: 60 }, (_, i) => `Bonifico da Mario ${i};${i},50`).join('\n')}\n`);
  await page.mouse.move(300, 400);
  await page.keyboard.press('ControlOrMeta+f');
  await page.keyboard.type('mario');
  const quante = page.getByText(/^60 righe/).last();
  await expect(quante).toBeVisible();
  await page.waitForTimeout(1200);
  // Nel punto a metà della scritta c'è la scritta, non un riquadro sopra.
  const coperta = await quante.evaluate((n) => {
    const g = document.createRange();
    g.selectNodeContents(n);
    const q = g.getBoundingClientRect();
    return [...document.querySelectorAll('*')].filter((x) => !n.contains(x) && !x.contains(n) && /^(fixed|absolute)$/.test(getComputedStyle(x).position) && x.innerText?.includes('Cerca in tutti'))
      .some((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top; });
  });
  expect(coperta).toBe(false);
});

test('r4 con metà finestra vuota le descrizioni si leggono intere', async ({ app }) => {
  const page = await apri(app, `Descrizione;Euro\n${Array.from({ length: 12 }, (_, i) => `Demolizioni voce ${i + 1} con descrizione lunga;${i},50`).join('\n')}\nSDD ENEL ENERGIA addebito diretto mandato 00012345 fornitura luce;9,50\n`);
  await page.waitForTimeout(500);
  const tagliate = await page.evaluate(() => [...document.querySelectorAll('.fg-corpo .fg-c')].filter((n) => n.scrollWidth > n.clientWidth).map((n) => n.innerText));
  expect(tagliate).toEqual([]);
});
