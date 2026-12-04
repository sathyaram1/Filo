// Verifica #1696, giro 1, rilievo 1: col caricatore attaccato e l'utente fermo davanti alla home, su Windows e Mac
// (nessun file della batteria) il livello che sale resta quello di quando l'utente si è fermato.
import { test, expect } from '../../fixtures/electron.mjs';

const NEWTAB = 'filo://newtab/';
const lettura = (livello) => ({
  batteria: { livello, inCarica: true, collegata: true },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: [] },
});

test.afterEach(async ({ app }) => {
  await app.evaluate(() => { const P = globalThis.SN_SISTEMA_MAIN._perProve; P.inattivita(); P.rada(); }).catch(() => {});
});

test('r1 in carica, utente fermo davanti alla home: il livello che sale si aggiorna senza toccare niente', async ({ app, openTab }) => {
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
  }, lettura(40));
  const page = await openTab(NEWTAB);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="batteria"]');
  await expect(voce).toHaveText('40%', { timeout: 10_000 });
  const giro = await app.evaluate(() => {
    const P = globalThis.SN_SISTEMA_MAIN._perProve;
    P.rada(2_000);
    P.inattivita('idle');
    return P.GIRO_MS;
  });
  await expect.poll(() => app.evaluate(() => globalThis.SN_SISTEMA_MAIN._perProve.attivo()), { timeout: giro * 3 }).toBe(false);
  await app.evaluate((_, l) => { globalThis.__sistemaFinto = l; }, lettura(75));
  await expect(voce).toHaveText('75%', { timeout: giro * 5 });
});
