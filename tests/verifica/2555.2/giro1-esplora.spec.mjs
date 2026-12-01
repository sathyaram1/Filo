// Verifica #2555.2 giro 1: esplorazione delle porte del tasto destro a icone (barra laterale, home, avvisi, voci scritte).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { barraPage, comandaBarra, pannelloFermo, menuAperto } from '../../helpers/barra.mjs';
import { tastoDestro, aspettaMenu, scegli, apriEAspetta } from '../../helpers/menuLinguetta.mjs';

const SITO = '<!doctype html><html><body><p>pagina</p></body></html>';

function grigliaDelMenu(menu) {
  return menu.evaluate(() => ({
    celle: [...document.querySelectorAll('.griglia .cella')].map((c) => ({ label: c.getAttribute('aria-label'), verbo: c.dataset.verbo || '',
      nome: c.dataset.nome, svg: c.querySelector('svg') ? c.querySelector('svg').innerHTML : '' })),
    righe: [...document.querySelectorAll('.item:not(.cella)')].map((r) => r.textContent.trim()),
  }));
}

async function grigliaPagina(page) {
  const menu = menuDi(page);
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible({ timeout: 5000 });
  const btn = menu.locator('.sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)');
  const n = await btn.count();
  const out = [];
  for (let i = 0; i < n; i++) {
    const b = btn.nth(i);
    out.push({ label: await b.getAttribute('aria-label'), verbo: (await b.getAttribute('data-sn-verbo')) || '',
      svg: await b.evaluate((x) => (x.querySelector('svg') ? x.querySelector('svg').innerHTML : '')) });
  }
  return out;
}

test('barra laterale: ogni icona ha il menu a icone, senza voci generiche né disegni doppi', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, SITO);
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  const ids = await barra.evaluate(() => [...document.querySelectorAll('#nav .ico, #fisse .ico')]
    .filter((e) => e.getBoundingClientRect().width > 0).map((e, i) => { e.dataset.esplora = String(i); return { i, nome: e.getAttribute('aria-label') || e.title || e.dataset.comando || '' }; }));
  const rapporto = [];
  for (const { i, nome } of ids) {
    try { await barra.locator(`[data-esplora="${i}"]`).click({ button: 'right', force: true, timeout: 3000 }); } catch (_) { rapporto.push({ nome, clic: false }); continue; }
    const menu = await menuAperto(app, { tetto: 2500 });
    if (!menu) { rapporto.push({ nome, menu: false }); continue; }
    const g = await grigliaDelMenu(menu);
    rapporto.push({ nome, celle: g.celle.map((c) => `${c.label}|${c.verbo}|${c.nome}`), righe: g.righe,
      doppi: g.celle.length - new Set(g.celle.map((c) => c.svg)).size });
    await menu.keyboard.press('Escape').catch(() => {});
    await new Promise((r) => setTimeout(r, 300));
  }
  console.log('BARRA', JSON.stringify(rapporto, null, 1));
});

test('home: ogni carta e pastiglia, nessuna icona generica né disegno doppio', async ({ app }) => {
  const page = await home(app);
  await page.waitForTimeout(2500);
  const rapporto = [];
  const carte = page.locator('article.dash-carta');
  const n = await carte.count();
  for (let i = 0; i < n; i++) {
    const c = carte.nth(i);
    if (!(await c.isVisible())) continue;
    const box = await c.boundingBox();
    await page.mouse.click(box.x + 8, box.y + 8, { button: 'right' });
    let celle = [];
    try { celle = await grigliaPagina(page); } catch (_) { rapporto.push({ carta: i, menu: false }); await page.keyboard.press('Escape'); continue; }
    rapporto.push({ carta: (await c.getAttribute('data-chiave')) || i, celle: celle.map((x) => `${x.label}|${x.verbo}`),
      doppi: celle.length - new Set(celle.map((x) => x.svg)).size });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
  const past = page.locator('.dash-pastiglia');
  for (let i = 0; i < await past.count(); i++) {
    await past.nth(i).click({ button: 'right' });
    const celle = await grigliaPagina(page);
    rapporto.push({ pastiglia: await past.nth(i).textContent(), celle: celle.map((x) => `${x.label}|${x.verbo}`) });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
  console.log('HOME', JSON.stringify(rapporto, null, 1));
});

test('voci scritte con una parte variabile: Gestione «Solo …», Mazzi «Sostituisci con …»', async ({ openTab }) => {
  const pagina = await openTab('filo://downloads/downloads.html');
  await pagina.waitForLoadState('domcontentloaded');
  const apri = async (etichette) => {
    await pagina.evaluate((et) => {
      window.SN_MENU_ICONS.apriVoci({ x: 200, y: 200, voci: et.map((label) => ({ label, onClick: () => {} })) });
    }, etichette);
    const r = await grigliaPagina(pagina);
    await pagina.keyboard.press('Escape');
    return r;
  };
  const generica = await pagina.evaluate(() => { const t = document.createElement('div'); t.innerHTML = window.SN_ICONS.list(20); return t.querySelector('svg').innerHTML; });
  const gestione = await apri(['Solo owner', 'Aggiungi al filtro', 'Mostra la segnalazione contata', 'Copia riga e numero']);
  const mazzi = await apri(['Aggiungi tag "Rampa"', 'Sostituisci con "Rampa"']);
  console.log('SCRITTE', JSON.stringify({ gestione: gestione.map((x) => [x.label, x.verbo, x.svg === generica]), mazzi: mazzi.map((x) => [x.label, x.verbo, x.svg === generica]) }));
});

test('avviso «Scheda bloccata»: «Sblocca e chiudi» nel tasto destro della carta', async ({ app, shell, avvisi, testServer }) => {
  const id = await apriEAspetta(app, testServer.html('<title>Tenuta</title><p>tenuta'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  await scegli(app, 'Blocca');
  await new Promise((r) => setTimeout(r, 600));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Sblocca e chiudi'));
  const lingue = await grigliaDelMenu(await menuAperto(app));
  await (await menuAperto(app)).keyboard.press('Escape').catch(() => {});
  await new Promise((r) => setTimeout(r, 400));
  await shell.locator(`.tab[data-id="${id}"]`).click({ button: 'middle' });
  const vista = await avvisi();
  const carta = vista.locator('.shell-notif.show', { hasText: 'Scheda bloccata' }).locator('.shell-notif-msg');
  await expect(carta).toBeVisible({ timeout: 8000 });
  await carta.click({ button: 'right' });
  const menu = await menuAperto(app);
  const g = await grigliaDelMenu(menu);
  await menu.screenshot({ path: 'tests/.shots/verifica-2555-2-avviso-bloccata.png' });
  console.log('BLOCCATA', JSON.stringify({ linguetta: lingue.celle.map((c) => [c.label, c.verbo, c.nome]), avviso: g.celle.map((c) => [c.label, c.verbo, c.nome]),
    stessoDisegno: lingue.celle.find((c) => c.label === 'Sblocca e chiudi').svg === g.celle.find((c) => c.label === 'Sblocca e chiudi').svg }));
});
