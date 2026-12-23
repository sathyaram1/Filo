// Esplorazione del giro 1 di #1103: le icone del blocco di attività, in diretta, riaperte e nei Mazzi.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { giriMazzi } from '../../helpers/mazziFinti.mjs';

const EMOJI = /[\p{Extended_Pictographic}•⚙]/u;
const righe = (page, sel) => page.locator(`${sel} .dash-activity-row, ${sel} .dash-bubble-note`).evaluateAll((els) => els.map((e) => {
  const i = e.querySelector('.dash-activity-row-icon');
  const r = i && i.querySelector('svg') && i.querySelector('svg').getBoundingClientRect();
  const t = e.querySelector('.dash-activity-row-icon + span');
  const tr = t && t.getBoundingClientRect();
  return { testo: e.textContent.trim(), icona: i && i.dataset.icona, w: r && r.width, h: r && r.height, dy: r && tr ? Math.round((r.top + r.height / 2) - (tr.top + Math.min(tr.height, 20) / 2)) : null, ht: tr && tr.height };
}));

test('home: molte azioni, in diretta e riaperte', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: false } }));
  const t = (name, args = {}) => ({ id: `x${name}${JSON.stringify(args).length}`, name, arguments: JSON.stringify(args) });
  await modelloFinto(app, [
    { toolCalls: [
      t('TIMER', { secondi: 300, etichetta: 'Pasta con le verdure e un nome lunghissimo che va a capo di sicuro perché non finisce mai e continua ancora per un bel pezzo' }),
      t('SVEGLIA', { orario: '07:30', etichetta: 'Scuola' }),
      t('SALVA_APPUNTO', { testo: 'comprare il latte', contesto: 'spesa' }),
      t('LEGGI_IMPOSTAZIONI', {}), t('LEGGI_MEMORIA', {}), t('CERCA_CHAT', { query: 'orche' }),
      t('IMPOSTA_PREFERENZA', { chiave: 'theme', valore: 'dark' }), t('LEGGI_TRASPARENZA', {}),
      t('LEGGI_DOCUMENTO', { id: 'non-esiste' }), t('ESEGUI_COMANDO', { comando: 'ls', spiegazione: 'Elenco i file' }),
    ] },
    { text: 'Fatto tutto.' },
  ]);
  await chiedi(page, 'fai un sacco di cose');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto tutto.' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  const blocco = page.locator('.dash-activity').last();
  await blocco.locator('.dash-activity-head').click();
  for (const h of await blocco.locator('.dash-activity-seg-head').all()) await h.click().catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'tests/.shots/v1103-home-diretta.png' });
  const vive = await righe(page, '#thread, .dash-activity');
  console.log('VIVE', JSON.stringify(vive, null, 1));
  const chat = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.find((c) => c.messages.some((m) => m.text === 'fai un sacco di cose'))));
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), chat.id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(chat.id)}`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto tutto.' })).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/.shots/v1103-home-riaperta.png' });
  const ria = await page.locator('.dash-bubble-filo').last().evaluate((e) => e.outerHTML.replace(/<svg[\s\S]*?<\/svg>/g, '<svg/>'));
  console.log('RIAPERTA', ria);
  await ripristina(app);
  for (const r of vive) expect(r.testo).not.toMatch(EMOJI);
});

test('Mazzi: uno strumento che fallisce', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await giriMazzi(app, [
    { toolCalls: [
      { name: 'imposta_budget', arguments: { euro: 'boh' } },
      { name: 'ordina_lista', arguments: { ordine: 'colore' } },
      { name: 'imposta_budget', arguments: { euro: 50 } },
    ] },
    { text: 'Finito.' },
  ]);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await page.click('#newDeck');
  await expect(page.locator('#screenBuilder')).toBeVisible();
  await page.fill('#chatInput', 'budget boh');
  await page.press('#chatInput', 'Enter');
  await expect(page.locator('#colChat')).toContainText('Finito.', { timeout: 15_000 });
  const blocco = page.locator('#colChat .dash-activity').last();
  await blocco.locator('.dash-activity-head').click();
  for (const h of await blocco.locator('.dash-activity-seg-head').all()) await h.click().catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'tests/.shots/v1103-mazzi-fallita.png' });
  console.log('MAZZI', JSON.stringify(await righe(page, '#colChat'), null, 1));
});
