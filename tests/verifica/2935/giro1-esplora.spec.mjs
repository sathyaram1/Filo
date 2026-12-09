// Esplorazione del giro 1 di #2935: spiegazione e comando si leggono interi prima e dopo l'OK, e nella chat riaperta.

import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { clickConfirm, scrollConfirmToEnd, fillConfirmInput, confirmText, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

// Elementi nella bolla di Filo il cui testo è tagliato a vista: ellissi da CSS o puntini scritti.
const tagliati = (page) => page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('.dash-bubble-filo *')) {
    const cs = getComputedStyle(el);
    const txt = (el.innerText || '').trim();
    if (!txt || el.offsetParent === null) continue;
    const clipW = el.scrollWidth > el.clientWidth + 1 && cs.overflow !== 'visible' && cs.overflowX !== 'visible';
    const clipH = el.scrollHeight > el.clientHeight + 1 && (cs.overflow === 'hidden' || cs.overflowY === 'hidden');
    const kids = [...el.children].some((c) => (c.innerText || '').trim() === txt);
    if ((clipW || clipH || /…/.test(txt)) && !kids) out.push({ cls: el.className, txt: txt.slice(0, 400), title: el.title || '', clipW, clipH });
  }
  return out;
});
const testoBolla = (page) => page.locator('.dash-bubble-filo').last().innerText();

async function esplora(app, dir, nome, spiegazione, giri) {
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'conservativo');
  const comando = `mkdir -p "${join(dir, ...giri)}"`;
  await modelloFinto(app, [
    { text: 'Creo la cartella.', toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando, spiegazione }) }] },
    { text: 'Aspetto il tuo OK.' },
    { text: 'Fatto.' },
  ]);
  await chiedi(page, `crea la cartella ${nome}`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-prima.png`, fullPage: true });
  const prima = await testoBolla(page);
  console.log(`[${nome}] comando ${comando.length} car., spiegazione ${spiegazione.length} car.`);
  console.log(`[${nome}] PRIMA testo bolla:\n${prima}`);
  console.log(`[${nome}] PRIMA tagliati:`, JSON.stringify(await tagliati(page), null, 1));
  console.log(`[${nome}] PRIMA spiegazione intera visibile: ${prima.replace(/\s+/g, ' ').includes(spiegazione)}; comando intero visibile: ${prima.replace(/\s+/g, '').includes(comando.replace(/\s+/g, ''))}`);
  // Apro il diario se c'è una testa chiusa.
  const teste = page.locator('.dash-bubble-filo .dash-activity-head');
  for (let i = 0; i < await teste.count(); i++) { if (await teste.nth(i).isVisible()) await teste.nth(i).click(); }
  await page.waitForTimeout(600);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-prima-diario.png`, fullPage: true });
  console.log(`[${nome}] PRIMA diario aperto testo bolla:\n${await testoBolla(page)}`);
  console.log(`[${nome}] PRIMA diario tagliati:`, JSON.stringify(await tagliati(page), null, 1));

  const bottone = page.locator('.dash-bubble-filo .dash-action-btn').first();
  console.log(`[${nome}] bottone title: ${await bottone.getAttribute('title')}`);
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
  const pop = await confirmText(page);
  console.log(`[${nome}] POPUP:\n${pop}`);
  console.log(`[${nome}] POPUP spiegazione intera: ${pop.replace(/\s+/g, ' ').includes(spiegazione)}; comando intero: ${pop.replace(/\s+/g, '').includes(comando.replace(/\s+/g, ''))}`);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-popup.png` });
  if (await page.locator(`${CONFIRM_HOST} input`).count()) await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-dopo.png`, fullPage: true });
  const bolle = await page.locator('.dash-bubble-filo').allInnerTexts();
  console.log(`[${nome}] DOPO bolle:\n${bolle.join('\n=====\n')}`);
  console.log(`[${nome}] DOPO tagliati:`, JSON.stringify(await tagliati(page), null, 1));
  const tutto = bolle.join('\n');
  console.log(`[${nome}] DOPO spiegazione intera: ${tutto.replace(/\s+/g, ' ').includes(spiegazione)}; comando intero: ${tutto.replace(/\s+/g, '').includes(comando.replace(/\s+/g, ''))}`);
  const teste2 = page.locator('.dash-bubble-filo .dash-activity-head');
  for (let i = 0; i < await teste2.count(); i++) { if (await teste2.nth(i).isVisible()) await teste2.nth(i).click(); }
  await page.waitForTimeout(600);
  const segs = page.locator('.dash-bubble-filo .dash-activity-seg-head');
  for (let i = 0; i < await segs.count(); i++) {
    if (await segs.nth(i).isVisible()) {
      console.log(`[${nome}] seg head ${i}: "${await segs.nth(i).innerText()}" title="${await segs.nth(i).getAttribute('title')}"`);
    }
  }
  await page.screenshot({ path: `tests/.shots/2935-${nome}-dopo-diario.png`, fullPage: true });
  console.log(`[${nome}] DOPO diario bolle:\n${(await page.locator('.dash-bubble-filo').allInnerTexts()).join('\n=====\n')}`);
  console.log(`[${nome}] DOPO diario tagliati:`, JSON.stringify(await tagliati(page), null, 1));

  // Chat riaperta.
  const chats = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)));
  const chat = chats.find((c) => c.messages.some((m) => m.text === `crea la cartella ${nome}`));
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), chat.id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(chat.id)}`);
  await expect(page.locator('.dash-bubble-filo').first()).toBeVisible({ timeout: 8_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-riaperta.png`, fullPage: true });
  console.log(`[${nome}] RIAPERTA bolle:\n${(await page.locator('.dash-bubble-filo').allInnerTexts()).join('\n=====\n')}`);
  const teste3 = page.locator('.dash-bubble-filo .dash-activity-head');
  for (let i = 0; i < await teste3.count(); i++) { if (await teste3.nth(i).isVisible()) await teste3.nth(i).click(); }
  await page.waitForTimeout(600);
  await page.screenshot({ path: `tests/.shots/2935-${nome}-riaperta-diario.png`, fullPage: true });
  const riap = (await page.locator('.dash-bubble-filo').allInnerTexts()).join('\n=====\n');
  console.log(`[${nome}] RIAPERTA diario:\n${riap}`);
  console.log(`[${nome}] RIAPERTA tagliati:`, JSON.stringify(await tagliati(page), null, 1));
  console.log(`[${nome}] RIAPERTA spiegazione intera: ${riap.replace(/\s+/g, ' ').includes(spiegazione)}; comando intero: ${riap.replace(/\s+/g, '').includes(comando.replace(/\s+/g, ''))}`);
}

test('esplora: spiegazione e comando di misura normale', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('v2935-');
  try {
    await esplora(app, dir, 'normale',
      'Creo nella cartella temporanea una sottocartella chiamata «archivio fotografie vacanze estate» dove potrai spostare le foto del viaggio, senza toccare nient\'altro.',
      ['archivio-fotografie-vacanze-estate-duemilaventisei-montagna-e-mare']);
  } finally { await ripristina(app); togliCartella(dir); }
});

test('esplora: spiegazione e comando lunghi', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('v2935-');
  try {
    await esplora(app, dir, 'lungo',
      'Creo una struttura di cartelle annidate per organizzare i documenti del progetto: prima la cartella principale dei clienti, poi dentro quella dell\'anno in corso, poi quella del trimestre e infine quella delle fatture emesse, così ogni fattura avrà il suo posto preciso. Non cancello e non sposto niente di quello che c\'è già: aggiungo solo cartelle vuote che prima non esistevano.',
      ['clienti-principali-della-ditta-individuale', 'anno-duemilaventisei-esercizio-fiscale', 'trimestre-quarto-ottobre-novembre-dicembre', 'fatture-emesse-e-ricevute-con-note-di-credito', 'documenti-da-archiviare-entro-fine-mese-corrente', 'copie-di-sicurezza']);
  } finally { await ripristina(app); togliCartella(dir); }
});
