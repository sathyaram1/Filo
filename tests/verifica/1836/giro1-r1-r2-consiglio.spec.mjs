// Giro 1 di #1836: il consiglio sul livello resta nella home dopo che l'utente ha scelto il livello consigliato (r1);
// l'elenco delle richieste che non vedrebbe più si legge «impostare: Tema (10)» (r2).
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const cartaConsiglio = (page) => page.locator('.dash-carta[data-tipo="avviso"]', { hasText: 'hai confermato' });

// Dieci richieste a Conservativo, dopo una ricerca sul web, confermate ciascuna in pochi istanti: la strada del dispatch.
async function dieciConfermeAlVolo(app) {
  await app.evaluate(async () => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const C = req('./services/consiglioAutonomia');
    const action = { type: 'IMPOSTA_PREFERENZA', chiave: 'tema', valore: 'scuro' };
    const decisione = { risposta: 'chiede', digita: false, livello: 'conservativo', ingressi: { costo: 1, origine: 'chat', classe: 5 } };
    for (let i = 0; i < 10; i += 1) {
      C.chiesta(`prova-${i}`, { tipo: 'IMPOSTA_PREFERENZA', action, decisione });
      await C.risposta(`prova-${i}`, 'approvata');
    }
  });
}

test('r1 scelto il livello consigliato, il consiglio non resta a chiederlo', async ({ app }) => {
  const page = await home(app);
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'conservativo' }, consiglioAutonomia: { attivo: true } });
    await globalThis.SN_STORAGE.setRaw('filoConsiglioAutonomia', null);
  });
  await dieciConfermeAlVolo(app);
  await expect(cartaConsiglio(page)).toBeVisible({ timeout: 10000 });
  await expect(cartaConsiglio(page)).toContainText('Con il livello Normale');

  // L'utente segue il consiglio: in Preferenze sceglie Normale (lo stesso salvataggio della pagina).
  await app.evaluate(async () => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    await req('./services/impostazioniEffettive').applySettingsUpdate({ autonomia: { livello: 'default' } });
  });
  await expect.poll(() => app.evaluate(() => globalThis.SN_STORAGE.getSettings().then((s) => s.autonomia.livello))).toBe('default');
  await page.reload();
  await expect(page.locator('#input')).toBeVisible({ timeout: 10000 });
  await expect(cartaConsiglio(page), 'il consiglio di passare a Normale, quando sei già a Normale, non serve più').toHaveCount(0, { timeout: 5000 });
});

test('r2 le richieste che non vedresti più si leggono come una frase, non come l\'intestazione del riquadro', async ({ app }) => {
  const page = await home(app);
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'conservativo' }, consiglioAutonomia: { attivo: true } });
    await globalThis.SN_STORAGE.setRaw('filoConsiglioAutonomia', null);
  });
  await dieciConfermeAlVolo(app);
  await expect(cartaConsiglio(page)).toBeVisible({ timeout: 10000 });
  const testo = await cartaConsiglio(page).getAttribute('title').catch(() => null) || await cartaConsiglio(page).innerText();
  const tutto = await app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listNotifications()).find((n) => n.action && n.action.tipo === 'consiglio-autonomia').text);
  expect(tutto, 'due punti dopo due punti: «non te le chiederei più: impostare: Tema»').not.toMatch(/più: [^.;]*: /);
  expect(testo).toBeTruthy();
});
