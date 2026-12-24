// #3396 giro 2, dopo il riallineamento: il segno [[chiesto]] / [[discusso]] che main ha aggiunto (#2371.1) deve
// arrivare a chi decide la segnalazione automatica anche quando la copia ripetuta della risposta viene tolta.
// Con un'azione nel turno la segnalazione è quella anonima: si vede dal suo avviso.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const lettura = { id: 'c0', name: 'CAPACITA_DETTAGLIO', arguments: '{"ids":["save-for-later"]}' };
const EVENTO = { id: 'e1', name: 'EVENTO_CALENDARIO', arguments: JSON.stringify({ titolo: 'Cena con Marco', data: '2027-03-05', ora: '21:00' }) };
const NO = 'Filo non può mandare messaggi WhatsApp al posto tuo: non è ancora supportato. Ti ho preparato il promemoria per la cena.';

async function turno(app, avvisi, frase, giri) {
  await app.evaluate(() => { globalThis.SN_FEEDBACK.submit = async () => ({ id: 'fb-1' }); });
  await modelloFinto(app, [{ text: '', toolCalls: [lettura] }, ...giri]);
  const page = await home(app);
  await chiedi(page, frase);
  await expect.poll(() => app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => ((l[0] || {}).messages || []).length)), { timeout: 20_000 }).toBe(2);
  const t = await page.locator('.dash-bubble-filo').first().textContent();
  expect(t.split('WhatsApp al posto tuo').length - 1, 'la risposta c\'è una volta').toBe(1);
  expect(t).not.toMatch(/chiesto\]|discusso\]/);
  return { testo: t, avviso: (await avvisi()).locator('.shell-notif.show', { hasText: 'segnalato a chi sviluppa Filo' }), page };
}

for (const [nome, frase, parte] of [
  ['chiesto', 'whatsapp a marco per la cena e promemoria alle 21', true],
  ['discusso', 'ha senso? manda un whatsapp a Marco o meglio la mail, tu che dici', false],
]) {
  const controlla = async ({ avviso, page }) => {
    if (parte) { await expect(avviso).toHaveCount(1, { timeout: 8_000 }); return; }
    await page.waitForTimeout(3_000);
    // Sul momento: un'attesa passerebbe quando l'avviso si chiude da sé.
    expect(await avviso.count()).toBe(0);
  };
  test(`controllo: [[${nome}]] senza ripetizione`, async ({ app, avvisi }) => {
    test.setTimeout(60_000);
    try { await controlla(await turno(app, avvisi, frase, [{ text: `${NO} [[${nome}]]`, toolCalls: [EVENTO] }, { text: 'Dimmi tu.' }])); } finally { await ripristina(app); }
  });
  test(`r1 [[${nome}]] scritto solo nella copia ripetuta`, async ({ app, avvisi }) => {
    test.setTimeout(60_000);
    try { await controlla(await turno(app, avvisi, frase, [{ text: NO, toolCalls: [EVENTO] }, { text: `${NO} [[${nome}]]` }])); } finally { await ripristina(app); }
  });
}

test('r1 la nota fra quadre seguita dal segno non si legge', async ({ app, avvisi }) => {
  test.setTimeout(60_000);
  try {
    const { testo } = await turno(app, avvisi, 'ha senso? manda un whatsapp a Marco o meglio la mail, tu che dici',
      [{ text: NO, toolCalls: [EVENTO] }, { text: 'Dimmi tu.\n\n[La risposta sopra resta quella: niente WhatsApp da Filo.] [[discusso]]' }]);
    expect(testo).not.toContain('La risposta sopra');
  } finally { await ripristina(app); }
});
