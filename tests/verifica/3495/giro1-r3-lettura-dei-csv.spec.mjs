// #3495 giro 1, r3-r7 — cosa si legge aprendo un CSV: le colonne intere, i conti, i titoli e la ricerca di un importo.

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

async function apri(app, nome, testo) {
  const file = join(cartellaInCasa('filo-foglio-'), nome);
  writeFileSync(file, testo);
  await home(app);
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  const page = await aspettaFinestra(app, (w) => /^filo:\/\/foglio\//.test(w.url()), 'il foglio non si è aperto nel lettore');
  await expect(page.locator('.fg-corpo .fg-riga').first()).toBeVisible();
  return page;
}
const titolo = (page, t) => page.locator('.fg-t', { hasText: t });

test('r3 date, telefoni e codici fiscali si leggono interi quando sullo schermo c\'è posto', async ({ app }) => {
  const righe = Array.from({ length: 30 }, (_, i) => `2026-01-${String((i % 28) + 1).padStart(2, '0')};Rossi ${i};0331000${100 + i};RSSMRA80A01H${501 + i}U`);
  const page = await apri(app, 'iscritti.csv', `Data;Cognome;Telefono;Codice fiscale\n${righe.join('\n')}\n`);
  const tagliate = () => page.evaluate(() => [...document.querySelectorAll('.fg-corpo .fg-c')].filter((n) => n.scrollWidth > n.clientWidth).map((n) => n.innerText).slice(0, 5));
  await expect.poll(tagliate).toEqual([]);
});

test('r4 i totali di capitolo in mezzo al foglio non entrano nella somma della colonna', async ({ app }) => {
  const page = await apri(app, 'preventivo.csv', 'Voce;Euro\nMurature;100\nIntonaci;50\nTotale edilizia;150\nCaldaia;400\nTubi;30\nTotale impianti;430\nPorte;20\nFinestre;200\nVetri;10\nSoglie;15\nTotale serramenti;245\nTotale;825\n');
  await titolo(page, 'Euro').click({ modifiers: ['ControlOrMeta'] });
  await expect(page.locator('#stato')).toContainText(/somma\s*825/);
});

test('r4 un movimento che comincia con «TOTAL» fra gli ultimi resta nella somma', async ({ app }) => {
  const page = await apri(app, 'conto.csv', 'Data;Descrizione;Importo\n01/02/2025;CONAD;-10,00\n14/02/2025;Affitto;-500,00\n15/02/2025;TOTAL ENERGIES Milano;-52,00\n16/02/2025;Farmacia;-12,00\n17/02/2025;Bar;-8,00\n');
  await titolo(page, 'Importo').click({ modifiers: ['ControlOrMeta'] });
  await expect(page.locator('#stato')).toContainText(/somma\s*-582/);
});

test('r5 i titoli si riconoscono anche se due colonne si chiamano uguale', async ({ app }) => {
  const page = await apri(app, 'conto.csv', `Data;Descrizione;Importo;Valuta;Saldo;Valuta\n${Array.from({ length: 20 }, (_, i) => `${String(i + 1).padStart(2, '0')}/01/2025;Mov ${i};${100 - i},50;EUR;${1000 + i},00;EUR`).join('\n')}\n`);
  await expect(titolo(page, 'Importo')).toBeVisible();
  await expect(page.locator('#stato')).toContainText('20 righe');
});

test('r6 un trattino al posto del prezzo che manca non toglie la somma alla colonna', async ({ app }) => {
  const page = await apri(app, 'listino.csv', 'Voce;Prezzo\nA;1.200,00\nB;3,50\nC;-\nD;4,00\n');
  await titolo(page, 'Prezzo').click({ modifiers: ['ControlOrMeta'] });
  await expect(page.locator('#stato')).toContainText(/somma\s*1\.207,50/);
});

test('r7 un importo si trova anche scritto senza il punto delle migliaia', async ({ app }) => {
  const page = await apri(app, 'movimenti.csv', 'Data;Descrizione;Importo\n04/01/2025;Stipendio;1.621,17\n05/01/2025;Spesa;-45,20\n');
  await page.keyboard.press('ControlOrMeta+f');
  await page.keyboard.type('1621,17');
  await expect(page.locator('.fg-trovata')).toContainText('1.621,17');
});
