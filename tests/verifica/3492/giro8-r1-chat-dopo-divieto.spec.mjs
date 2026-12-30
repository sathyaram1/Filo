// Verifica #3492 giro 8, rilievo 1: messo il divieto su un audio il cui testo sta già nella chat della home, le domande
// che non lo riguardano hanno ancora risposta, e il testo vietato non parte con loro.
import { test, expect } from '../../fixtures/electron.mjs';
import { modelloFinto, home, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { apri, trascrizioneFinta, trascrivi, vocale } from './lettore.mjs';

test('r1 col testo di un audio già nella chat, vietarlo non blocca le altre domande', async ({ app, openTab }) => {
  await trascrizioneFinta(app);
  const p = await apri(app, vocale());
  await trascrivi(p);
  const titolo = await p.evaluate(() => {
    const dt = new DataTransfer();
    document.getElementById('titolo').dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
    return dt.getData('text/plain');
  });
  await modelloFinto(app, [{ text: 'Parla di piastrelle.' }]);
  await openTab('filo://newtab/dashboard.html');
  const chat = await home(app);
  await chat.locator('#input').click();
  await chat.keyboard.insertText(`${titolo}\ndi cosa parla?`);
  await chat.keyboard.press('Enter');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Parla di piastrelle' })).toBeVisible({ timeout: 20_000 });
  await p.evaluate(() => window.SN_LETTORE_PAGINA.fai.vieta());
  await expect(p.locator('#dati')).toContainText('non va ai modelli');
  await modelloFinto(app, [{ text: 'A Tokyo sono le nove.' }]);
  await chiedi(chat, 'che ore sono a Tokyo?');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'A Tokyo sono le nove' })).toBeVisible({ timeout: 20_000 });
  expect(JSON.stringify(await chiamateAlModello(app))).not.toContain('tre metri e quaranta');
});
