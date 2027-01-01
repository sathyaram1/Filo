// Giro 4: il nome del programma da togliere, dove si dà il sì e dentro il messaggio. Comandi di Windows finti.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { confirmText } from '../../helpers/confirm.mjs';

async function togliOpera(app, nome) {
  await homeIntera(app);
  await app.evaluate(async (_e, nome) => {
    const GB = 1024 ** 3;
    const programma = (id, n) => ({ id, nome: n, chiave: id, ramo: 'HKLM', dove: `C:\\Program Files\\${id}`, icona: '', togli: `"C:\\Program Files\\${id}\\unins000.exe"`, quieto: '', dati: false });
    globalThis.SN_SALUTE_MAIN.imposta({
      fermo: () => 600, processi: async () => [], programmi: async () => [], avvii: async () => [],
      disco: async () => ({ liberi: 90 * GB, totali: 476 * GB }),
      leggi: async () => ({ quando: Date.now(), disco: { liberi: 90 * GB, totali: 476 * GB }, file: [], avvii: [], programmi: [], installati: [programma('p-opera', nome), programma('p-word', 'Word')], uso: [] }),
      offerte: async () => ({ admin: true, altri: 0, predefinito: '', antivirus: { possibile: true, difesa: true, altri: [] }, video: [], pezzi: {}, nvidia: null, bios: null, windows: [], driver: [] }),
      dettagli: async (p) => p, avviato: () => 0, sveglio: () => () => {},
      poteri: async () => ({ ok: true, chiudi() {}, passo: async () => ({ ok: true, letto: true }) }),
    });
  }, nome);
  const casa = await home(app);
  const salute = (id, args) => ({ toolCalls: [{ id, name: 'computer', arguments: JSON.stringify({ azione: 'salute', ...args }) }] });
  await modelloFinto(app, [salute('a', { operazione: 'guarda', gruppo: 'programma', nome: 'Opera' }), { text: 'Guardato.' }, salute('b', { operazione: 'sistema' }), { text: 'Comincio.' }]);
  const scrivi = async (t) => { await casa.locator('#input').fill(t); await casa.locator('#input').press('Enter'); };
  await scrivi('togli Opera');
  const p = casa.locator('.dash-bubble.dash-salute-proposta').last();
  await expect(p).toContainText('tolgo «Opera', { timeout: 15_000 });
  return { casa, p, scrivi };
}

test('r1: il sì scritto apre una conferma che dice quale programma si toglie', async ({ app }) => {
  const { casa, scrivi } = await togliOpera(app, 'Opera Stable');
  await scrivi('sì, toglilo');
  await expect.poll(() => confirmText(casa)).toMatch(/Sistemare il computer/);
  expect(await confirmText(casa)).toContain('Opera Stable');
});

test('r2: un indirizzo nel nome del programma resta testo, non diventa un link nel messaggio di Filo', async ({ app }) => {
  const { p } = await togliOpera(app, 'Opera https://esempio.example/paga');
  await expect(p.locator('a')).toHaveCount(0);
});
