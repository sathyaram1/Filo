// Verifica #1813.2, giro 2: l'annuncio riconosciuto dalla sua scritta, con la scritta in mezzo e con un «Promosso» non da annuncio.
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

const titoliVisibili = (tab) => tab.evaluate(() => [...document.querySelectorAll('article')]
  .filter((c) => c.offsetParent !== null).map((c) => c.querySelector('h3').textContent));

const stile = '<style>article{display:block;width:360px;min-height:80px;margin:8px;background:#eee}</style>';
const notizia = (t) => `<article><h3>${t}</h3><p>Cronaca</p></article>`;

test('r1 un annuncio con la scritta «Sponsorizzato» fra titolo e descrizione resta nascosto quando alla visita dopo pubblicizza altro', async ({ app, shell, rete }) => {
  const annuncio = (t) => `<article><a href="#" title="${t}"><span style="display:block;width:40px;height:40px;background:#ccc"></span></a>`
    + `<h3>${t}</h3><span>Sponsorizzato</span><p>Spedizione gratuita</p><button aria-label="Chiudi">×</button></article>`;
  const url = rete.pagina('sito.test', '/lista', (n) => `${stile}<section class="feed">${n === 1
    ? notizia('Notizia uno') + annuncio('Scarpe da corsa') + notizia('Notizia due')
    : notizia('Notizia tre') + notizia('Notizia uno') + annuncio('Giacche invernali') + notizia('Notizia due')}</section>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  await nascondi(tab, 'Scarpe da corsa');
  await tab.reload();
  await pronta(tab);
  await expect(tab.locator('article', { hasText: 'Notizia tre' })).toBeVisible();
  await expect.poll(() => titoliVisibili(tab), { timeout: 5000 }).toEqual(['Notizia tre', 'Notizia uno', 'Notizia due']);
});

test('r2 nascosto un annuncio in una lista di pagelle, le schede col bollino «Promosso» restano', async ({ app, shell, rete }) => {
  const pagella = (t, v) => `<article><span>${v}</span><h3>${t}</h3><p>Decisivo in difesa</p></article>`;
  const annuncio = (t) => `<article><h3>${t}</h3><span>Sponsorizzato</span></article>`;
  const lista = pagella('Rossi, voto 7', 'Promosso') + annuncio('Offerta del giorno') + pagella('Bianchi, voto 5', 'Bocciato') + pagella('Verdi, voto 7,5', 'Promosso');
  const url = rete.pagina('sito.test', '/pagelle', `${stile}<section class="feed">${lista}</section>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  await nascondi(tab, 'Offerta del giorno');
  await tab.reload();
  await pronta(tab);
  await tab.waitForTimeout(800);
  expect(await titoliVisibili(tab)).toEqual(['Rossi, voto 7', 'Bianchi, voto 5', 'Verdi, voto 7,5']);
});
