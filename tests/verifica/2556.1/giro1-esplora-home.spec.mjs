import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { home, modelloFinto, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi, stratoConMenu } from '../../helpers/menuContestuale.mjs';

const SHOTS = resolve('tests/.shots/v');
mkdirSync(SHOTS, { recursive: true });
const PIENO = { batteria: { livello: 87, inCarica: false, collegata: false }, rete: { online: true, tipo: 'wifi', nome: 'Casa di Anna' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 58, muto: false } };
async function casa(app) {
  await app.evaluate(async (_, l) => { globalThis.__sistemaFinto = l; await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto); }, PIENO);
  await homeIntera(app);
  await app.evaluate(() => chrome.storage.local.set({ filo_barra_siti: [{ id: 'wiki', tipo: 'sito', url: 'https://it.wikipedia.org/', nome: 'Wikipedia italiana' }] }));
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await expect(cella(page, 'batteria')).toHaveCount(1, { timeout: 8_000 });
  await expect(cella(page, 'sito:wiki')).toHaveCount(1, { timeout: 8_000 });
  return page;
}
const celle = (page) => page.locator('#altro .dash-altro-griglia.vista > .dash-altro-cella');
const cella = (page, id) => page.locator(`#altro .dash-altro-griglia.vista > .dash-altro-cella:has(> [data-id="${id}"])`);
const stato = (page) => page.evaluate(() => ({
  destra: [...document.querySelectorAll('#tieni .dash-carta')].map((n) => n.dataset.chiave).join(','),
  posti: [...document.querySelectorAll('#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella]')].map((c) => c.querySelector(':scope > [data-id]')?.dataset.id || '-').join(','),
  piu: document.getElementById('altroPiu')?.textContent.trim(),
}));
async function trascina(page, da, a) {
  await da.scrollIntoViewIfNeeded();
  const s = await da.boundingBox(); const t = await a.boundingBox();
  const x0 = s.x + s.width / 2, y0 = s.y + s.height / 2;
  await page.mouse.move(x0, y0); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x0 + ((t.x + t.width / 2) - x0) * i / 8, y0 + ((t.y + t.height / 2) - y0) * i / 8);
  await page.mouse.up();
  await page.waitForTimeout(400);
}
const L = (n, o) => console.log(n, JSON.stringify(o, null, 1));
async function vociPiu(page, menu, dove = null) {
  await (dove || page.locator('#altroPiu')).click({ button: 'right' });
  await expect(menu.principale).toBeVisible();
  const v = await menu.locator('.sn-menu-row-btn, .sn-menu-item').evaluateAll((b) => b.map((x) => x.getAttribute('aria-label') || x.textContent.trim()));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  return v;
}

test('giri di partenza e ritorno', async ({ app }) => {
  test.setTimeout(240_000);
  const page = await casa(app);
  const menu = menuDi(page);
  const flash = page.locator('#dashFlash');
  L('serie', await stato(page)); L('voci serie', await vociPiu(page, menu)); L('voci vuoto serie', await vociPiu(page, menu, celle(page).nth(18)));
  await trascina(page, cella(page, 'volume').locator('.dash-sis-voce'), page.locator('#altroPiu'));
  await trascina(page, cella(page, 'ora').locator('.dash-sis-voce'), celle(page).nth(18));
  await trascina(page, cella(page, 'sito:wiki').locator(':scope > *').first(), celle(page).nth(17));
  await page.locator('#tieni .dash-carta[data-chiave="editor"] .dash-carta-togli').click({ force: true });
  await page.waitForTimeout(400);
  const mia = await stato(page); L('mia', mia);
  L('voci mia', await vociPiu(page, menu));
  await page.locator('#altroPiu').click({ button: 'right' });
  await menu.superficie.screenshot({ path: join(SHOTS, 'home-menu-mia.png') });
  await menu.scegli('Disposizione di partenza');
  await page.waitForTimeout(700);
  L('dopo partenza', await stato(page)); L('flash', await flash.innerText());
  await page.screenshot({ path: join(SHOTS, 'home-flash.png') });
  await flash.getByText('Annulla').dblclick().catch((e) => L('dbl', String(e).slice(0, 100)));
  await page.waitForTimeout(700);
  L('annulla (doppio clic) uguale?', JSON.stringify(await stato(page)) === JSON.stringify(mia)); L('stato', await stato(page));
  L('homeSistema', await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).homeSistema));
  L('voci dopo annulla', await vociPiu(page, menu));

  // azzero, sposto, "Rimetti le mie carte", Annulla
  await page.locator('#altroPiu').click({ button: 'right' }); await menu.scegli('Disposizione di partenza'); await page.waitForTimeout(500);
  L('voci dopo azzera', await vociPiu(page, menu));
  await page.locator('#altroPiu').click({ button: 'right' });
  await menu.superficie.screenshot({ path: join(SHOTS, 'home-menu-azzerata.png') });
  await page.keyboard.press('Escape');
  await trascina(page, cella(page, 'rete').locator('.dash-sis-voce'), celle(page).nth(19));
  // sito nuovo aggiunto nel frattempo
  await app.evaluate(() => chrome.storage.local.set({ filo_barra_siti: [{ id: 'wiki', tipo: 'sito', url: 'https://it.wikipedia.org/', nome: 'Wikipedia italiana' }, { id: 'nuovo', tipo: 'sito', url: 'https://nuovo.example.org/', nome: 'Nuovo' }] }));
  await page.waitForTimeout(800);
  const mezzo = await stato(page); L('mezzo', mezzo);
  L('voci mezzo', await vociPiu(page, menu));
  await page.locator('#altroPiu').click({ button: 'right' }); await menu.scegli('Rimetti le mie carte'); await page.waitForTimeout(700);
  L('rimesse', await stato(page)); L('flash', await flash.innerText()); await page.screenshot({ path: join(SHOTS, 'home-flash2.png') });
  L('voci dopo rimetti', await vociPiu(page, menu));
  await flash.getByText('Annulla').click(); await page.waitForTimeout(700);
  L('annullato rimetti uguale mezzo?', JSON.stringify(await stato(page)) === JSON.stringify(mezzo)); L('s', await stato(page));
  L('voci dopo annulla rimetti', await vociPiu(page, menu));
  // secondo azzeramento con "mezzo" → Annulla deve riportare anche la messa da parte
  await page.locator('#altroPiu').click({ button: 'right' }); await menu.scegli('Disposizione di partenza'); await page.waitForTimeout(500);
  await flash.getByText('Annulla').click(); await page.waitForTimeout(700);
  L('annullato secondo azzera == mezzo?', JSON.stringify(await stato(page)) === JSON.stringify(mezzo));
  await page.locator('#altroPiu').click({ button: 'right' }); await menu.scegli('Rimetti le mie carte'); await page.waitForTimeout(700);
  L('mia di nuovo (con nuovo)', await stato(page));

  // a parole quando è gia di partenza
  await page.locator('#altroPiu').click({ button: 'right' }); await menu.scegli('Disposizione di partenza'); await page.waitForTimeout(500);
  const t0 = Date.now(); while (await flash.getByText('Annulla').isVisible() && Date.now() - t0 < 30000) await page.waitForTimeout(250);
  L('avviso durato ms', Date.now() - t0);
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"ripristina"}' }] }, { text: 'Fatto.' }]);
  await page.locator('#input').fill('rimetti le carte com\'erano'); await page.locator('#sendBtn').click();
  await page.waitForTimeout(3000);
  L('chat gia di partenza', (await chiamateAlModello(app)).at(-1).filter((m) => m.role === 'tool'));
  L('voci', await vociPiu(page, menu));
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"annulla_ripristino"}' }] }, { text: 'Fatto.' }]);
  await page.locator('#input').fill('rimetti le mie'); await page.locator('#sendBtn').click();
  await page.waitForTimeout(3000);
  L('chat rimetti', (await chiamateAlModello(app)).at(-1).filter((m) => m.role === 'tool')); L('s', await stato(page));
  await page.screenshot({ path: join(SHOTS, 'home-chat.png') });
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"annulla_ripristino"}' }] }, { text: 'Fatto.' }]);
  await page.locator('#input').fill('rimetti le mie'); await page.locator('#sendBtn').click();
  await page.waitForTimeout(3000);
  L('chat rimetti seconda volta', (await chiamateAlModello(app)).at(-1).filter((m) => m.role === 'tool')); L('s', await stato(page));
});

test('incognito', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const page = await casa(app);
  const menu = menuDi(page);
  await trascina(page, cella(page, 'ora').locator('.dash-sis-voce'), celle(page).nth(18));
  const mia = await stato(page);
  await shell.evaluate(() => window.filoShell.openIncognito());
  let inc = null;
  await expect.poll(() => { inc = app.windows().find((w) => w !== page && w.url().startsWith('filo://newtab')); return !!inc; }, { timeout: 15_000 }).toBe(true);
  await expect(inc.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await inc.waitForTimeout(1000);
  L('inc', await stato(inc)); L('uguale a normale', JSON.stringify(await stato(inc)) === JSON.stringify(mia));
  const apri = async () => { await inc.locator('#altroPiu').click({ button: 'right' }); return menuDi(await stratoConMenu(inc)); };
  let m = await apri(); await m.scegli('Disposizione di partenza'); await inc.waitForTimeout(700);
  L('inc azzerata', await stato(inc)); L('normale intatta', JSON.stringify(await stato(page)) === JSON.stringify(mia));
  L('flash normale', await page.locator('#dashFlash').innerText().catch(() => 'niente'));
  m = await apri(); L('inc ha Rimetti', await m.haVoce('Rimetti le mie carte')); await m.scegli('Rimetti le mie carte'); await inc.waitForTimeout(700);
  L('inc rimessa', JSON.stringify(await stato(inc)) === JSON.stringify(mia));
  L('normale: voci', await vociPiu(page, menu).catch((e) => String(e).slice(0, 200)));
  await page.reload(); await page.waitForTimeout(1500);
  L('normale ricaricata', JSON.stringify(await stato(page)) === JSON.stringify(mia));
});

test('due home aperte e aspetto scuro', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await casa(app);
  const menu = menuDi(page);
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ theme: 'dark' }));
  await trascina(page, cella(page, 'ora').locator('.dash-sis-voce'), celle(page).nth(18));
  await page.locator('#altroPiu').click({ button: 'right' }); await menu.scegli('Disposizione di partenza'); await page.waitForTimeout(500);
  await page.screenshot({ path: join(SHOTS, 'home-flash-scuro.png') });
  await page.locator('#altroPiu').click({ button: 'right' }); await page.waitForTimeout(300);
  await menu.superficie.screenshot({ path: join(SHOTS, 'home-menu-scuro.png') });
  const ic = menu.locator('.sn-menu-row-btn[aria-label="Rimetti le mie carte"]');
  await ic.hover(); await page.waitForTimeout(200);
  await menu.superficie.screenshot({ path: join(SHOTS, 'home-menu-scuro-hover.png') });
  await ic.click({ button: 'right' }); await page.waitForTimeout(300);
  await menu.superficie.screenshot({ path: join(SHOTS, 'home-menu-scuro-tastodestro.png') });
});
