// Verifica #2821.1, giro 1: un risultato scelto subito dopo l'ultima lettera resta al centro anche quando l'elenco si
// ridisegna dopo. I due casi senza numero sono la porta della segnalazione (verdi); r1 è il puntatore fermo sull'elenco.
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
  // Ogni punto del filo dove il centro va, da qui in poi.
  await page.evaluate(() => {
    window.__vai = [];
    const C = window.SN_DASH_CODA;
    const o = C.vaiA;
    C.vaiA = (a) => { window.__vai.push({ chat: a.chat, t: Date.now() }); return o(a); };
  });
  return { page, campo };
}

for (const via of ['clic', 'Invio']) {
  test(`scelto con ${via} subito dopo l'ultima lettera, il centro resta sul risultato scelto`, async ({ app, openTab }) => {
    test.setTimeout(90_000);
    const { page } = await prepara(app, openTab);
    const voluto = via === 'clic' ? 'c150' : await page.evaluate(() => document.querySelector('#cercaRisultati .dash-cerca-voce')._risultato.chat);
    if (via === 'Invio') expect(voluto, 'il primo di «orch» non è fra i risultati di «orche»').toBe('c190');
    const t0 = await page.evaluate((v) => {
      const campo = document.querySelector('#cercaInput');
      campo.value = 'orche';
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      if (v === 'clic') [...document.querySelectorAll('#cercaRisultati .dash-cerca-msg')].find((b) => b.textContent.includes('come cacciano')).click();
      else campo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      window.__vai = [];
      return Date.now();
    }, via);
    await expect(page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'orchidee' })).toHaveCount(0, { timeout: 8_000 });
    await page.waitForTimeout(Math.max(0, t0 + PAUSA + 800 - Date.now()));
    const vai = await page.evaluate(() => window.__vai);
    expect(vai.filter((v) => v.chat !== voluto), 'il centro non va altrove dopo la scelta').toEqual([]);
  });
}

test('r1 scelto col clic, l\'elenco nuovo che compare sotto il puntatore fermo non sposta il centro', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const { page, campo } = await prepara(app, openTab);
  const sotto = page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'orchidee' });
  const box = await sotto.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(300);
  await campo.press('e');
  await page.mouse.down();
  await page.mouse.up();
  await page.evaluate(() => { window.__sceltaVai = window.__vai.length; });
  await expect(sotto).toHaveCount(0, { timeout: 8_000 });
  await page.waitForTimeout(1500);
  const { vai, da } = await page.evaluate(() => ({ vai: window.__vai, da: window.__sceltaVai }));
  expect(vai.slice(da).filter((v) => v.chat !== 'c190'), 'il centro resta su quello cliccato').toEqual([]);
});
