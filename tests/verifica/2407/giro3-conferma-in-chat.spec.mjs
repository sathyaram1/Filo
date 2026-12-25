// #2407 giro 3 — l'elenco delle azioni che aprono da sole il riquadro, dopo il riallineamento: la batteria c'è ancora.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';

test('chiudere un programma dalla chat apre da sé il riquadro, il sì lo chiude', async ({ app }) => {
  const page = await home(app);
  await app.evaluate(async () => {
    globalThis.__chiusi = [];
    let giro = 0;
    const M = globalThis.SN_BATTERIA_MAIN;
    M._perProve.usaComputer({
      nuclei: 4, pannello: null, adesso: () => Date.now(), davanti: async () => [],
      async luminosita(n) { return { ok: true, luminosita: n }; },
      async misura() {
        giro += 1;
        return { ora: 1000 + giro * 10_000, gpu: false, luminosita: 70, processi: globalThis.__chiusi.length ? [] : [{ pid: 1, padre: 0, nome: 'ms-teams', cpuS: giro * 9, gpuS: 0, memoriaMB: 420, nato: Date.now() - 9e6, app: { chiave: 'ms-teams', nome: 'Microsoft Teams', chiudi: 'ms-teams' }, icona: null, finestre: [] }] };
      },
      filo: () => ({ ora: 1000 + giro * 10_000, processi: [], schede: [] }),
      async modalita() { return { ok: true, attuale: 'bilanciata', disponibili: ['risparmio', 'bilanciata'], comandabile: true }; },
      async salute() { return null; },
      async chiudi(n) { globalThis.__chiusi.push(n); return { ok: true, chiuso: true }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => ({ batteria: { livello: 60, inCarica: false, collegata: false } }));
    await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra();
    await globalThis.SN_STORAGE.updateSettings({ autonomia: 'conservativo' });
  });
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'BATTERIA', arguments: '{"chiudi":"teams"}' }] }, { text: 'Ecco.' }]);
  await chiedi(page, 'chiudi teams');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Microsoft Teams');
  expect(await app.evaluate(() => globalThis.__chiusi.length)).toBe(0);
  await clickConfirm(page, 'ok');
  await expect.poll(() => app.evaluate(() => globalThis.__chiusi.length), { timeout: 10_000 }).toBe(1);
  await ripristina(app);
});
