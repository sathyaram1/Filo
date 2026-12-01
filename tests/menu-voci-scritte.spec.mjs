// #2555.2 — le voci che le pagine di Filo, la barra laterale e gli avvisi danno al tasto destro prendono icona, nome e
// tasto dall'elenco unico: il verbo che fanno (Pausa non è Ferma, la pastiglia non è «Spegni Filo», Riapri non è Apri),
// un disegno diverso per ogni azione dello stesso menu, nessuna con l'icona generica. La barra laterale e la pila degli
// avvisi sono a icone come la linguetta.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { menuDi } from './helpers/menuContestuale.mjs';
import { home } from './helpers/chatFinta.mjs';
import { barraPage, comandaBarra, pannelloFermo, menuAperto } from './helpers/barra.mjs';

// Le icone di una griglia del tasto destro nelle pagine: verbo, disegno e nome letto al passaggio.
async function iconeDellaGriglia(page, menu) {
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  const n = await menu.locator('.sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)').count();
  const out = [];
  for (let i = 0; i < n; i++) {
    const b = menu.locator('.sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)').nth(i);
    await b.hover();
    out.push({
      label: await b.getAttribute('aria-label'), verbo: await b.getAttribute('data-sn-verbo'),
      svg: await b.evaluate((x) => (x.querySelector('svg') ? x.querySelector('svg').innerHTML : '')),
      nome: ((await menu.locator('.sn-menu-nome').textContent()) || '').trim(),
    });
  }
  const generica = await page.evaluate(() => { const t = document.createElement('div'); t.innerHTML = window.SN_ICONS.list(20); return t.querySelector('svg').innerHTML; });
  return { icone: out, generica };
}
function disegniDiversi(icone) {
  expect(new Set(icone.map((x) => x.svg)).size, `due azioni con lo stesso disegno: ${icone.map((x) => x.label).join(', ')}`).toBe(icone.length);
}

test('la pastiglia «Tema scuro» e la carta Impostazioni rapide della home: il verbo che fanno, nessuna icona generica', async ({ app }) => {
  const page = await home(app);
  const pastiglia = page.locator('.dash-pastiglia', { hasText: 'Tema scuro' });
  await expect(pastiglia).toBeVisible({ timeout: 8_000 });
  const acceso = await pastiglia.evaluate((b) => b.classList.contains('acceso'));
  await pastiglia.click({ button: 'right' });
  let menu = menuDi(page);
  let { icone, generica } = await iconeDellaGriglia(page, menu);
  expect(icone[0].verbo).toBe(acceso ? 'switchOff' : 'switchOn');
  expect(icone[0].nome).toBe(`${acceso ? 'Spegni' : 'Accendi'} · tema scuro · ${acceso ? 'S' : 'A'}`);
  expect(icone.find((x) => /Preferenze/.test(x.label)).verbo).toBe('settings');
  for (const x of icone) expect(x.svg, `«${x.label}» ha l'icona generica`).not.toBe(generica);
  disegniDiversi(icone);
  // Il clic fa quello che il nome dice: il tema cambia.
  await menu.locator('.sn-menu-griglia [data-sn-verbo^="switch"]').click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme)).toBe(acceso ? 'light' : 'dark');
  await page.keyboard.press('Escape');

  const carta = page.locator('article.dash-carta', { has: page.locator('.dash-pastiglia') });
  const box = await carta.boundingBox();
  await page.mouse.click(box.x + 8, box.y + 8, { button: 'right' });
  menu = menuDi(page);
  ({ icone, generica } = await iconeDellaGriglia(page, menu));
  const pref = icone.find((x) => x.label === 'Preferenze');
  expect(pref.verbo).toBe('settings');
  expect(pref.svg).not.toBe(generica);
  disegniDiversi(icone);
  await page.screenshot({ path: 'tests/.shots/menu-voci-scritte-impostazioni-rapide.png' });
});

// Un file che arriva a gocce: resta «in corso» finché la prova non chiude il server.
async function scaricamentoInCorso({ app, shell, testServer, openTab }) {
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': 50_000_000, 'Content-Disposition': 'attachment; filename="lento.bin"' });
    res.write(Buffer.alloc(64 * 1024));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/lento.bin`;
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:40px"><a id="dl" href="${url}">Scarica</a></body>`);
  await page.locator('#dl').click();
  await expect.poll(async () => {
    const r = await shell.evaluate(() => window.filoShell.downloads.list());
    const e = ((r && r.items) || []).find((it) => it.filename === 'lento.bin');
    return e ? e.state : null;
  }, { timeout: 15_000 }).toBe('progressing');
  return server;
}

test('uno scaricamento in corso, in Scaricamenti e nella sua carta della home: «Pausa» è pausa, «Annulla» non è annullare l\'ultima azione', async ({ app, shell, testServer, openTab }) => {
  const server = await scaricamentoInCorso({ app, shell, testServer, openTab });
  try {
    const dl = await openTab('filo://downloads/downloads.html');
    const voce = dl.locator('.dl-item[data-state="progressing"]', { has: dl.locator('.dl-name', { hasText: 'lento.bin' }) });
    await expect(voce).toBeVisible({ timeout: 10_000 });
    await voce.click({ button: 'right' });
    const { icone } = await iconeDellaGriglia(dl, menuDi(dl));
    const pausa = icone.find((x) => x.label === 'Pausa');
    expect([pausa.verbo, pausa.nome]).toEqual(['pause', 'Pausa · P']);
    expect(icone.find((x) => x.label === 'Annulla').verbo).toBe('cancel');
    disegniDiversi(icone);
    await dl.keyboard.press('Escape');

    const h = await home(app);
    const carta = h.locator('article.dash-carta', { hasText: 'lento.bin' });
    await expect(carta).toBeVisible({ timeout: 10_000 });
    const box = await carta.boundingBox();
    await h.mouse.click(box.x + 8, box.y + 8, { button: 'right' });
    const daHome = await iconeDellaGriglia(h, menuDi(h));
    expect(daHome.icone.find((x) => x.label === 'Pausa').verbo).toBe('pause');
    expect(daHome.icone.find((x) => x.label === 'Annulla').verbo).toBe('cancel');
    // La stessa azione ha lo stesso disegno nelle due strade.
    expect(daHome.icone.find((x) => x.label === 'Annulla').svg).toBe(icone.find((x) => x.label === 'Annulla').svg);
    disegniDiversi(daHome.icone);
  } finally {
    try { server.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => server.close(r));
  }
});

test('le voci di una domanda archiviata e di un programma che aspetta: «Riapri» e «Ri-scarica» sono icone loro', async ({ openTab }) => {
  const pagina = await openTab('filo://downloads/downloads.html');
  await pagina.waitForLoadState('domcontentloaded');
  const apri = async (etichette) => {
    await pagina.evaluate((et) => {
      window.SN_MENU_ICONS.apriVoci({ x: 200, y: 200, voci: et.map((label) => ({ label, onClick: () => {} })) });
    }, etichette);
    const r = await iconeDellaGriglia(pagina, menuDi(pagina));
    await pagina.keyboard.press('Escape');
    return r.icone;
  };
  const domanda = await apri(['Apri', 'Discutiamone', 'Riapri']);
  expect(domanda.map((x) => x.verbo)).toEqual(['openTab', 'discuss', 'reopen']);
  disegniDiversi(domanda);
  const programma = await apri(['Scarica', 'Non scaricare', 'Copia percorso', 'Ri-scarica', 'Rimuovi dalla lista']);
  disegniDiversi(programma);
});

const SITO = '<!doctype html><html><body><p>pagina</p></body></html>';

// Le celle del menu a comparsa: nome, verbo, disegno; e le righe di testo che restano.
function grigliaDelMenu(menu) {
  return menu.evaluate(() => ({
    celle: [...document.querySelectorAll('.griglia .cella')].map((c) => ({ label: c.getAttribute('aria-label'), verbo: c.dataset.verbo || '',
      nome: c.dataset.nome, svg: c.querySelector('svg') ? c.querySelector('svg').innerHTML : '' })),
    righe: [...document.querySelectorAll('.item:not(.cella)')].map((r) => r.textContent.trim()),
  }));
}

test('la barra laterale: le sue icone, la striscia e l\'ora hanno il menu a icone con la riga del nome', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, SITO);
  const barra = await barraPage(app);

  // La striscia a barra chiusa (aperta la copre il pannello).
  await barra.locator('#striscia').click({ button: 'right', position: { x: 1, y: 200 } });
  let menu = await menuAperto(app);
  let g = await grigliaDelMenu(menu);
  expect(g.righe).toEqual([]);
  expect(g.celle.map((c) => c.verbo)).toEqual(['openPanel', 'lock', 'hide', 'switchOff', 'settings']);
  expect(new Set(g.celle.map((c) => c.svg)).size).toBe(g.celle.length);
  await menu.screenshot({ path: 'tests/.shots/menu-voci-scritte-striscia.png' });
  await menu.keyboard.press('Escape');

  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  await barra.locator('#fisse .ico[data-comando="history"]').click({ button: 'right' });
  menu = await menuAperto(app);
  expect(menu, 'il menu di Memorie non si è aperto').toBeTruthy();
  let g = await grigliaDelMenu(menu);
  expect(g.righe, 'voci scritte nel menu della barra laterale').toEqual([]);
  expect(g.celle.map((c) => c.label)).toEqual(['Apri il quaderno delle memorie', 'Cronologia AI']);
  expect(g.celle[0].nome).toBe('Apri · il quaderno delle memorie · A');
  expect(new Set(g.celle.map((c) => c.svg)).size).toBe(2);
  await menu.screenshot({ path: 'tests/.shots/menu-voci-scritte-memorie.png' });
  await menu.keyboard.press('Escape');

  await barra.locator('#ora').click({ button: 'right' });
  menu = await menuAperto(app);
  g = await grigliaDelMenu(menu);
  expect(g.celle.map((c) => [c.label, c.verbo])).toEqual([['Copia data e ora', 'copy']]);
  expect(g.righe).toHaveLength(1);
  await menu.keyboard.press('Escape');

  await barra.locator('#striscia').click({ button: 'right', position: { x: 1, y: 200 } });
  menu = await menuAperto(app);
  g = await grigliaDelMenu(menu);
  expect(g.righe).toEqual([]);
  expect(g.celle.map((c) => c.verbo)).toEqual(['close', 'lock', 'hide', 'switchOff', 'settings']);
  expect(new Set(g.celle.map((c) => c.svg)).size).toBe(g.celle.length);
  await menu.screenshot({ path: 'tests/.shots/menu-voci-scritte-striscia.png' });
});

test('la pila degli avvisi: il menu di una carta è a icone, e «Annulla» dichiarato non è annullare', async ({ app, shell, avvisi, openTab, testServer }) => {
  await testServer.openReady(openTab, SITO);
  await shell.evaluate(() => {
    window.filoNotify('Primo avviso', { durationSec: 0 });
    window.filoNotify('Segnalazione automatica', { durationSec: 0, actions: [{ label: 'Annulla', verbo: 'cancel', onClick() {} }] });
  });
  const vista = await avvisi();
  const carta = vista.locator('.shell-notif.show', { hasText: 'Segnalazione automatica' }).locator('.shell-notif-msg');
  await expect(carta).toBeVisible({ timeout: 8_000 });
  await carta.click({ button: 'right' });
  const menu = await menuAperto(app);
  expect(menu, 'il menu della carta non si è aperto').toBeTruthy();
  const g = await grigliaDelMenu(menu);
  expect(g.celle.map((c) => [c.label, c.verbo])).toEqual([['Annulla', 'cancel'], ['Chiudi', 'close'], ['Chiudi tutti', 'closeAll']]);
  expect(new Set(g.celle.map((c) => c.svg)).size).toBe(3);
  await menu.screenshot({ path: 'tests/.shots/menu-voci-scritte-avviso.png' });
});
