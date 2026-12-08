// Verifica #1813.2, giro 1: due riquadri diversi nascosti nello stesso posto della lista, in due visite.
import { test, expect, apri } from '../../helpers/reteFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const pronta = (tab) => tab.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });

async function paginaSu(app, url) {
  let p = null;
  await expect.poll(() => Boolean(p = app.windows().find((w) => w.url() === url)), { timeout: 8000 }).toBe(true);
  return p;
}

test('r3 un secondo riquadro nascosto nello stesso posto di un altro, in un\'altra visita, resta nascosto anche lui', async ({ app, shell, rete }) => {
  const card = (t) => `<div class="card" style="width:360px;height:80px;margin:8px;background:#fc0">${t}</div>`;
  const url = rete.pagina('sito.test', '/lista', (n) => `<section class="feed">${n === 1
    ? card('Notizia uno') + card('Offerta del giorno') + card('Notizia due')
    : card('Notizia tre') + card('Iscriviti alla newsletter') + card('Offerta del giorno') + card('Notizia due')}</section>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  await tab.locator('.card', { hasText: 'Offerta del giorno' }).click({ button: 'right' });
  await menuDi(tab).scegli('Nascondi questo riquadro');
  await expect(tab.locator('.card', { hasText: 'Offerta del giorno' })).toBeHidden({ timeout: 5000 });
  await tab.reload();
  await expect(tab.locator('.card', { hasText: 'Notizia tre' })).toBeVisible();
  await tab.locator('.card', { hasText: 'Iscriviti alla newsletter' }).click({ button: 'right' });
  await menuDi(tab).scegli('Nascondi questo riquadro');
  await expect(tab.locator('.card', { hasText: 'Iscriviti alla newsletter' })).toBeHidden({ timeout: 5000 });
  await tab.reload();
  await expect(tab.locator('.card', { hasText: 'Notizia tre' })).toBeVisible();
  await tab.waitForTimeout(800);
  await expect(tab.locator('.card', { hasText: 'Iscriviti alla newsletter' })).toBeHidden();
});
