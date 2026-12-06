// Aiuto delle prove di #2821.1, giro 1: un filo con risultati che cambiano fra «orch» e «orche», e il registro dei
// punti dove il centro va.
import { expect } from '../../fixtures/electron.mjs';
import { campoRicerca } from '../../helpers/tastiHome.mjs';

export const PAUSA = 3000;
const TESTI = { 150: 'come cacciano le orche?', 160: 'orchestra stasera al teatro', 180: 'le orche e i delfini', 190: 'orchidee da annaffiare' };

export async function prepara(app, openTab) {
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
