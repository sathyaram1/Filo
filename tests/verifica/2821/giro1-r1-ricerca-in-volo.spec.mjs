// Verifica #2821, giro 1: una ricerca ancora in volo quando si sceglie un risultato riarma il «seguire» e la pausa,
// scadendo, porta il centro altrove e chiude i «risali» cominciati dopo la scelta.

import { test, expect } from '../../fixtures/electron.mjs';
import { campoRicerca } from '../../helpers/tastiHome.mjs';

const homePagina = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const g = globalThis.SN_CONTATORI.giornoDi(Date.now());
  const out = {};
  for (const [k, ora] of Object.entries(s.ore || {})) {
    if (!k.startsWith(`${g}T`) || !ora.homePagina) continue;
    for (const [m, conti] of Object.entries(ora.homePagina)) {
      for (const [chiave, n] of Object.entries(conti || {})) (out[m] = out[m] || {})[chiave] = ((out[m] || {})[chiave] || 0) + n;
    }
  }
  return out;
});

async function semina(app, chats) {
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
}

test('r1 scelto un risultato mentre l’ultima battuta cerca ancora, i «risali» dopo restano una serie aperta', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const chats = [];
  for (let i = 0; i < 200; i++) {
    chats.push({ id: `c${i}`, ts: new Date(Date.now() - (200 - i) * 3600000).toISOString(), text: i === 150 ? 'come cacciano le orche?' : `domanda numero ${i}` });
  }
  await semina(app, chats);
  const PAUSA = 3000;
  await app.evaluate((_e, ms) => globalThis.SN_STORAGE.updateSettings({ ricercaFilo: { pausaMs: ms } }), PAUSA);
  const page = await openTab('filo://newtab/');
  const campo = await campoRicerca(page);
  await campo.fill('orch');
  const msg = page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'come cacciano le orche?' });
  await expect(msg).toBeVisible({ timeout: 8_000 });

  // Si aggiunge una lettera e si clicca subito il risultato già in vista, prima che la ricerca nuova torni.
  const battuta = await page.evaluate(() => {
    const c = document.querySelector('#cercaInput');
    c.value = 'orche';
    c.dispatchEvent(new Event('input', { bubbles: true }));
    const t = Date.now();
    [...document.querySelectorAll('#cercaRisultati .dash-cerca-msg')].find((b) => b.textContent.includes('come cacciano le orche?')).click();
    return t;
  });

  const risali = page.locator('.dash-risali-btn');
  for (let i = 0; i < 2; i++) {
    await expect(risali).toHaveText('risali il filo', { timeout: 8_000 });
    await expect(risali).toBeEnabled();
    await page.evaluate(() => document.querySelector('.dash-risali-btn').click());
    await expect(risali).toBeEnabled({ timeout: 8_000 });
  }
  await page.waitForTimeout(Math.max(0, battuta + PAUSA + 1000 - Date.now()));
  expect((await homePagina(app)).risali || {}, 'nessuna serie chiusa da sola dopo la scelta').toEqual({});
});
