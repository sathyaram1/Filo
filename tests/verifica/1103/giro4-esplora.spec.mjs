// Esplorazione del giro 4 (#1103): righe insolite in diretta e riaperte, chat vecchie, Mazzi riaperti.
import { test, expect } from '../../fixtures/electron.mjs';
import { chiedi, home, modelloFinto, ripristina } from '../../helpers/chatFinta.mjs';
import { giriMazzi } from '../../helpers/mazziFinti.mjs';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';

const righe = (page, dove = '') => page.locator(`${dove} .dash-activity-row-icon`).evaluateAll((els) => els.map((e) => {
  const r = e.getBoundingClientRect();
  const t = e.nextElementSibling ? e.nextElementSibling.getBoundingClientRect() : null;
  return {
    icona: e.dataset.icona, svg: !!e.querySelector('svg'), testoIcona: e.textContent.trim(), vis: r.width > 0,
    dy: t ? Math.round((r.top + r.height / 2) - (t.top + Math.min(t.height, 17) / 2)) : null,
    riga: (e.parentElement.innerText || '').replace(/\s+/g, ' ').slice(0, 120), colore: getComputedStyle(e).color,
  };
}));
const chat = (app, testo) => app.evaluate((_e, t) => globalThis.SN_FILO_CHATS.list()
  .then((l) => l.find((c) => c.messages.some((m) => m.text === t)) || null), testo);
async function riapri(app, page, id, testo) {
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
  await expect(page.locator('.dash-bubble-user', { hasText: testo })).toBeVisible({ timeout: 8_000 });
}
async function foto(page, nome) {
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => window.SN_PAGE_BOOTSTRAP.applyTheme(t), tema);
    await page.screenshot({ path: `tests/.shots/g4-${nome}-${tema}.png` });
  }
}

test('righe insolite, in diretta e riaperte', async ({ app }) => {
  test.setTimeout(120_000);
  const errori = [];
  await modelloFinto(app, [
    { toolCalls: [
      { id: 'a1', name: 'TIMER', arguments: '{"secondi":300,"etichetta":"<img src=x onerror=alert(1)> 🍝 pasta"}' },
      { id: 'a2', name: 'COMANDO_FINESTRA', arguments: '{"comando":"home"}' },
      { id: 'a3', name: 'CHIUDI_SCHEDE', arguments: '{"sito":"nonaperto.example"}' },
      { id: 'a4', name: 'CANCELLA_SVEGLIA', arguments: '{"id":"boh"}' },
    ] },
    { text: 'Fatto.' },
    { toolCalls: [
      { id: 'b1', name: 'SVUOTA_CACHE', arguments: '{}' },
      { id: 'b2', name: 'VOLUME', arguments: '{"livello":30}' },
      { id: 'b3', name: 'SCHEDE_CHIUSE', arguments: '{"cerca":"ricette"}' },
      { id: 'b4', name: 'LEGGI_IMPOSTAZIONI', arguments: '{"cerca":"tema"}' },
      { id: 'b5', name: 'IMPOSTA_PREFERENZA', arguments: '{"campo":"theme","valore":"dark"}' },
      { id: 'b6', name: 'SALVA_APPUNTO', arguments: '{"testo":"latte","contesto":"una spesa con un nome lunghissimo che va a capo per forza perché supera di molto la larghezza della bolla nella quale sta scritto, e poi continua ancora"}' },
    ] },
    { text: 'Ecco.' },
  ]);
  const page = await home(app);
  page.on('pageerror', (e) => errori.push(e.message));
  await chiedi(page, 'primo giro');
  await expect(page.locator('.dash-bubble-filo').last()).toContainText('Fatto.', { timeout: 20_000 });
  const apri = async () => {
    const b = page.locator('.dash-activity').last();
    await b.locator('.dash-activity-head').click();
    for (const h of await b.locator('.dash-activity-seg-head').all()) await h.click().catch(() => {});
    await page.waitForTimeout(900);
  };
  await apri();
  await foto(page, 'diretta1');
  console.log('DIRETTA1', JSON.stringify(await righe(page), null, 1));
  await chiedi(page, 'secondo giro');
  await expect.poll(async () => (await confirmText(page)) || (await page.locator('.dash-bubble-filo').last().innerText()), { timeout: 20_000 }).toMatch(/cache|Ecco/i);
  console.log('CONFERMA', await confirmText(page));
  await clickConfirm(page, 'ok').catch((e) => console.log('niente conferma', e.message.slice(0, 80)));
  await page.waitForTimeout(3000);
  await apri().catch(() => {});
  await foto(page, 'diretta2');
  console.log('DIRETTA2', JSON.stringify(await righe(page), null, 1));
  for (const t of ['primo giro']) {
    const c = await chat(app, t);
    await riapri(app, page, c.id, t);
    await page.waitForTimeout(500);
    await foto(page, 'riaperta');
    console.log('RIAPERTA', JSON.stringify(await righe(page), null, 1));
  }
  console.log('ERRORI', JSON.stringify(errori));
  await ripristina(app);
});

test('Mazzi riaperti', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await giriMazzi(app, [
    { toolCalls: [
      { name: 'imposta_budget', arguments: { euro: -5 } },
      { name: 'calcola_probabilita', arguments: { turno: 3, servono: { terre: 3 } } },
      { name: 'ordina_lista', arguments: { criterio: 'boh' } },
    ] },
    { text: 'Ecco fatto.' },
  ]);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await page.click('#newDeck');
  await page.fill('#chatInput', 'budget, probabilità, ordine');
  await page.press('#chatInput', 'Enter');
  await expect(page.locator('#colChat')).toContainText('Ecco fatto.', { timeout: 15_000 });
  await page.reload();
  await page.waitForTimeout(1500);
  const carta = page.locator('.dk-deck, .dk-card-deck, [data-deck]').first();
  if (await carta.isVisible().catch(() => false)) await carta.click();
  await page.waitForTimeout(1000);
  const b = page.locator('#colChat .dash-activity').last();
  await b.locator('.dash-activity-head').click();
  for (const h of await b.locator('.dash-activity-seg-head').all()) await h.click().catch(() => {});
  await page.waitForTimeout(900);
  await foto(page, 'mazzi');
  console.log('MAZZI', JSON.stringify(await righe(page, '#colChat'), null, 1));
});
