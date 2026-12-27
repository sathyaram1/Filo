// r3 la rete che manca, r5 il campo delle Preferenze, r7 l'autore perso nel carosello, r8 il tetto taciuto dei disegni.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { cerca, strumento, servizi, token, miniature, esiti, metti } from './servizi.mjs';

const fatto = (h, t) => expect(h.locator('.dash-bubble-filo', { hasText: t }).last()).toBeVisible({ timeout: 60_000 });

test('r3 senza rete la frase non dice che l\'immagine non esiste', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await home(app);
  await servizi(app, [{ text: 'x' }]);
  await metti(app, '__scelta', { name: 'web', args: { azione: 'immagini', query: 'lake', sfondo: 'metti' } });
  await metti(app, '__commonsGiu', true);
  const p = await openTab('filo://preferences/preferences.html');
  const campo = p.locator('#sfondoHomeParole');
  await campo.fill('un lago');
  await campo.press('Enter');
  await expect(p.locator('#sfondoHomeErrore')).toBeVisible({ timeout: 20_000 });
  expect(await p.locator('#sfondoHomeErrore').innerText()).not.toMatch(/nessuna immagine trovata/i);
});

test('r5 il testo scritto nel campo delle Preferenze resta dopo un ricaricamento', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await home(app);
  const p = await openTab('filo://preferences/preferences.html');
  const campo = p.locator('#sfondoHomeParole');
  await campo.fill('un lago di montagna all\'alba con la nebbia');
  await p.waitForTimeout(1500);
  await p.reload();
  await expect(campo).toHaveValue(/nebbia/, { timeout: 8000 });
});

test('r7 lo sfondo di adesso entra nel carosello con autore e licenza', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  await servizi(app, [cerca('natural landscape'), { text: 'Ecco un prato.' }]);
  await chiedi(h, 'metti uno sfondo naturalistico');
  await fatto(h, 'Ecco un prato.');
  const suo = await token(app);
  await miniature(h).nth(1).click({ button: 'right' });
  await expect(menuDi(h).principale).toBeVisible({ timeout: 8000 });
  await menuDi(h).scegli('Aggiungi al carosello');
  await expect.poll(() => app.evaluate(async () => ((await globalThis.SN_STORAGE.getSettings()).caroselloSfondo?.immagini || []).length)).toBe(2);
  const p = await openTab('filo://preferences/preferences.html');
  const voce = p.locator(`.sfondo-home-voce[data-src="${suo}"] img`);
  await expect(voce).toBeVisible({ timeout: 10_000 });
  expect(String(await voce.getAttribute('data-tip'))).toContain('CC BY-SA');
});

test('r8 «fammene altre sei»: chi ne riceve quattro lo sa', async ({ app }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  await servizi(app, [strumento('web', { azione: 'disegna', descrizione: 'un drago', sfondo: 'alternative', quante: 6 }), { text: 'Altre.' }]);
  await chiedi(h, 'disegnami sei draghi per lo sfondo');
  await fatto(h, 'Altre.');
  const detto = (await esiti(app)).slice(-1)[0];
  console.log('ESITO', detto);
  expect(detto).toMatch(/massim|al più|non più di|alla volta|\b6\b|sei /i);
});
