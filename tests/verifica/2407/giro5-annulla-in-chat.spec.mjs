// #2407 giro 5 — le frasi dell'Annulla in chat, che il riallineamento ha spostato: modalità e luminosità si rimettono.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina, modelloFinto, chiedi, rigaDellaChat } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('dalla riga della chat si rimettono la modalità e la luminosità di prima', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await app.evaluate(async () => {
    const pc = { modalita: 'bilanciata', luminosita: 80 };
    globalThis.__pcBat = pc;
    let giro = 0;
    globalThis.SN_BATTERIA_MAIN._perProve.usaComputer({
      nuclei: 4, pannello: null, adesso: () => Date.now(), davanti: async () => [],
      async luminosita(n) { const prima = pc.luminosita; if (n != null) pc.luminosita = n; return { ok: true, luminosita: pc.luminosita, prima }; },
      async misura() { giro += 1; return { ora: 1000 + giro * 10_000, gpu: false, luminosita: pc.luminosita, processi: [] }; },
      filo: () => ({ ora: 1000 + giro * 10_000, processi: [], schede: [] }),
      async modalita(m) { if (m) pc.modalita = m; return { ok: true, attuale: pc.modalita, disponibili: ['risparmio', 'bilanciata', 'prestazioni'], comandabile: true }; },
      async salute() { return null; },
      async chiudi() { return { ok: true, chiuso: true }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => ({ batteria: { livello: 60, inCarica: false, collegata: false } }));
    await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra();
  });
  const pc = () => app.evaluate(() => ({ ...globalThis.__pcBat }));
  const annulla = async (riga, frase) => {
    await riga.click({ button: 'right' });
    await expect(menuDi(page).voce(frase).first()).toBeVisible();
    await menuDi(page).voce(frase).first().click();
  };

  await modelloFinto(app, [
    { toolCalls: [{ id: 'm1', name: 'BATTERIA', arguments: '{"modalita":"risparmio"}' }] }, { text: 'Fatto.' },
  ]);
  await chiedi(page, 'metti il risparmio');
  await expect.poll(async () => (await pc()).modalita, { timeout: 15_000 }).toBe('risparmio');
  await annulla(await rigaDellaChat(page, /risparmio/i), 'Annulla · Rimetti bilanciata');
  await expect.poll(async () => (await pc()).modalita).toBe('bilanciata');

  await ripristina(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'l1', name: 'BATTERIA', arguments: '{"luminosita":"40"}' }] }, { text: 'Fatto.' },
  ]);
  await chiedi(page, 'abbassa lo schermo al 40%');
  await expect.poll(async () => (await pc()).luminosita, { timeout: 15_000 }).toBe(40);
  await annulla(await rigaDellaChat(page, /40%/), 'Annulla · Rimetti la luminosità al 80%');
  await expect.poll(async () => (await pc()).luminosita).toBe(80);
  await ripristina(app);
});
