// Verifica #2184, giro 1: la scheda dei ricorrenti col redattore a quattro ore al giorno, chiaro e scuro, e il campo
// dell'ora con scritture insolite.

import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const NOVITA = {
  id: 'novita', nome: 'Redattore delle novità', testo: 'Riscrivi le righe.', giorni: [0, 1, 2, 3, 4, 5, 6],
  ora: '00:15, 06:15, 12:15, 18:15', ambito: 'novita', urgenza: 45, modello: 'sonnet', sforzo: 'medium', attivo: true, domandaFineTurno: '',
  tettoUsd: null, tetto: { usd: 5, da: 'corse', mediana: 0.12, corse: 4 }, prossimaIl: Date.UTC(2026, 11, 22, 17, 15), creatoIl: 1, modificatoIl: 1,
  iniziale: true, attesa: '', istanza: null, rapporto: null,
};

for (const tema of ['light', 'dark']) {
  test(`la riga e il modulo del redattore, tema ${tema}`, async ({ openTab }) => {
    const page = await openTab('filo://manage/manage.html');
    await page.waitForLoadState('domcontentloaded');
    await page.waitForFunction(() => window.__mgTest && window.filo && window.SN_AMBITI && window.__mgRicorrenti);
    await page.evaluate(() => window.__mgTest.whenReady());
    await page.evaluate((r) => {
      window.__inviati = [];
      const orig = window.filo.message.bind(window.filo);
      window.filo.message = async (msg) => {
        if (msg && msg.type === 'auth_status') return { ok: true, isAdmin: true, signedIn: true };
        if (msg && msg.type === 'ricorrenti_elenco') return { ok: true, adesso: Date.now(), ricorrenti: [r], ambiti: window.SN_AMBITI.elenco({}), scala: null };
        if (msg && msg.type === 'ricorrente_salva') { window.__inviati.push(msg.ricorrente); return { ok: true, id: 'novita' }; }
        return orig(msg);
      };
      window.__mgTest.setAdmin(true);
    }, NOVITA);
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; document.documentElement.setAttribute('data-sn-theme', t); }, tema);
    await apriScheda(page, 'ricorrenti');
    const riga = page.locator('#panel-ricorrenti');
    await expect(riga).toContainText('ogni giorno alle 00:15, 06:15, 12:15 e 18:15');
    await page.screenshot({ path: `tests/.shots/v2184-riga-${tema}.png` });
    await page.locator('[data-azione="modifica"]').first().click();
    const ora = page.locator('[data-campo="ora"]');
    await ora.fill('6:30 e 18:30');
    await expect(page.locator('.mg-rc-anteprima')).toContainText('ogni giorno alle 06:30 e 18:30');
    await ora.fill('00:15, 06:15, 12:15, 18:15, 21:15');
    await ora.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `tests/.shots/v2184-modulo-${tema}.png` });
    for (const storta of ['', '   ', '25:00', '<b>06:30</b>', '06:30 😀']) {
      await ora.fill(storta);
      await expect(page.locator('.mg-rc-anteprima--no')).toBeVisible();
    }
    await page.screenshot({ path: `tests/.shots/v2184-storta-${tema}.png` });
  });
}
