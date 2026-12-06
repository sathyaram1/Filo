// Verifica #2821.1, giro 1: la porta della segnalazione, col clic e con Invio subito dopo l'ultima lettera, senza
// puntatore sopra l'elenco. Il centro resta sul risultato scelto anche quando la pausa scade.
import { test, expect } from '../../fixtures/electron.mjs';
import { prepara, PAUSA } from './giro1-aiuto.mjs';

for (const via of ['clic', 'Invio']) {
  test(`scelto con ${via} subito dopo l'ultima lettera, il centro resta sul risultato scelto`, async ({ app, openTab }) => {
    test.setTimeout(90_000);
    const { page } = await prepara(app, openTab);
    const voluto = via === 'clic' ? 'c150' : await page.evaluate(() => document.querySelector('#cercaRisultati .dash-cerca-voce')._risultato.chat);
    if (via === 'Invio') expect(voluto, 'il primo di «orch» non è fra i risultati di «orche»').toBe('c190');
    const t0 = await page.evaluate((v) => {
      const campo = document.querySelector('#cercaInput');
      campo.value = 'orche';
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      if (v === 'clic') [...document.querySelectorAll('#cercaRisultati .dash-cerca-msg')].find((b) => b.textContent.includes('come cacciano')).click();
      else campo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      window.__vai = [];
      return Date.now();
    }, via);
    await expect(page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'orchidee' })).toHaveCount(0, { timeout: 8_000 });
    await page.waitForTimeout(Math.max(0, t0 + PAUSA + 800 - Date.now()));
    const vai = await page.evaluate(() => window.__vai);
    expect(vai.filter((v) => v.chat !== voluto), 'il centro non va altrove dopo la scelta').toEqual([]);
  });
}
