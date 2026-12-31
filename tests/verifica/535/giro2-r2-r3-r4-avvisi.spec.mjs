// #535 giro 2 — un avviso mai comparso non conta come ignorato (r2), un tipo di avviso lo si spegne anche a mano (r3),
// l'interruttore dice quanto costa (r4).
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { modello, gmailDietro } from '../../helpers/postaInChat.mjs';

const chiama = (name, args) => ({ name, arguments: JSON.stringify(args) });
const mail = (n) => ({
  id: `n${n}`, da: `Mittente ${n}`, indirizzo: `m${n}@x.it`, oggetto: `Oggetto ${n}`, nuovo: true,
  data: `dom 4 ott 2026, 08:${String(n).padStart(2, '0')}`, breve: '08:00', testo: `Testo ${n}.`,
});
const posta = (page, cosa, altro = {}) => page.evaluate((m) => chrome.runtime.sendMessage({ type: globalThis.SN_MSG.MSG.POSTA, ...m }), { cosa, ...altro });
const carta = (page, testo) => page.locator('.dash-carta[data-chiave^="posta:"]', { hasText: testo });

async function giro(app, shell, openTab, testServer, classi) {
  await modello(app, [{ text: 'ok' }]);
  const per = classi.map((classe, i) => [`Testo ${i + 1}.`, [chiama('posta_letta', { riassunto: `R${i + 1}`, fatti: [] }), chiama('avvisa', { cosa: `Avviso numero ${i + 1}`, classe })]]);
  await app.evaluate((_e, per) => {
    globalThis.__adesso = Date.parse('2026-10-04T12:00:00');
    globalThis.SN_POSTA_GIRO_MAIN.imposta({
      adesso: () => globalThis.__adesso, attendi: async () => {},
      chiama: async ({ messages }) => ({ text: '', toolCalls: per.find(([k]) => messages[1].content.includes(k))[1] }),
    });
  }, per);
  const { page } = await gmailDietro(app, shell, openTab, testServer, { posta: classi.map((_c, i) => mail(i + 1)).reverse() });
  await app.evaluate(async () => { await globalThis.SN_POSTA_GIRO_MAIN.controlla(); await globalThis.SN_POSTA_GIRO_MAIN.finito(); });
  await expect(carta(page, `Avviso numero ${classi.length}`)).toBeVisible({ timeout: 15_000 });
  return page;
}

test('r2 cinque avvisi di pagamento mai comparsi in home non spengono gli avvisi di pagamento', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  const page = await giro(app, shell, openTab, testServer, [...Array(5).fill('pagamento'), ...Array(5).fill('personale')]);
  await expect(carta(page, 'Altri 5 avvisi')).toBeVisible();
  await expect(carta(page, /Avviso numero [1-5]\b/)).toHaveCount(0);
  await app.evaluate(() => { globalThis.__adesso += 8 * 86400e3; });
  expect((await posta(page, 'home')).zittite.map((z) => z.classe)).not.toContain('pagamento');
});

test('r3 il tasto destro su un avviso permette di non riceverne più di quel tipo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  const page = await giro(app, shell, openTab, testServer, ['promozione']);
  await carta(page, 'Avviso numero 1').click({ button: 'right', position: { x: 30, y: 12 } });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await page.screenshot({ path: join(process.cwd(), 'tests', '.shots', 'giro2-r3-menu.png') });
  await expect(menu.voce('Chiudi l’avviso')).toHaveCount(1);
  await expect(menu.voce(/promozioni/i)).toHaveCount(1);
});

test('r4 accanto all\'interruttore si legge quanto costa', async ({ openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  const riga = pref.locator('#sec-posta .sn-toggle-row', { has: pref.locator('#postaSottofondo') });
  await expect(riga).toContainText(/\$\s*al mese/);
});
