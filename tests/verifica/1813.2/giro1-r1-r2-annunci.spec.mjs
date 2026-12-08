// Verifica #1813.2, giro 1: l'annuncio riconosciuto dalla sua scritta.
import { test, expect, apri } from '../../helpers/reteFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const pronta = (tab) => tab.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });

async function paginaSu(app, url) {
  let p = null;
  await expect.poll(() => Boolean(p = app.windows().find((w) => w.url() === url)), { timeout: 8000 }).toBe(true);
  return p;
}

async function nascondi(tab, testo) {
  await tab.locator('article', { hasText: testo }).first().click({ button: 'right' });
  await menuDi(tab).scegli('Nascondi questo riquadro');
  await expect(tab.locator('article', { hasText: testo }).first()).toBeHidden({ timeout: 5000 });
}

const stile = '<style>article{display:block;width:360px;min-height:80px;margin:8px;background:#eee}</style>';

test('r1 nascosto un annuncio in una lista con classi generate, un articolo dello stesso sito con un banner «Pubblicità» resta leggibile', async ({ app, shell, rete }) => {
  const card = (t, c) => `<article class="css-${c}9f8e7d6c">${t}</article>`;
  const feed = rete.pagina('sito.test', '/feed', `${stile}<main>${card('Notizia uno', 'a') + card('Offerta del giorno · Sponsorizzato', 'b') + card('Notizia due', 'c')}</main>`);
  const pezzo = rete.pagina('sito.test', '/pezzo', `${stile}<main><article class="css-d1e2f3a4b5"><h1 id="titolo">Il consiglio comunale approva il bilancio</h1>
    <p>Primo paragrafo della notizia.</p><div><small>Pubblicità</small><div style="height:60px;background:#fc0">banner</div></div>
    <p id="resto">Secondo paragrafo della notizia.</p></article></main>`);
  await apri(app, shell, feed);
  const tab = await paginaSu(app, feed);
  await pronta(tab);
  await nascondi(tab, 'Offerta del giorno');
  await tab.evaluate((u) => { location.href = u; }, pezzo);
  await expect.poll(() => tab.url()).toBe(pezzo);
  await pronta(tab);
  await tab.waitForTimeout(800);
  await expect(tab.locator('#titolo')).toBeVisible();
  await expect(tab.locator('#resto')).toBeVisible();
});

test('r2 un annuncio con la scritta «Sponsorizzato da» seguita dal marchio resta nascosto quando alla visita dopo pubblicizza altro', async ({ app, shell, rete }) => {
  const card = (t) => `<article>${t}</article>`;
  const url = rete.pagina('sito.test', '/lista', (n) => `${stile}<section class="feed">${n === 1
    ? card('Notizia uno') + card('Scarpe da corsa · Sponsorizzato da Corrimarca') + card('Notizia due')
    : card('Notizia tre') + card('Notizia uno') + card('Giacche invernali · Sponsorizzato da Vestimarca') + card('Notizia due')}</section>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  await nascondi(tab, 'Scarpe da corsa');
  await tab.reload();
  await expect(tab.locator('article', { hasText: 'Notizia tre' })).toBeVisible();
  await expect.poll(() => tab.evaluate(() => [...document.querySelectorAll('article')].filter((c) => c.offsetParent !== null).map((c) => c.textContent)), { timeout: 5000 })
    .toEqual(['Notizia tre', 'Notizia uno', 'Notizia due']);
});
