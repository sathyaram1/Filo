// Verifica #2555.2 giro 1, rilievo 1: dove una voce non dice il suo verbo, icona, nome e tasto vengono ancora dalle prime
// parole dell'etichetta (avviso «Scheda bloccata», barra laterale) o mancano (etichette con una parte variabile).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { barraPage, comandaBarra, pannelloFermo, menuAperto } from '../../helpers/barra.mjs';
import { tastoDestro, aspettaMenu, scegli, apriEAspetta } from '../../helpers/menuLinguetta.mjs';

function grigliaDelMenu(menu) {
  return menu.evaluate(() => [...document.querySelectorAll('.griglia .cella')].map((c) => ({ label: c.getAttribute('aria-label'),
    verbo: c.dataset.verbo || '', nome: c.dataset.nome, svg: c.querySelector('svg') ? c.querySelector('svg').innerHTML : '' })));
}

test('r1 avviso «Scheda bloccata»: «Sblocca e chiudi» nel tasto destro della carta è la stessa azione della linguetta', async ({ app, shell, avvisi, testServer }) => {
  const id = await apriEAspetta(app, testServer.html('<title>Tenuta</title><p>tenuta'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  await scegli(app, 'Blocca');
  await new Promise((r) => setTimeout(r, 600));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Sblocca e chiudi'));
  const linguetta = (await grigliaDelMenu(await menuAperto(app))).find((c) => c.label === 'Sblocca e chiudi');
  await (await menuAperto(app)).keyboard.press('Escape').catch(() => {});
  await new Promise((r) => setTimeout(r, 400));

  await shell.locator(`.tab[data-id="${id}"]`).click({ button: 'middle' });
  const vista = await avvisi();
  const carta = vista.locator('.shell-notif.show', { hasText: 'Scheda bloccata' }).locator('.shell-notif-msg');
  await expect(carta).toBeVisible({ timeout: 8000 });
  await carta.click({ button: 'right' });
  const menu = await menuAperto(app);
  const avviso = (await grigliaDelMenu(menu)).find((c) => c.label === 'Sblocca e chiudi');
  await menu.screenshot({ path: 'tests/.shots/verifica-2555-2-avviso-bloccata.png' });
  // Il clic chiude la scheda: il lucchetto e «Sblocca · e chiudi» dicono un'altra azione.
  expect(avviso.verbo).toBe(linguetta.verbo);
  expect(avviso.svg, 'la stessa azione ha un disegno diverso nell\'avviso e sulla linguetta').toBe(linguetta.svg);
  expect(avviso.nome).not.toMatch(/^Sblocca · e chiudi/);
});

test('r1 barra laterale: «Salva per dopo» ha il nome e il tasto di «Per dopo», non quelli di «Salva»', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><html><body><p>pagina</p></body></html>');
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  await barra.locator('.ico[data-id="saveForLater"]').click({ button: 'right', force: true });
  const menu = await menuAperto(app);
  expect(menu, 'il menu di «Salva per dopo» non si è aperto').toBeTruthy();
  const cella = (await grigliaDelMenu(menu)).find((c) => c.label === 'Salva per dopo');
  expect(cella.verbo).toBe('saveForLater');
  expect(cella.nome).not.toMatch(/^Salva · per dopo/);
});

test('r1 le voci con una parte variabile (Gestione «Solo …», Mazzi «Sostituisci con …») non hanno l\'icona generica', async ({ openTab }) => {
  const pagina = await openTab('filo://downloads/downloads.html');
  await pagina.waitForLoadState('domcontentloaded');
  const generica = await pagina.evaluate(() => { const t = document.createElement('div'); t.innerHTML = window.SN_ICONS.list(20); return t.querySelector('svg').innerHTML; });
  // Le stesse voci, nella stessa forma, che la Gestione e i Mazzi passano al tasto destro.
  for (const etichette of [['Solo owner', 'Aggiungi al filtro', 'Copia riga e numero'], ['Aggiungi tag "Rampa"', 'Sostituisci con "Rampa"']]) {
    await pagina.evaluate((et) => {
      window.SN_MENU_ICONS.apriVoci({ x: 200, y: 200, voci: et.map((label) => ({ label, onClick: () => {} })) });
    }, etichette);
    const menu = menuDi(pagina);
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible({ timeout: 5000 });
    const btn = menu.locator('.sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)');
    const generiche = [];
    for (let i = 0; i < await btn.count(); i++) {
      const b = btn.nth(i);
      if (await b.evaluate((x, g) => (x.querySelector('svg') ? x.querySelector('svg').innerHTML : '') === g, generica)) generiche.push(await b.getAttribute('aria-label'));
    }
    await pagina.keyboard.press('Escape');
    expect(generiche, 'voci con l\'icona generica').toEqual([]);
  }
});
