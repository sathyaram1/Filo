// Verifica #2821.1, giro 2: cliccato un risultato subito dopo l'ultima lettera, un tremito del puntatore sul risultato
// cliccato non deve far contare come passaggio l'elenco nuovo che poi compare sotto di lui.
import { test, expect } from '../../fixtures/electron.mjs';
import { campoRicerca } from '../../helpers/tastiHome.mjs';

const PAUSA = 3000;
const TESTI = { 150: 'come cacciano le orche?', 160: 'orchestra stasera al teatro', 180: 'le orche e i delfini', 190: 'orchidee da annaffiare' };

async function prepara(app, openTab) {
  const chats = [];
  for (let i = 0; i < 200; i++) chats.push({ id: `c${i}`, ts: new Date(Date.now() - (200 - i) * 3600000).toISOString(), text: TESTI[i] || `domanda numero ${i}` });
  await app.evaluate(async (_e, lista) => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const ev = [];
    for (const c of lista) {
      ev.push(E.crea(E.TIPI.CHAT_APERTA, { chat: c.id }, { ts: c.ts, dispositivo: qui }));
      ev.push(E.crea(E.TIPI.MESSAGGIO, { chat: c.id, msg: { role: 'user', text: c.text } }, { ts: c.ts, dispositivo: qui, autore: 'utente' }));
      ev.push(E.crea(E.TIPI.CHAT_CHIUSA, { chat: c.id }, { ts: c.ts, dispositivo: qui }));
    }
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
  }, chats);
  await app.evaluate((_e, ms) => globalThis.SN_STORAGE.updateSettings({ ricercaFilo: { pausaMs: ms } }), PAUSA);
  const page = await openTab('filo://newtab/');
  const campo = await campoRicerca(page);
  await campo.fill('orch');
  await expect(page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'orchidee' })).toBeVisible({ timeout: 8_000 });
  await page.evaluate(() => {
    window.__vai = [];
    const C = window.SN_DASH_CODA;
    const o = C.vaiA;
    C.vaiA = (a) => { window.__vai.push({ chat: a.chat, t: Date.now() }); return o(a); };
  });
  return { page, campo };
}

test('r1 cliccato subito e poi un tremito di due pixel sul risultato cliccato, l\'elenco nuovo non sposta il centro', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const { page, campo } = await prepara(app, openTab);
  const sotto = page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'orchidee' });
  const box = await sotto.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.waitForTimeout(300);
  await campo.press('e');
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.move(x + 2, y + 1);
  await page.evaluate(() => { window.__sceltaVai = window.__vai.length; });
  await expect(sotto).toHaveCount(0, { timeout: 8_000 });
  await page.waitForTimeout(1500);
  const { vai, da } = await page.evaluate(() => ({ vai: window.__vai, da: window.__sceltaVai }));
  expect(vai.slice(da).filter((v) => v.chat !== 'c190'), 'il centro resta su quello cliccato').toEqual([]);
});

test('esplora: frecce premute subito dopo l\'ultima lettera, poi l\'elenco nuovo', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const { page } = await prepara(app, openTab);
  const t0 = await page.evaluate(() => {
    const campo = document.querySelector('#cercaInput');
    campo.value = 'orche';
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    campo.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    window.__vai = [];
    return Date.now();
  });
  await expect(page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'orchidee' })).toHaveCount(0, { timeout: 8_000 });
  await page.waitForTimeout(Math.max(0, t0 + PAUSA + 800 - Date.now()));
  console.log('FRECCE', JSON.stringify(await page.evaluate(() => window.__vai)));
});
