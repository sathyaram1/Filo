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

test('r1 dopo una risposta che cita una frase, vietato l\'audio la casella del lettore risponde ancora', async ({ app }) => {
  await trascrizioneFinta(app);
  const p = await apri(app, vocale());
  await trascrivi(p);
  await modelloFinto(app, [{ text: '{"text":"A 0:00 dice: Il muro della cucina è tre metri e quaranta."}' }, { text: '{"text":"Rallentato.","formatta":[{"op":"velocita","valore":0.5}]}' }]);
  await p.locator('#chiedi').fill('dove parla del muro?');
  await p.keyboard.press('Enter');
  await expect(p.locator('body')).toContainText('A 0:00 dice', { timeout: 20_000 });
  await p.evaluate(() => window.SN_LETTORE_PAGINA.fai.vieta());
  await expect(p.locator('#dati')).toContainText('non va ai modelli');
  await p.locator('.sn-sidebar-input textarea').fill('rallenta a metà');
  await p.keyboard.press('Enter');
  await expect.poll(() => p.evaluate(() => document.getElementById('suono').playbackRate), { timeout: 15_000 }).toBe(0.5);
});
