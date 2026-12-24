// #3396 giro 2, dopo il riallineamento: il segno [[chiesto]] / [[discusso]] che main ha aggiunto (#2371.1) deve
// arrivare a chi decide se proporre la segnalazione anche quando la copia ripetuta della risposta viene tolta.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const lettura = { id: 'c0', name: 'CAPACITA_DETTAGLIO', arguments: '{"ids":["save-for-later"]}' };
const EVENTO = { id: 'e1', name: 'EVENTO_CALENDARIO', arguments: JSON.stringify({ titolo: 'Cena con Marco', data: '2027-03-05', ora: '21:00' }) };
const NO = 'Filo non può mandare messaggi WhatsApp al posto tuo: non è ancora supportato. Ti ho preparato il promemoria per la cena.';

async function turno(app, frase, giri) {
  await app.evaluate(() => { globalThis.SN_FEEDBACK.submit = async () => ({ id: 'fb-1' }); });
  await modelloFinto(app, [{ text: '', toolCalls: [lettura] }, ...giri]);
  const page = await home(app);
  await chiedi(page, frase);
  await expect.poll(() => app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => ((l[0] || {}).messages || []).length)), { timeout: 20_000 }).toBe(2);
  await page.waitForTimeout(800);
  const t = await page.locator('.dash-bubble-filo').first().textContent();
  expect(t.split('WhatsApp al posto tuo').length - 1, 'la risposta c\'è una volta').toBe(1);
  expect(t).not.toMatch(/chiesto\]|discusso\]/);
  return page.locator('#thread, body').first().innerText();
}

for (const [nome, frase, segno, proposta] of [
  ['chiesto', 'whatsapp a marco per la cena e promemoria alle 21', '[[chiesto]]', true],
  ['discusso', 'ha senso? manda un whatsapp a Marco o meglio la mail, tu che dici', '[[discusso]]', false],
]) {
  const controlla = (t) => (proposta ? expect(t).toMatch(/segnalazion|feedback/i) : expect(t).not.toMatch(/segnalazion|feedback/i));
  test(`controllo: [[${nome}]] senza ripetizione`, async ({ app }) => {
    test.setTimeout(60_000);
    try { controlla(await turno(app, frase, [{ text: `${NO} ${segno}`, toolCalls: [EVENTO] }, { text: 'Dimmi tu.' }])); } finally { await ripristina(app); }
  });
  test(`r1 [[${nome}]] scritto solo nella copia ripetuta`, async ({ app }) => {
    test.setTimeout(60_000);
    try { controlla(await turno(app, frase, [{ text: NO, toolCalls: [EVENTO] }, { text: `${NO} ${segno}` }])); } finally { await ripristina(app); }
  });
}

test('r1 la nota fra quadre seguita dal segno non si legge', async ({ app }) => {
  test.setTimeout(60_000);
  try {
    const t = await turno(app, 'ha senso? manda un whatsapp a Marco o meglio la mail, tu che dici',
      [{ text: NO, toolCalls: [EVENTO] }, { text: 'Dimmi tu.\n\n[La risposta sopra resta quella: niente WhatsApp da Filo.] [[discusso]]' }]);
    expect(t).not.toContain('La risposta sopra');
  } finally { await ripristina(app); }
});
