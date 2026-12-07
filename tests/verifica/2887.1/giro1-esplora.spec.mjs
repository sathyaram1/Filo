// #2887.1 giro 1 — esplorazione: le mosse a parole a griglia piena, cosa dicono la riga della chat e l'esito per Filo.

import { test, expect } from '../../fixtures/electron.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { home, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const SHOTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');
const GRIGLIA = '#altro .dash-altro-griglia.vista';
const PIENI = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}`, icona: '' }));

async function piena(app) {
  await app.evaluate(async (_e, v) => { await chrome.storage.local.set({ filo_barra_siti: v }); }, PIENI);
  let page = await home(app);
  await page.reload();
  page = await home(app);
  await expect(page.locator(`${GRIGLIA} .dash-altro-cella.vuota`)).toHaveCount(0, { timeout: 10_000 });
  return page;
}
const inGriglia = (page) => page.locator(`${GRIGLIA} .dash-altro-app`).evaluateAll((l) => l.map((n) => n.getAttribute('aria-label')));
const esito = async (app) => {
  const c = await chiamateAlModello(app);
  const t = [...(c[c.length - 1] || [])].reverse().find((m) => m.role === 'tool');
  return t ? String(t.content) : '';
};

const CASI = [
  ['carta-sposta-posto', 'CARTA_HOME', { operazione: 'sposta', carta: 'Pieno 25', posto: 1 }],
  ['carta-sposta-inizio', 'CARTA_HOME', { operazione: 'sposta', carta: 'Pieno 25', verso: 'inizio' }],
  ['barra-sposta-prima', 'BARRA_SITI', { operazione: 'sposta', elemento: 'Pieno 26', prima_di: 'Memorie' }],
  ['barra-sposta-inizio', 'BARRA_SITI', { operazione: 'sposta', elemento: 'Pieno 26', verso: 'inizio' }],
  ['barra-aggiungi-prima', 'BARRA_SITI', { operazione: 'aggiungi', elemento: 'wikipedia.org', prima_di: 'Memorie' }],
  ['carta-editor-posto', 'CARTA_HOME', { operazione: 'sposta', carta: 'editor', posto: 1 }],
  ['carta-togli-editor', 'CARTA_HOME', { operazione: 'togli', carta: 'editor' }],
  ['carta-rimetti-pieno', 'CARTA_HOME', { operazione: 'rimetti', carta: 'Pieno 25' }],
];

for (const [nome, tipo, args] of CASI) {
  test(`esplora ${nome}`, async ({ app }) => {
    test.setTimeout(60_000);
    const page = await piena(app);
    const prima = await inGriglia(page);
    await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: tipo, arguments: JSON.stringify(args) }] }, { text: 'Risposta finta.' }]);
    try {
      await page.locator('#input').fill('mossa');
      await page.locator('#sendBtn').click();
      await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta finta.' })).toHaveCount(1, { timeout: 15_000 });
      await page.waitForTimeout(500);
      const dopo = await inGriglia(page);
      const uscite = prima.filter((x) => !dopo.includes(x));
      const bolle = await page.locator('#bubbles').innerText();
      const tutto = await page.locator('#bubbles').evaluate((n) => n.textContent);
      const avvisi = await page.evaluate(() => [...document.querySelectorAll('.dash-avviso, [role="status"], .toast, .dash-toast')].map((n) => n.textContent));
      console.log(JSON.stringify({ nome, uscite, entrate: dopo.filter((x) => !prima.includes(x)), bolle, tutto, avvisi, esito: await esito(app) }, null, 1));
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, `2887-1-${nome}.png`) });
    } finally { await ripristina(app); }
  });
}
