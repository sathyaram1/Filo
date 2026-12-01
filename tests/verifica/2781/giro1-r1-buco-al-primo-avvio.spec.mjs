// #2781 giro 1, rilievo 1: alla prima apertura la griglia non deve avere buchi che l'utente non ha lasciato. Su un
// computer fisso senza Bluetooth (con rete e volume, senza batteria) le voci che ci sono stanno una dopo l'altra.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

const FISSO = { batteria: null, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: null, volume: { livello: 40, muto: false } };
const PORTATILE_SENZA_VOLUME = { batteria: { livello: 42, inCarica: false, collegata: false }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: ['Cuffie'] } };

const occupate = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-griglia .dash-altro-cella[data-cella]')]
  .filter((c) => [...c.querySelectorAll('.dash-altro-app')].some((x) => !x.hidden)).map((c) => Number(c.dataset.cella)));

for (const [nome, lettura, voce] of [['fisso senza Bluetooth', FISSO, 'volume'], ['portatile senza volume', PORTATILE_SENZA_VOLUME, 'batteria']]) {
  test(`r1 ${nome}: alla prima apertura le app stanno una dopo l'altra, senza buchi`, async ({ app }) => {
    await homeIntera(app);
    await app.evaluate(async (_, l) => { globalThis.__sistemaFinto = l; await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto); }, lettura);
    const page = await home(app);
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator(`#altro .dash-sis-voce[data-voce="${voce}"]`)).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: `${SHOTS}/v2781-r1-${voce}.png` });
    const celle = await occupate(page);
    expect(celle, `celle occupate: ${celle.join(', ')}`).toEqual(celle.map((_, i) => i));
  });
}
