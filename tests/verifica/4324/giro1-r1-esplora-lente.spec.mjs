import { test, expect } from '../../fixtures/electron.mjs';
import { mainFinto, domanda, fb, MANAGE, aspettaAvvio } from '../../helpers/gestioneMainFinto.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SHOT = 'tests/.shots/v4324';
const ora = Date.now();
const op = (testo) => ({ testo, pro: 'Costa poco.', contro: 'Ci vuole tempo.', azione: { tipo: 'riprendi', feedbackId: 'fb-813' } });
const DOM = [
  domanda(90, { titolo: 'Che colore per i pulsanti?', creataIl: ora, modificataIl: ora }),
  domanda(91, { titolo: 'Serve una scelta sul login', contesto: 'Come in D-83 si paga a parte.', creataIl: ora - 1e6, modificataIl: ora - 1e6 }),
  domanda(83, { titolo: 'Come si paga Filo?', stato: 'chiusa', contesto: 'Il canone può essere per persona.', opzioni: [op('Abbonamento annuale'), op('Una quota mensile fissa')],
    conversazione: [{ chi: 'owner', scelta: 1, testo: 'Meglio la quota, con uno sconto per gli studenti; la città è già coperta.', il: ora - 9e8 }], esito: { ok: true, scelta: 1 }, creataIl: ora - 1e9, modificataIl: ora - 9e8 }),
  domanda(183, { titolo: 'Centottantatré', creataIl: ora - 2e6, modificataIl: ora - 2e6 }),
  domanda(84, { titolo: 'Una già presa', stato: 'in_lavorazione' }),
];
const FBS = [
  fb({ _id: 'fb-813', seq: 813, name: 'La pratica delle domande' }),
  fb({ _id: 'fb-900', seq: 900, name: 'Zanzariera nel menu', text: 'La zanzariera non si chiude.', status: 'done', statusPublic: 'closed' }),
];

test('lente', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await mainFinto(app, { feedbacks: FBS, riferimenti: { 'fb-813': { num: '#813', priorita: 1 } }, domande: DOM });
  await app.evaluate(({ ipcMain }, vecchia) => {
    const sotto = ipcMain._invokeHandlers.get('filo:message');
    globalThis.__mandati = [];
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', async (e, m) => {
      if (m && /^domanda_/.test(m.type)) globalThis.__mandati.push(m);
      if (m && m.type === 'domanda_mostra') return m.id === 'D-5' ? { ok: true, domanda: vecchia, riferimenti: {} } : { ok: false, error: 'domanda sconosciuta' };
      if (m && m.type === 'ai_request') return { ok: false, error: 'niente' };
      return sotto(e, m);
    });
  }, domanda(5, { titolo: 'Vecchissima', stato: 'chiusa' }));
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  const app_ = (id) => page.locator(`.gp-app[data-id="${id}"]`);
  const stampa = async (nome) => {
    const s = await page.evaluate(() => ({
      titolo: document.getElementById('mgDomandeTitolo').textContent,
      stato: document.getElementById('mgDomandeStato').hidden ? '' : document.getElementById('mgDomandeStato').textContent,
      righe: [...document.querySelectorAll('#mgDomandeLista .mg-domanda')].map((r) => r.innerText.replace(/\n/g, ' | ')),
      aperta: (document.querySelector('#mgDomandaDettaglio .mg-dq') || { dataset: {} }).dataset.id,
      pannello: (document.querySelector('.mg-panel--active') || {}).id,
      casella: document.querySelector('#mgSearchInput').placeholder,
      fraFb: !document.getElementById('mgDomandeFraFeedback').hidden,
      msg: (document.getElementById('mgSearchMsg') || {}).textContent,
    }));
    console.log(nome, JSON.stringify(s, null, 1));
  };
  console.log('app', await page.locator('.gp-app').evaluateAll((l) => l.map((x) => x.dataset.id)));
  await page.screenshot({ path: `${SHOT}-0.png` });
  await app_('domande').click({ position: { x: 20, y: 12 } });
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-91"]').click();
  const ta = page.locator('#mgDomandaDettaglio textarea.mg-dq-testo').first();
  await ta.fill('la mia risposta a metà');
  await stampa('prima');
  await app_('cerca').click({ position: { x: 20, y: 12 } });
  const inp = page.locator('#mgSearchInput');
  await expect(inp).toBeFocused();
  await stampa('aperta');
  await page.screenshot({ path: `${SHOT}-1-aperta.png` });
  for (const q of ['D-83', 'd83', 'D 83', '83', 'abbonamento', 'ABONAMENTO', 'mensile', 'citta', 'studenti sconto', 'canone', 'a', 'domanda 83', 'd-5', 'zanzariera', '#813', 'D-83?', 'come si paga filo']) {
    await inp.fill(q);
    await page.waitForTimeout(450);
    await stampa(`«${q}»`);
    if (q === 'mensile' || q === 'D-83') await page.screenshot({ path: `${SHOT}-2-${q}.png` });
  }
  await inp.fill('mensile');
  const r83 = page.locator('#mgDomandeLista .mg-domanda[data-id="D-83"]');
  console.log('title', await r83.evaluate((x) => [x.title, ...[...x.querySelectorAll('[title]')].map((y) => y.title)]));
  await r83.click({ button: 'right' });
  console.log('menu', await menuDi(page).vociScritte());
  await menuDi(page).scegli('Copia domanda e risposta');
  console.log('appunti', await app.evaluate(({ clipboard }) => clipboard.readText()));
  await inp.fill('zanzariera');
  await page.screenshot({ path: `${SHOT}-3-vuota.png` });
  await page.locator('#mgDomandeFraFeedback').click();
  await expect(page.locator('#mgList .mg-item[data-id="fb-900"]')).toBeVisible({ timeout: 15000 });
  await stampa('fra feedback');
  await expect(inp).toHaveValue('zanzariera');
  await inp.press('Escape');
  await page.waitForTimeout(300);
  await stampa('esc1');
  await page.locator('#mgSearchInput').focus().catch(() => {});
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await stampa('esc2');
  console.log('bozza', await page.locator('#mgDomandaDettaglio textarea.mg-dq-testo').first().inputValue().catch(() => 'NIENTE'));
  // Dai Ricevuti la lente cerca fra i feedback.
  await app_('inbox').click({ position: { x: 20, y: 12 } });
  await app_('cerca').click({ position: { x: 20, y: 12 } });
  await stampa('dai ricevuti');
  await app_('domande').click({ position: { x: 20, y: 12 } });
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-91"]').click();
  console.log('bozza', await page.locator('#mgDomandaDettaglio textarea.mg-dq-testo').first().inputValue());
  // Rispondere da dentro la ricerca.
  await app_('cerca').click({ position: { x: 20, y: 12 } });
  await inp.fill('pulsanti');
  await stampa('pulsanti');
  await page.screenshot({ path: `${SHOT}-4-aperta.png` });
  await page.locator('#mgDomandaDettaglio textarea.mg-dq-testo').first().fill('rispondo da qui');
  await inp.fill('pulsante');
  await inp.fill('login');
  await inp.fill('pulsanti');
  console.log('bozza 90', await page.locator('#mgDomandaDettaglio textarea.mg-dq-testo').first().inputValue());
  console.log('mandati', JSON.stringify(await app.evaluate(() => globalThis.__mandati)));
  console.log('pulsanti dettaglio', await page.locator('#mgDomandaDettaglio button').allInnerTexts());
});
