// #781 — computer(usa) con la funzione accesa ma il componente che non c'è (nessun pacchetto per questo sistema): nessun
// riquadro, niente parte, e la risposta al modello dice cosa manca e dove si sistema.
import { test, expect } from './fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from './helpers/chatFinta.mjs';

const LAVORO = cartellaTemporanea('filo-usacomputer-assente-');
const ELENCO = join(LAVORO, 'pacchetti.json');
writeFileSync(ELENCO, JSON.stringify({ VERSIONE: '0.0.1-prova', BASE: 'http://127.0.0.1:9/', PACCHETTI: {} }));
process.env.FILO_ALTRE_APP_PACCHETTI = ELENCO;
test.afterAll(() => togliCartella(LAVORO));

test('accesa ma senza componente: nessun riquadro e la risposta dice che il componente non è pronto e dove si sistema', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { altreApp: { enabled: true } } }));
  await modelloFinto(app, [
    { toolCalls: [{ id: 'a1', name: 'computer', arguments: JSON.stringify({ azione: 'usa', finestra: 'Blocco note', gesto: 'clic', nome: 'Grassetto' }) }] },
    { text: 'Il componente non è pronto.' },
  ]);
  await page.evaluate(() => {
    window.__popup = [];
    const U = window.SN_CONFIRM_UI;
    const ok = U.confirm;
    const digita = U.confirmTyped;
    U.confirm = (o) => { window.__popup.push('ok'); return ok(o); };
    U.confirmTyped = (o) => { window.__popup.push('conferma'); return digita(o); };
  });
  await chiedi(page, 'metti in grassetto nel blocco note');
  let esito = '';
  await expect.poll(async () => {
    for (const giro of await chiamateAlModello(app)) {
      const m = giro.find((x) => x.role === 'tool' && x.tool_call_id === 'a1');
      if (m) { esito = String(m.content); return true; }
    }
    return false;
  }, { timeout: 20_000 }).toBe(true);
  expect(esito).toContain('il componente per usare le altre applicazioni non è pronto');
  expect(esito).toContain('Preferenze');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Il componente non è pronto.' })).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => window.__popup)).toEqual([]);
  expect(await page.locator('.dash-bubble-actions button.dash-action-btn-primary').count()).toBe(0);
});
