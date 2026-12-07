// Verifica #1813.1 giro 1, rilievo 2: un annuncio nascosto in una lista torna se alla visita dopo ha un altro testo.

import { test, expect, apri } from '../../helpers/reteFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const pronta = (tab) => tab.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
const cardVisibili = (tab) => tab.evaluate(() => [...document.querySelectorAll('.card')].filter((c) => c.offsetParent !== null).map((c) => c.textContent));
const card = (t, extra = '') => `<div class="card" style="width:360px;height:80px;margin:8px;${extra}">${t}</div>`;

test('r2 l\'annuncio «Sponsorizzato» nascosto resta nascosto anche quando alla visita dopo pubblicizza altro', async ({ app, shell, rete }) => {
  const url = rete.pagina('sito.test', '/feed', (n) => `<section class="feed">${n === 1
    ? card('Notizia uno') + card('Offerta del giorno · Sponsorizzato', 'background:#fc0') + card('Notizia due')
    : card('Notizia tre') + card('Notizia uno') + card('Scarpe in saldo · Sponsorizzato', 'background:#fc0') + card('Notizia due')}</section>`);
  await apri(app, shell, url);
  let tab = null;
  await expect.poll(() => Boolean(tab = app.windows().find((w) => w.url() === url)), { timeout: 8000 }).toBe(true);
  await pronta(tab);
  await tab.locator('.card', { hasText: 'Offerta del giorno' }).click({ button: 'right' });
  await menuDi(tab).scegli('Nascondi questo riquadro');
  await expect(tab.locator('.card', { hasText: 'Offerta del giorno' })).toBeHidden({ timeout: 5000 });
  await tab.reload();
  await expect(tab.locator('.card', { hasText: 'Notizia tre' })).toBeVisible();
  await expect.poll(() => cardVisibili(tab), { timeout: 5000 }).toEqual(['Notizia tre', 'Notizia uno', 'Notizia due']);
});
