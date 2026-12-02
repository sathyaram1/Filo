// #2796.1 giro 1 — il modello ripropone a ogni giro la modifica che aspetta già l'OK, ma non in copia esatta e sola:
// insieme a una lettura, o col valore scritto in un'altra forma. Il turno deve chiudersi presto, con una richiesta sola.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const proposta = (id, valore) => ({ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'aggiornamenti_automatici', valore }) });
const leggi = (id) => ({ id, name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify({ cerca: 'aggiornamenti' }) });

async function turno(app, giri) {
  const chat = await home(app);
  await modelloFinto(app, giri);
  await chiedi(chat, 'non aggiornarti da solo');
  await expect.poll(async () => (await chat.locator('.dash-bubble-filo').last().innerText().catch(() => '')).trim().length,
    { timeout: 90_000 }).toBeGreaterThan(0);
  await expect(chat.locator('#sendBtn')).toBeEnabled({ timeout: 90_000 });
  await chat.waitForTimeout(1500);
  const testo = await chat.locator('body').innerText();
  const chiamate = (await chiamateAlModello(app)).length;
  await ripristina(app);
  return { chiamate, testo, chat };
}

test('r1 la stessa proposta insieme alla stessa lettura a ogni giro: il turno si chiude, niente giri fino al tetto', async ({ app }) => {
  test.setTimeout(150_000);
  const r = await turno(app, [{ text: 'Controllo e ti chiedo conferma.', toolCalls: [leggi('l1'), proposta('c1', false)] }]);
  expect(r.testo, 'la bolla dice che si è fermato al tetto').not.toMatch(/Mi sono fermato dopo/);
  expect(r.chiamate, 'chiamate pagate al modello').toBeLessThanOrEqual(3);
});

test('r1 la stessa modifica col valore scritto in forme diverse: una richiesta sola in chat', async ({ app }) => {
  test.setTimeout(150_000);
  const forme = [false, 'false', 'spento', 'off'];
  const giri = Array.from({ length: 60 }, (_, i) => ({ text: 'Ti chiedo conferma.', toolCalls: [proposta(`b${i}`, forme[i % forme.length])] }));
  const r = await turno(app, giri);
  await r.chat.evaluate(() => { try { window.SN_CONFIRM_UI?._test?.click('cancel'); } catch (_) {} });
  await r.chat.waitForTimeout(500);
  expect(await r.chat.locator('.dash-action-btn-primary').count(), 'pulsanti della stessa modifica in chat').toBe(1);
  expect(r.chiamate, 'chiamate pagate al modello').toBeLessThanOrEqual(2);
});
