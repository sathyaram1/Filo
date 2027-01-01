// #4308, giro 1 — «È tutto come prima» con un documento o una cartella che non sono tornati.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { windowsFinto, pc, giro, carta, dopo } from './finto.mjs';

const tasto = (casa, name) => carta(casa).getByRole('button', { name });

test('r3 due fogli di Excel, uno mai salvato: l’elenco lo dice, e dopo il foglio torna o la riga non dice «tutto»', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => {
    const g = globalThis.__pc;
    const due = { ...g.f('Excel', 11, 'Cartel2 - Excel'), h: 'h12' };
    g.finestre = [g.f('Excel', 11, 'Conti.xlsx - Excel'), due];
    g.recenti = ['C:\\Lavoro\\Conti.xlsx'];
    g.suChiudi = () => { g.finestre = [{ ...due, chiede: true }]; };
  });
  await giro(app);
  await tasto(casa, 'Riavvia adesso').click();
  await expect.soft(carta(casa).locator('.dash-carta-voce')).toContainText('senza documento');
  await tasto(casa, 'Chiudi e riavvia').click();
  await expect(carta(casa)).toContainText('Excel ti chiede se salvare');
  // L'utente lo salva da lì, con un nome: Windows lo mette fra i recenti.
  await app.evaluate(() => { const g = globalThis.__pc; g.recenti = ['C:\\Lavoro\\Bilancio.xlsx', ...g.recenti]; g.finestre = []; });
  await expect.poll(() => pc(app, 'riavvii')).toBe(1);
  await dopo(app);
  await expect(carta(casa)).toContainText('riavviato');
  const tornato = JSON.stringify(await pc(app, 'riaperti')).includes('Bilancio.xlsx');
  if (!tornato) await expect(carta(casa)).not.toContainText('È tutto come prima');
});

test('r3 una cartella che non si riapre: la riga non dice «tutto come prima» e non la conta fra le tornate', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => { globalThis.__pc.cartelle = ['E:\\Foto']; globalThis.SN_RIAVVIO_PC_MAIN.imposta({ apriCartella: async () => false }); });
  await giro(app);
  await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.chiedi());
  await expect.poll(() => pc(app, 'riavvii')).toBe(1);
  await app.evaluate(() => { globalThis.__pc.cartelle = []; });
  await dopo(app);
  await expect(carta(casa)).toContainText('riavviato');
  await expect.soft(carta(casa)).not.toContainText('È tutto come prima');
  await carta(casa).click({ position: { x: 10, y: 10 } });
  await expect(carta(casa).locator('.dash-carta-voce', { hasText: 'Foto' })).toHaveCount(0);
});
