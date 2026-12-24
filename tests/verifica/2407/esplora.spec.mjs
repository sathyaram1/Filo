import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { menuDi, superficieDelMenu } from '../../helpers/menuContestuale.mjs';

const SHOTS = join('tests', '.shots');
const RESTO = { rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 25, muto: false }, wifi: { acceso: true } };
const voce = (page) => page.locator('#altro .dash-sis-voce[data-voce="batteria"]');
const appBat = (page) => page.locator('#batteriaApp');
const casa = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const h = tm.tabs.find((t) => String(t.url).startsWith('filo://newtab'));
  if (h) tm.activate(h.id); else tm.open('filo://newtab/');
});

async function finto(app, { punti = null, programmi = null, livello = 62, inCarica = false, collegata = null, consiglio = '{"scelta":0}', vero = false } = {}) {
  await app.evaluate(async (_, a) => {
    const MIN = 60_000; const ora = Date.now();
    globalThis.__pc = { ...a.resto, batteria: { livello: a.livello, inCarica: a.inCarica, collegata: a.collegata == null ? a.inCarica : a.collegata } };
    const p = a.punti ? a.punti.map(([m, l, s]) => [ora - m * MIN, l, s]) : Array.from({ length: 81 }, (_x, i) => [ora - (240 - i * 3) * MIN, Math.round(96 - (96 - a.livello) * (i / 80)), 'b']);
    globalThis.SN_BATTERIA_MAIN._perProve.storia(p);
    globalThis.__cons = [];
    let giro = 0;
    const V = a.vero ? process.mainModule.require('/tmp/filo-lavori/1/src/main/services/batteriaSistema.js').computer() : null;
    const f = {
      async misura() {
        if (V) { await new Promise((r) => setTimeout(r, 2500)); return V.misura(); }
        giro += 1;
        return { ora: 1000 + giro * 10_000, gpu: false, luminosita: 70, processi: a.programmi.map(([nome, cpu, titolo], i) => ({ pid: i + 10, padre: 0, nome, cpuS: giro * cpu, gpuS: 0, memoriaMB: 300, nato: ora - 200 * MIN, app: titolo ? { chiave: nome, nome: titolo, chiudi: nome } : null })) };
      },
      async modalita() { return { ok: true, attuale: 'bilanciata', disponibili: ['risparmio', 'bilanciata', 'prestazioni'], comandabile: true }; },
      async salute() { return { piena: 41, progetto: 50, cicli: 312 }; },
      async chiudi() { return { ok: true, chiuso: true }; },
    };
    if (!V) { f.nuclei = 4; f.filo = () => ({ ora: 1000 + giro * 10_000, processi: [], schede: [] }); }
    globalThis.SN_BATTERIA_MAIN._perProve.usaComputer(f);
    globalThis.SN_BATTERIA_MAIN._perProve.usaModelloFinto(async (m) => { globalThis.__cons.push(m); return a.consiglio; });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  }, { resto: RESTO, punti, programmi, livello, inCarica, collegata, consiglio, vero });
}
async function apri(page) {
  await expect(voce(page)).toBeVisible({ timeout: 8000 });
  await voce(page).click();
  await expect(appBat(page)).toBeVisible();
  await page.mouse.move(5, 5);
}

test('misura vera di una scheda pesante, e sospensione con la storia', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const a = testServer.html('<title>Prima pagina</title><h1>Uno</h1>');
  const b = testServer.html('<title>Pesante</title><h1>Due</h1><div style="height:4000px"></div><script>const w=new Worker(URL.createObjectURL(new Blob(["for(;;){}"])));</script>');
  const p = await openTab(a);
  await p.evaluate((u) => { location.href = u; }, b);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, u) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.url === u); return t && !t.loading ? t.title : ''; }, b)).toBe('Pesante');
  const storia = () => app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; const t = tm.tabs.find((x) => x.url === u);
    return t && { id: t.id, rinviata: !!t._rinviata, vista: t.view.webContents.navigationHistory.getAllEntries().map((e) => e.url), storia: JSON.stringify(t.storia || null).slice(0, 400), dietro: tm._stateFor ? null : undefined };
  }, b);
  console.log('PRIMA', JSON.stringify(await storia()));
  await casa(app);
  await finto(app, { vero: true });
  const page = await home(app);
  await apri(page);
  await expect(appBat(page).locator('.dash-bat-riga').first()).toBeVisible({ timeout: 30_000 });
  console.log('RIGHE', JSON.stringify(await appBat(page).locator('.dash-bat-riga').evaluateAll((x) => x.map((e) => e.title + ' | ' + e.textContent))));
  await page.screenshot({ path: join(SHOTS, '2407-e-vera.png') });
  const riga = appBat(page).locator('.dash-bat-riga', { hasText: 'Pesante' });
  await riga.locator('.dash-bat-tasto').click();
  await expect(riga).toHaveCount(0);
  console.log('DOPO', JSON.stringify(await storia()));
  const id = (await storia()).id;
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
  await page.waitForTimeout(2500);
  console.log('TORNATO', JSON.stringify(await storia()));
  await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; (tm.back || tm.goBack).call(tm); });
  await page.waitForTimeout(2000);
  console.log('INDIETRO', await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i).view.webContents.getURL(), id), a);
});

const TANTI = [['code', 9, 'Visual Studio Code con un nome lungo che non ci sta'], ['ms-teams', 8, 'Microsoft Teams'], ['spotify', 5, 'Spotify'], ['chrome', 4, 'Google Chrome'], ['slack', 3, 'Slack'], ['zoom', 2.5, 'Zoom Workplace'], ['MsMpEng', 2, null], ['svchost', 1, null]];
test('aspetto: tante righe, finestre piccole, consiglio lungo, tema scuro', async ({ app }) => {
  test.setTimeout(120_000);
  await finto(app, { programmi: TANTI, consiglio: '{"scelta":1,"frase":"Visual Studio Code è aperto da tre ore e tiene sveglio il processore senza motivo apparente"}' });
  const page = await home(app);
  await page.screenshot({ path: join(SHOTS, '2407-e-prima.png') });
  await apri(page);
  await expect(appBat(page).locator('.dash-bat-riga').first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(SHOTS, '2407-e-tanti.png') });
  for (const [w, h] of [[1000, 640], [800, 560], [1500, 950]]) {
    await app.evaluate(({ BrowserWindow }, d) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setSize(d[0], d[1]), [w, h]);
    await page.waitForTimeout(700);
    console.log(w, h, await appBat(page).evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth, sh: e.scrollHeight, ch: e.clientHeight, ov: getComputedStyle(e).overflowY })));
    await page.screenshot({ path: join(SHOTS, `2407-e-${w}.png`) });
  }
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, '2407-e-scuro.png') });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'light' } }));
  await appBat(page).locator('.dash-bat-riga').first().click({ button: 'right' });
  await superficieDelMenu(page).screenshot({ path: join(SHOTS, '2407-e-menu.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  console.log('APERTA DOPO ESC DEL MENU', await appBat(page).isVisible());
  await voce(page).isVisible();
});

test('tastiera e niente storia', async ({ app }) => {
  await finto(app, { programmi: TANTI, punti: [[1, 62, 'b']] });
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8000 });
  await voce(page).focus();
  await page.keyboard.press('Enter');
  await expect(appBat(page)).toBeVisible();
  await expect(appBat(page).locator('.dash-bat-riga').first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, '2407-e-senzastoria.png') });
  console.log('FRASE', await appBat(page).locator('.dash-bat-frase').textContent());
  // riaprire col clic sulla voce mentre è aperta non serve: la griglia è coperta
  await page.keyboard.press('Escape');
  await finto(app, { programmi: TANTI, livello: 80, collegata: true, punti: [[60, 60, 'c'], [30, 70, 'c'], [20, 80, 'p'], [1, 80, 'p']] });
  await apri(page);
  await expect(appBat(page).locator('.dash-bat-riga').first()).toBeVisible({ timeout: 15_000 });
  console.log('FRASE FERMA', await appBat(page).locator('.dash-bat-frase').textContent());
  await page.screenshot({ path: join(SHOTS, '2407-e-ferma.png') });
});
