// #4308, giro 4 — il documento sbagliato, l'annullamento a ridosso della mezzanotte, la riga con due cose da dire.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { windowsFinto, pc, carta, dopo } from './finto.mjs';

let casa;
test.beforeEach(async ({ app }) => { await homeIntera(app); casa = await home(app); await windowsFinto(app); });

test('r2 Excel non si riapre col PDF esportato che ha lo stesso nome del foglio', async ({ app }) => {
  await app.evaluate(async () => {
    const g = globalThis.__pc;
    // Windows di partenza nasconde le estensioni, e il PDF è il documento aperto per ultimo.
    g.finestre = [g.f('Excel', 11, 'Conti - Excel')];
    g.recenti = ['C:\\Lavoro\\Conti.pdf', 'C:\\Lavoro\\Conti.xlsx'];
    const R = globalThis.SN_RIAVVIO_PC_MAIN;
    await R.chiedi();
    await R.conferma();
  });
  await expect.poll(() => pc(app, 'riavvii')).toBe(1);
  await dopo(app);
  expect((await pc(app, 'riaperti')).flatMap(([, d]) => d)).not.toContain('C:\\Lavoro\\Conti.pdf');
});

test('r3 annullato poco prima di mezzanotte, non riprova mezz’ora dopo', async ({ app }) => {
  const riavvii = await app.evaluate(async ({ powerMonitor }) => {
    powerMonitor.getSystemIdleTime = () => 7200;
    const g = globalThis.__pc;
    const R = globalThis.SN_RIAVVIO_PC_MAIN;
    let gesti = 1;
    R.imposta({ avviso: async () => ({ intatto: gesti-- <= 0, toccato: () => false, chiudi() {} }) });
    const d = new Date(); d.setHours(23, 46, 0, 0);
    g.scarto = d.getTime() - Date.now();
    Object.assign(g, { fermoS: 7200, password: false });
    for (let i = 0; i < 45; i++) { await R.giro(); g.scarto += 60e3; }
    return g.riavvii;
  });
  expect(riavvii).toBe(0);
});

test('r4 aggiornamento non riuscito e un programma che manca: la riga dice cosa riprova il tasto', async ({ app }) => {
  await app.evaluate(async () => {
    const g = globalThis.__pc;
    Object.assign(g, { finestre: [g.f('Premiere', 12, 'Nozze')], male: 1, rotti: ['Premiere'] });
    const R = globalThis.SN_RIAVVIO_PC_MAIN;
    await R.giro();
    await R.chiedi();
    await R.conferma();
  });
  await expect.poll(() => pc(app, 'riavvii')).toBe(1);
  await dopo(app);
  await expect(carta(casa)).toContainText('non è riuscito');
  await expect(carta(casa)).toContainText('Premiere');
});
