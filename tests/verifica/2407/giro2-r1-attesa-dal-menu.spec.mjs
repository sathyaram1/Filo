// Giro 2, rilievo 1: Chiudi dal tasto destro può durare parecchi secondi, e la riga deve dire che Filo ci sta lavorando.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test.beforeEach(async ({ app }) => {
  await app.evaluate(async () => {
    const pc = { rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 25, muto: false }, wifi: { acceso: true }, batteria: { livello: 62, inCarica: false, collegata: false } };
    const nato = Date.now() - 3 * 3_600_000;
    let giro = 0;
    globalThis.__lascia = null;
    const M = globalThis.SN_BATTERIA_MAIN;
    M._perProve.usaComputer({
      nuclei: 4,
      adesso: () => Date.now(),
      davanti: async () => null,
      async luminosita(n) { return { ok: true, luminosita: n }; },
      async misura() {
        giro += 1;
        return { ora: 1000 + giro * 10_000, gpu: false, luminosita: 70, processi: [{ pid: 100, padre: 0, nome: 'teams', cpuS: giro * 9, gpuS: 0, memoriaMB: 300, nato, app: { chiave: 'teams', nome: 'Microsoft Teams', chiudi: 'teams' }, icona: null, finestre: null }] };
      },
      filo: () => ({ ora: 1000 + giro * 10_000, processi: [], schede: [] }),
      sospendi: () => ({ ok: true }),
      async modalita() { return { ok: true, attuale: 'bilanciata', disponibili: ['risparmio', 'bilanciata'], comandabile: true }; },
      async salute() { return { piena: 41, progetto: 50, cicli: 312 }; },
      // Resta in sospeso finché la prova non lo lascia andare: è il programma lento a chiudersi.
      chiudi: () => new Promise((r) => { globalThis.__lascia = () => r({ ok: true, chiuso: true }); }),
    });
    M._perProve.usaModelloFinto(async () => '{"scelta": 0}');
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => pc);
    await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra();
  });
});

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    if (globalThis.__lascia) globalThis.__lascia();
    globalThis.SN_BATTERIA_MAIN._perProve.usaComputer(null);
    globalThis.SN_BATTERIA_MAIN._perProve.ripristina();
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
  }).catch(() => {});
});

test('r1 mentre un programma si chiude dal tasto destro la sua riga mostra l’attesa', async ({ app }) => {
  const page = await home(app);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="batteria"]');
  await expect(voce).toBeVisible({ timeout: 8000 });
  await voce.click();
  const teams = page.locator('#batteriaApp .dash-bat-riga', { hasText: 'Microsoft Teams' });
  await expect(teams).toBeVisible({ timeout: 15_000 });
  await teams.click({ button: 'right' });
  await menuDi(page).voce('Chiudi').first().click();
  await clickConfirm(page, 'ok');
  await expect.poll(() => app.evaluate(() => !!globalThis.__lascia)).toBe(true);
  // Qualunque segno va bene: la rotella delle altre app della colonna, o lo stato occupato.
  const occupata = () => teams.evaluate((r) => !!(r.matches('.dash-sis-occupato, [aria-busy="true"], [aria-disabled="true"]') || r.querySelector('.dash-sis-rotella, .dash-sis-occupato, [aria-busy="true"]')));
  await expect.poll(occupata, { timeout: 3000 }).toBe(true);
});
