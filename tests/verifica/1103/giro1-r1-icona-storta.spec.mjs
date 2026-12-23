// Giro 1 di #1103, rilievo 1: accanto a un bottone la riga si allunga e l'icona resta in cima, più su della sua scritta.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

// Quanto il centro dell'icona sta sopra (negativo) o sotto il centro della prima riga di testo.
const scarto = (riga) => riga.evaluate((el) => {
  const ic = el.querySelector('.dash-activity-row-icon').getBoundingClientRect();
  const r = document.createRange();
  r.selectNodeContents(el.querySelector('.dash-activity-row-icon + span').firstChild);
  const t = r.getClientRects()[0];
  return (ic.top + ic.height / 2) - (t.top + t.height / 2);
});

test('r1 la chat riaperta tiene l\'icona all\'altezza della scritta anche accanto al bottone dell\'appunto', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [
    { text: 'Segnato.', toolCalls: [{ id: 'a1', name: 'SALVA_APPUNTO', arguments: '{"testo":"comprare il latte","contesto":"spesa"}' }] },
    { text: 'Segnato.' },
  ]);
  await chiedi(page, 'segna il latte');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Segnato.' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  const chat = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.find((c) => c.messages.some((m) => m.text === 'segna il latte'))));
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), chat.id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(chat.id)}`);
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Segnato.' });
  const riga = bolla.locator('.dash-activity-row', { hasText: 'Appunto salvato' });
  await expect(riga).toBeVisible({ timeout: 8_000 });
  await bolla.screenshot({ path: 'tests/.shots/v1103-icona-storta.png' });
  const d = await scarto(riga);
  console.log('scarto', d);
  await ripristina(app);
  expect(Math.abs(d), `l'icona sta ${d} px dalla sua scritta`).toBeLessThanOrEqual(2);
});
