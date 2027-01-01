// #4268 giro 1, r1: chi lascia a metà l'intervista di benvenuto deve ricevere lo stesso la proposta.
import { test, expect } from '../../fixtures/electron.mjs';
import { computer, controlla } from './computer.mjs';

test('r1 intervista lasciata a metà e Filo riaperto: la proposta arriva', async ({ app }) => {
  await computer(app);
  await app.evaluate(async () => {
    const O = globalThis.SN_ONBOARDING;
    let s = O.appendTurn({ done: false, ticked: [], thread: [] }, { role: 'filo', text: 'Ciao, come ti chiami?' });
    s = O.appendTurn(s, { role: 'user', text: 'Luisa' });
    s = O.appendTurn(s, { role: 'filo', text: 'Che lavoro fai?' });
    await globalThis.SN_FILO_MEMORY.setOnboarding(s);
  });
  expect(await controlla(app)).toBe('intervista');
  const giri = [];
  for (let n = 0; n < 3; n++) {
    await app.evaluate(() => globalThis.SN_SALUTE_MAIN._azzera()); // Filo chiuso e riaperto
    giri.push(await controlla(app));
  }
  expect(giri).toContain('detto');
});
