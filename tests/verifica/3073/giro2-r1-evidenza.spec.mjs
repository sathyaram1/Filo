// Verifica #3073, giro 2: «Vai all'impostazione» dal tasto destro di una riga in prova deve far vedere quale comando
// di Avanzate è quello: l'evidenza e il fuoco stanno su ciò che l'utente vede, non sulla tendina nativa invisibile.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const pronta = (page) => page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });

test('r1 dopo «Vai all\'impostazione» il comando di Avanzate si vede acceso e ha il fuoco', async ({ openTab }) => {
  test.setTimeout(90_000);
  const pref = await openTab('filo://preferences/preferences.html');
  await pronta(pref);
  const riga = pref.locator('#sec-in-prova .prova-riga[data-prova="riga-del-nome"]');
  await expect(riga).toBeVisible();
  // Anche dal comando della riga, non solo dalla domanda.
  await riga.locator('.sn-select-button').click({ button: 'right' });
  await expect(menuDi(pref).principale).toBeVisible({ timeout: 8_000 });
  expect(await menuDi(pref).haVoce('Vai all\'impostazione')).toBe(true);
  await menuDi(pref).scegli('Vai all\'impostazione');
  const bottone = pref.locator('#menuIconeNome').locator('xpath=..').locator('.sn-select-button');
  await expect(bottone).toBeInViewport();
  // Ciò che porta l'evidenza deve essere visibile: un contorno su un elemento a opacità zero non lo vede nessuno.
  const evidenzaVisibile = await pref.evaluate(() => [...document.querySelectorAll('.prova-cercata')].some((el) => {
    for (let x = el; x && x.nodeType === 1; x = x.parentElement) if (getComputedStyle(x).opacity === '0') return false;
    return el.getClientRects().length > 0;
  }));
  expect(evidenzaVisibile, 'l\'evidenza è su un elemento visibile').toBe(true);
  // Il fuoco sul comando che l'utente usa: la tastiera continua da lì.
  await expect(bottone).toBeFocused();
});
