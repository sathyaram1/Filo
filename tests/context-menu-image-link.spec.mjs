// Feedback #401: quando un'immagine è ANCHE un collegamento (le miniature degli
// articoli, le schede prodotto, i risultati di una ricerca per immagini) il tasto
// destro mostrava solo le azioni sull'immagine e PERDEVA quelle sul link («Apri in
// nuova tab», «Copia URL», «Salva link per dopo», «Condividi link»). Il ramo
// immagine di buildContextualItems ritornava prima che venisse valutato quello del
// link. In un browser normale le due famiglie compaiono insieme.
//
// I test asseriscono il SUCCESSO: le voci del link ci sono ED eseguono davvero
// l'azione sul link (Copia URL mette negli appunti l'href del collegamento, non
// quello dell'immagine). Senza il fix la voce non esiste → il click fallisce → rosso.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { condividiComeSuMac } from './helpers/condividiComeSuMac.mjs';

// Un PNG 1×1 come sorgente dell'immagine (data URI: nessuna rete).
const PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function pageHtml(linkHref) {
  return `<!doctype html><html><body style="padding:24px;font:16px sans-serif">
    <h1>Homepage con miniature</h1>
    <a id="card" href="${linkHref}"><img id="thumb" src="${PX}" width="120" height="120" style="background:#e07b39"></a>
    <p id="testo">Un paragrafo sotto la miniatura.</p>
  </body></html>`;
}

async function openMenuOn(page, selector) {
  await page.locator(selector).click({ button: 'right', position: { x: 8, y: 8 } });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu).toBeVisible();
  return menu;
}

test('tasto destro su una miniatura-link: compaiono sia le azioni immagine sia quelle del link', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pageHtml('https://example.com/articolo'));
  const menu = await openMenuOn(page, '#thumb');
  await page.screenshot({ path: 'tests/.shots/context-menu-image-link.png' }).catch(() => {});

  // A icone (#2555): ogni azione è un'icona, dietro il «+», o una variante nel menu dell'icona dello stesso verbo.
  await expect(menu).toBeVisible();
  const m = menuDi(page);
  // Famiglia immagine (era già presente).
  // L'indirizzo dell'immagine sta fra le varianti di Condividi (#3069.5).
  for (const label of ['Copia immagine', 'Salva immagine come', 'Condividi l\'indirizzo dell\'immagine', 'Cerca immagine']) {
    expect(await m.haVoce(label), label).toBe(true);
  }
  // Famiglia link (prima del fix spariva del tutto).
  for (const label of ['Apri in nuova tab', 'Salva link per dopo', 'Condividi link']) {
    expect(await m.haVoce(label), label).toBe(true);
  }
});

test('"Copia URL" su una miniatura-link copia l\'href del COLLEGAMENTO, non quello dell\'immagine', async ({ app, openTab, testServer }) => {
  const linkHref = 'https://example.com/articolo-di-prova';
  const page = await testServer.openReady(openTab, pageHtml(linkHref));
  await openMenuOn(page, '#thumb');

  // Prima del fix questa voce non esisteva sul menu di un'immagine-link → il click
  // non troverebbe nulla e il test fallirebbe. L'indirizzo si prende con Condividi (#3069.5): il clic prende il
  // collegamento, l'indirizzo dell'immagine è fra le sue varianti.
  const m = menuDi(page);
  await m.scegli(m.icona('share').first());

  await expect
    .poll(() => app.evaluate(({ clipboard }) => clipboard.readText()), { timeout: 8000 })
    .toBe(linkHref);
});

// #2294.1: su Mac Condividi apre il riquadro del sistema, e l'indirizzo da solo si prende dalle varianti della sua icona.
test('su Mac «Copia l\'indirizzo» sta fra le varianti di Condividi, per link, immagini e filmati; altrove non c\'è', async ({ app, openTab, testServer }) => {
  const foto = testServer.asset(Buffer.from(PX.split(',')[1], 'base64'), 'image/png');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px;font:16px sans-serif">
    <a id="link" href="https://esempio.test/articolo">Un collegamento</a><br>
    <a href="https://esempio.test/scheda"><img id="foto" src="${foto}" width="120" height="120" style="background:#e07b39"></a><br>
    <video id="film" width="320" height="180" style="background:#333"></video>
    <script>document.getElementById('film').src = URL.createObjectURL(new MediaSource());</script>
  </body></html>`);
  const riquadri = await condividiComeSuMac(app);
  const m = menuDi(page);
  await openMenuOn(page, '#link');
  expect(await m.haVoce('Copia l\'indirizzo'), 'dove Condividi copia già la voce non serve').toBe(false);
  await page.keyboard.press('Escape');

  await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u)
    .executeJavaScriptInIsolatedWorld(999, [{ code: 'SN_TASTI.suMac = () => true; true' }]), page.url());
  for (const [dove, voce, indirizzo, avviso] of [
    ['#link', 'Copia l\'indirizzo', 'https://esempio.test/articolo', 'Copiato negli appunti'],
    ['#foto', 'Copia l\'indirizzo del link', 'https://esempio.test/scheda', 'Copiato negli appunti'],
    ['#foto', 'Copia l\'indirizzo dell\'immagine', foto, 'Copiato negli appunti'],
    ['#film', 'Copia l\'indirizzo', page.url(), 'Copiato l\'indirizzo della pagina'],
  ]) {
    await app.evaluate(({ clipboard }) => clipboard.writeText('prima'));
    await openMenuOn(page, dove);
    await m.variante(m.icona('share').first(), voce);
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText()), `${dove} ${voce}`).toBe(indirizzo);
    await expect(page.locator('.sn-toast').filter({ hasText: avviso }).last()).toBeVisible();
  }
  expect(await riquadri()).toEqual([]);
});

test('un link SENZA immagine mostra ancora le sue azioni (nessuna regressione)', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px;font:16px sans-serif">
    <a id="plain" href="https://example.com/pagina">Un collegamento di solo testo</a>
  </body></html>`);
  const menu = await openMenuOn(page, '#plain');
  for (const label of ['Apri in nuova tab', 'Salva link per dopo', 'Condividi link']) {
    await expect(menu.getByText(label, { exact: false }).first()).toBeVisible();
  }
  // Non essendoci un'immagine, le voci immagine NON compaiono.
  await expect(menu.getByText('Copia immagine', { exact: false })).toHaveCount(0);
});
