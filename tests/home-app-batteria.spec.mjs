// #2407 — la Batteria è un'app della colonna destra della home: quanto dura, la curva, chi consuma col suo tasto, il
// suggerimento del modello, la modalità e la salute; le stesse cose dal tasto destro e dalla chat. Il computer è finto nel
// main (letture e comandi del sistema); la stima, la ripartizione, la pagina e la sospensione di una scheda sono quelle vere.

import { join, resolve } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home, ripristina, modelloFinto, chiedi } from './helpers/chatFinta.mjs';
import { menuDi, superficieDelMenu } from './helpers/menuContestuale.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';

const SHOTS = join('tests', '.shots');
const RESTO = { rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 25, muto: false }, wifi: { acceso: true } };
const LEGGE_CONSIGLIO = '{"scelta": 1, "frase": "Teams è fermo da tre ore e pesa più dello schermo."}';

// `scheda`: l'id di una scheda vera, che nel conto pesa come un gioco. `consiglio`: la risposta del modello, o null per chi non risponde.
// `filoVero`: le schede e i processi di Filo li misura Filo, qui. `senzaStoria`: le letture della batteria le fa la prova.
async function computerFinto(app, { livello = 62, inCarica = false, scheda = null, url = 'https://www.giochi.example/partita', consiglio = '{"scelta": 0}', aperti = false, comandabile = true, salute = { piena: 41, progetto: 50, cicli: 312 }, parziale = false, misuraMs = 0, pannello = null,
  sfondo = false, filoVero = false, senzaStoria = false, icona = null, pesi = {} } = {}) {
  await app.evaluate(async (_, a) => {
    const MIN = 60_000;
    const ora = Date.now();
    globalThis.__pc = { ...a.resto, batteria: { livello: a.livello, inCarica: a.inCarica, collegata: a.inCarica } };
    globalThis.__bat = { chiusi: [], modalita: [], consigli: [], misure: 0 };
    // Otto ore: scarica, due ore di carica, poi quattro ore di scarica costante fino al livello di adesso.
    const punti = [];
    const tratto = (da, a2, l0, l1, s) => { for (let m = da; m <= a2; m += 3) punti.push([ora - (480 - m) * MIN, Math.round(l0 + ((l1 - l0) * (m - da)) / (a2 - da)), s]); };
    tratto(0, 117, 52, 31, 'b');
    if (a.inCarica) tratto(120, 480, 31, a.livello, 'c');
    else { tratto(120, 237, 31, 96, 'c'); tratto(240, 480, 96, a.livello, 'b'); }
    let giro = 0;
    let modo = 'bilanciata';
    const vivi = new Set(['ms-teams', 'spotify']);
    // Secondi di processore a ogni lettura: una prova li cambia per cambiare l'ordine delle righe.
    const pesi = globalThis.__bat.pesi = a.pesi;
    const cpu = {};
    const pc = {
      nuclei: 4,
      pannello: a.pannello,
      adesso: () => Date.now() + (globalThis.__bat.sposta || 0),
      // Spotify sta davanti, Teams dietro da quando si guarda.
      davanti: async () => ['f-spotify', 'f-teams'],
      async luminosita(n) { globalThis.__bat.luce = n; return { ok: true, luminosita: n }; },
      async misura() {
        giro += 1;
        globalThis.__bat.misure += 1;
        for (const [k, v] of Object.entries(pesi)) cpu[k] = (cpu[k] || 0) + v;
        const letta = { ...cpu };
        const ora1 = a.filoVero ? Date.now() : 1000 + giro * 10_000;
        if (a.misuraMs) await new Promise((r) => setTimeout(r, a.misuraMs));
        // Un sistema che non risponde, non un computer senza programmi.
        if (a.parziale) return null;
        const p = (pid, nome, titolo, altro) => ({ pid, padre: 0, nome, cpuS: letta[nome] || 0, gpuS: 0, memoriaMB: 420, nato: ora - 200 * MIN, app: titolo ? { chiave: nome, nome: titolo, chiudi: nome } : null, icona: null, finestre: [], ...altro });
        const tutti = [p(1, 'ms-teams', 'Microsoft Teams', { finestre: ['f-teams'], icona: a.icona }), p(2, 'spotify', 'Spotify', { finestre: ['f-spotify'] }), p(3, 'filo'), p(4, 'scheda'), p(6, 'indicizza')];
        return { ora: ora1, gpu: false, luminosita: globalThis.__bat.luce ?? 70, processi: tutti.filter((x) => !x.app || vivi.has(x.nome)) };
      },
      filo: a.filoVero ? undefined : () => ({
        ora: 1000 + giro * 10_000,
        processi: [{ pid: 3, cpuS: giro * 0.5, memoriaMB: 260 }, { pid: 4, cpuS: cpu.scheda || 0, memoriaMB: 610 }],
        schede: a.scheda == null || globalThis.__bat.senzaScheda ? [] : [{ id: a.scheda, nome: 'Il gioco del serpente', url: a.url, pid: [4], usata: ora - 90 * MIN, motivo: null, davanti: false }],
      }),
      async modalita(m = null) { if (m) { modo = m; globalThis.__bat.modalita.push(m); } return { ok: true, attuale: modo, disponibili: ['risparmio', 'bilanciata', 'prestazioni'], comandabile: a.comandabile }; },
      async salute() { return a.salute; },
      async chiudi(n) { globalThis.__bat.chiusi.push(n); if (!a.aperti) vivi.delete(typeof n === 'string' ? n : 'ms-teams'); return { ok: true, chiuso: !a.aperti && !a.sfondo, ...(a.sfondo ? { sfondo: true } : {}) }; },
    };
    const M = globalThis.SN_BATTERIA_MAIN;
    M._perProve.usaComputer(pc);
    // Tre ore fa, a home chiusa: da lì si conta chi è rimasto fermo.
    globalThis.__bat.sposta = -180 * MIN;
    await M.livelloLetto(globalThis.__pc.batteria);
    await new Promise((r) => setTimeout(r, 0));
    globalThis.__bat.sposta = 0;
    M._perProve.storia(a.senzaStoria ? [] : punti);
    globalThis.SN_BATTERIA_MAIN._perProve.usaModelloFinto(async (m) => { globalThis.__bat.consigli.push(JSON.stringify(m)); if (a.consiglio === null) throw new Error('giù'); return a.consiglio; });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    // Una lettura vera già partita verrebbe riusata al posto di quella finta: la seconda è di sicuro nuova.
    await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra();
  }, { resto: RESTO, livello, inCarica, scheda, url, consiglio, aperti, comandabile, salute, parziale, misuraMs, pannello, sfondo, filoVero, senzaStoria, icona, pesi: { 'ms-teams': 9, spotify: 2.2, scheda: 7, indicizza: 1.5, ...pesi } });
}

const fatti = (app) => app.evaluate(() => JSON.parse(JSON.stringify(globalThis.__bat)));
const voce = (page) => page.locator('#altro .dash-sis-voce[data-voce="batteria"]');
const appBat = (page) => page.locator('#batteriaApp');
const riga = (page, nome) => appBat(page).locator('.dash-bat-riga', { hasText: nome });
const modo = (page, id) => appBat(page).locator(`.dash-bat-modo[data-modalita="${id}"]`);
const tema = (page, t) => page.evaluate((theme) => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme } }), t);
// Il mouse altrove: sotto il puntatore le sezioni aspettano a cambiare.
const viaIlMouse = (page) => page.mouse.move(5, 5);

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_BATTERIA_MAIN._perProve.usaComputer(null);
    globalThis.SN_BATTERIA_MAIN._perProve.ripristina();
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

async function apri(page) {
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  await expect(appBat(page)).toBeVisible();
  await viaIlMouse(page);
}
async function misurata(page) {
  await expect(riga(page, 'Schermo')).toBeVisible({ timeout: 10_000 });
}

test('#2407 il clic sulla voce Batteria dà la colonna all\'app: livello, fino a che ora, curva, consumi, modalità e salute, al chiaro e al buio', async ({ app }) => {
  // L'icona di Teams la legge l'app vera: sul contenitore Linux da un file, sugli altri sistemi dal programma in corso.
  await computerFinto(app, { icona: process.platform === 'linux' ? resolve('assets', 'icons', 'icon-48.png') : process.execPath });
  const page = await home(app);
  await expect(voce(page)).toHaveText('62%', { timeout: 8_000 });
  await page.screenshot({ path: join(SHOTS, '2407-prima.png') });
  // L'attesa si misura: la stima è locale e si vede subito, i consumi dopo le due letture dei processi.
  const t0 = Date.now();
  await voce(page).click();
  await expect(appBat(page).locator('.dash-bat-frase')).toHaveText(/^Fino a(lle| domani alle) \d{2}:\d{2}, se continui così$/);
  const ms = Date.now() - t0;
  await misurata(page);
  test.info().annotations.push({ type: 'apertura dell\'app Batteria', description: `stima ${ms} ms, consumi ${Date.now() - t0} ms` });
  expect(ms).toBeLessThan(1500);
  await viaIlMouse(page);
  await expect(appBat(page).locator('.dash-bat-livello')).toHaveText('62%');
  await expect(page.locator('#right')).toHaveAttribute('data-app', 'batteria');
  await expect(page.locator('#altro')).toBeHidden();
  // La curva: i tratti a batteria e quello in carica, che non si distingue col solo colore.
  await expect(appBat(page).locator('path.dash-bat-linea')).toHaveCount(3);
  await expect(appBat(page).locator('path.dash-bat-linea.dash-bat-in-carica')).toHaveCount(1);
  await expect(appBat(page).locator('.dash-bat-fulmine')).toHaveCount(1);
  // I consumi: la parte più grossa prima, il totale è cento, e il titolo dice che è una stima.
  const parti = (await appBat(page).locator('.dash-bat-riga .dash-bat-numero').allTextContents()).map((x) => parseInt(x, 10));
  expect(parti.reduce((a, b) => a + b, 0)).toBe(100);
  // Il tasto sta dove ha senso: su chi è fermo da ore, non su quello che si sta usando.
  await expect(riga(page, 'Microsoft Teams')).toContainText('fermo da 3 ore');
  await expect(riga(page, 'Microsoft Teams').locator('.dash-bat-tasto')).toHaveText('Chiudi');
  await expect(riga(page, 'Spotify').locator('.dash-bat-tasto')).toHaveCount(0);
  await expect(riga(page, 'Spotify')).not.toContainText('fermo');
  // L'icona è quella del programma; chi non ce l'ha lascia il posto vuoto, invece di un disegno uguale per tutti.
  await expect.poll(() => riga(page, 'Microsoft Teams').locator('img.dash-bat-icona').evaluate((x) => x.naturalWidth)).toBeGreaterThan(0);
  await expect(riga(page, 'Spotify').locator('.dash-sis-disp-icona > *')).toHaveCount(0);
  await expect(appBat(page).locator('.dash-bt-titolo')).toHaveAttribute('title', /stima di Filo/);
  await expect(modo(page, 'bilanciata')).toHaveAttribute('aria-checked', 'true');
  await expect(appBat(page).locator('.dash-bat-salute')).toHaveText('Salute82%');
  await expect(appBat(page).locator('.dash-bat-salute')).toHaveAttribute('title', /82% di quando era nuova, dopo 312 cicli/);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, '2407-app-batteria.png') });
  // Il valore sotto il puntatore si legge sotto la curva.
  await appBat(page).locator('.dash-bat-disegno').hover({ position: { x: 60, y: 20 } });
  await expect(appBat(page).locator('.dash-bat-letto')).toHaveText(/^\d{2}:\d{2} · \d+%/);
  await viaIlMouse(page);
  await tema(page, 'dark');
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, '2407-app-batteria-scuro.png') });
  await tema(page, 'light');
});

test('#2407 Esc, la X, Indietro e il clic fuori tornano alla colonna di prima; il tasto destro sulla voce resta il riquadro rapido', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await page.keyboard.press('Escape');
  await expect(appBat(page)).toBeHidden();
  await expect(page.locator('#altro')).toBeVisible();
  await expect(page.locator('#right')).not.toHaveAttribute('data-app', /./);
  await expect(page.locator('#input')).toBeFocused();

  await apri(page);
  await appBat(page).locator('.dash-pannello-x').click();
  await expect(appBat(page)).toBeHidden();

  await apri(page);
  const indirizzo = page.url();
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs).emit('app-command', { preventDefault() {} }, 'browser-backward'); });
  await expect(appBat(page)).toBeHidden({ timeout: 5_000 });
  expect(page.url()).toBe(indirizzo);

  await apri(page);
  await page.locator('#input').click();
  await expect(appBat(page)).toBeHidden();

  // Aperta e chiusa in fretta: una misura che arriva dopo non riapre e non disegna.
  await apri(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(2_000);
  await expect(appBat(page)).toBeHidden();
  await expect(appBat(page).locator('*')).toHaveCount(0);

  await voce(page).click({ button: 'right' });
  await expect(page.locator('.dash-sis-box.sn-select-pop')).toBeVisible();
  await expect(appBat(page)).toBeHidden();
  await page.keyboard.press('Escape');
});

test('#2407 «Chiudi» su un programma chiede un secondo clic nello stesso punto, poi lo chiude e la riga se ne va', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await misurata(page);
  const tasto = riga(page, 'Microsoft Teams').locator('.dash-bat-tasto');
  const prima = await tasto.boundingBox();
  await tasto.click();
  await expect(tasto).toHaveText('Confermi?');
  const dopo = await tasto.boundingBox();
  // Il secondo clic cade nel punto del primo.
  const cx = prima.x + prima.width / 2;
  expect(cx > dopo.x && cx < dopo.x + dopo.width).toBe(true);
  expect((await fatti(app)).chiusi).toEqual([]);
  await tasto.click();
  await expect(riga(page, 'Microsoft Teams')).toHaveCount(0);
  expect((await fatti(app)).chiusi).toHaveLength(1);
  await expect(riga(page, 'Spotify')).toBeVisible();

  // Dal tasto destro: la stessa cosa, con la sua conferma che dice cosa si rischia; «Annulla» non chiude.
  await riga(page, 'Spotify').click({ button: 'right' });
  await menuDi(page).voce('Chiudi').first().click();
  expect(await confirmText(page)).toContain('salvalo prima');
  await clickConfirm(page, 'cancel');
  await expect(appBat(page)).toBeVisible();
  expect((await fatti(app)).chiusi).toHaveLength(1);
});

test('#2407 «Sospendi» ferma davvero una scheda pesante in sottofondo: resta al suo posto e si ricarica quando ci torni', async ({ app, openTab, testServer }) => {
  const url = testServer.html('<title>Il gioco del serpente</title><h1>Partita</h1>');
  await openTab(url);
  const pid = () => app.evaluate(({ BrowserWindow }, u) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.url === u);
    return t ? { id: t.id, ferma: !!t._rinviata, titolo: t.title } : null;
  }, url);
  await expect.poll(async () => (await pid())?.titolo).toBe('Il gioco del serpente');
  const { id } = await pid();
  await computerFinto(app, { scheda: id, url });
  await tornaAllaHome(app);
  const page = await home(app);
  await apri(page);
  const scheda = riga(page, 'Il gioco del serpente');
  await expect(scheda).toBeVisible({ timeout: 10_000 });
  await expect(scheda).toContainText('ferma da un\'ora');
  await page.screenshot({ path: join(SHOTS, '2407-app-batteria-scheda.png') });
  await scheda.locator('.dash-bat-tasto', { hasText: 'Sospendi' }).click();
  await expect(scheda).toHaveCount(0);
  await expect.poll(pid).toEqual({ id, ferma: true, titolo: 'Il gioco del serpente' });
  // Tornandoci la pagina c'è di nuovo.
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
  await expect.poll(() => app.evaluate(async ({ BrowserWindow }, i) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i);
    return t.view.webContents.executeJavaScript('document.querySelector("h1")?.textContent || ""').catch(() => '');
  }, id), { timeout: 15_000 }).toBe('Partita');
});

const tornaAllaHome = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const h = w._filoTabs.tabs.find((t) => String(t.url).startsWith('filo://newtab'));
  if (h) w._filoTabs.activate(h.id); else w._filoTabs.openTab('filo://newtab/', { activate: true });
});
// La scheda di una pagina, in qualunque finestra: gli indirizzi delle prove sono unici.
const schedaDi = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  for (const w of BrowserWindow.getAllWindows()) {
    const t = w._filoTabs && w._filoTabs.tabs.find((x) => x.url === u);
    if (t) return { id: t.id, ferma: !!t._rinviata, titolo: t.title, sporca: !!t.formDirty };
  }
  return null;
}, url);

test('#2407 una scheda con del testo non inviato non si sospende: dalla riga e in chat dice perché, e il testo è ancora lì', async ({ app, openTab, testServer }) => {
  const url = testServer.html('<title>Il gioco del serpente</title><textarea id="t"></textarea>');
  const pagina = await openTab(url);
  await pagina.locator('#t').click();
  await pagina.keyboard.type('Una risposta lunga che non ho ancora mandato');
  await expect.poll(async () => (await schedaDi(app, url))?.sporca, { timeout: 8_000 }).toBe(true);
  const { id } = await schedaDi(app, url);
  // Misurata prima che ci scrivesse: il controllo che conta è quello del momento del clic.
  await computerFinto(app, { scheda: id, url });
  await tornaAllaHome(app);
  const page = await home(app);
  await apri(page);
  const scheda = riga(page, 'Il gioco del serpente');
  await scheda.locator('.dash-bat-tasto', { hasText: 'Sospendi' }).click({ timeout: 10_000 });
  await expect(appBat(page).locator('.dash-sis-errore:visible')).toContainText('testo non ancora inviato');
  await expect(scheda).toBeVisible();
  const detta = await app.evaluate(() => globalThis.SN_BATTERIA_MAIN.comanda({ sospendi: 'serpente' }));
  expect(detta).toMatchObject({ ok: false, errore: 'testo' });
  expect((await schedaDi(app, url)).ferma).toBe(false);
  await expect(pagina.locator('#t')).toHaveValue('Una risposta lunga che non ho ancora mandato');
});

test('#2407 le schede le misura Filo dai loro processi: quella normale ha la sua riga con la memoria, quella in incognito non compare', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const lavora = (titolo) => testServer.html(`<title>${titolo}</title><script>setInterval(() => { const f = Date.now() + 60; while (Date.now() < f); }, 100);</script>`);
  const normale = lavora('Pagina che lavora');
  const segreta = lavora('Pagina segreta');
  await openTab(normale);
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs && x._filoTabs.tabs.length)), { timeout: 10_000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs)._filoTabs.openTab(u, { activate: true }); }, segreta);
  await expect.poll(async () => [(await schedaDi(app, normale))?.titolo, (await schedaDi(app, segreta))?.titolo], { timeout: 15_000 }).toEqual(['Pagina che lavora', 'Pagina segreta']);
  await computerFinto(app, { filoVero: true, misuraMs: 700, pesi: { 'ms-teams': 0, spotify: 0, scheda: 0, indicizza: 0 } });
  await tornaAllaHome(app);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).focus(); });
  const page = await paginaDellaScheda(app, await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activeId), (p) => p.url().startsWith('filo://newtab'));
  await apri(page);
  const sua = riga(page, 'Pagina che lavora');
  await expect(sua).toBeVisible({ timeout: 15_000 });
  const memoria = await sua.evaluate((r) => r._bat.memoriaMB);
  expect(memoria).toBeGreaterThan(10);
  await expect(sua).toHaveAttribute('title', /memoria \d+/);
  await expect(riga(page, 'segreta')).toHaveCount(0);
  const tutto = JSON.stringify(await app.evaluate(() => globalThis.SN_BATTERIA_MAIN.comanda({ misura: true })));
  expect(tutto).toContain('Pagina che lavora');
  expect(tutto).not.toContain('segreta');
  expect(tutto).not.toContain(segreta);
});

// Una misura subito, senza aspettare il giro: è quella che parte tornando sulla home.
async function rimisura(app, page) {
  const prima = (await fatti(app)).misure;
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(async () => (await fatti(app)).misure, { timeout: 10_000 }).toBeGreaterThanOrEqual(prima + 2);
  await page.waitForTimeout(600);
}

test('#2407 sotto il puntatore le righe e il suggerimento non si spostano: cambiano quando il mouse se ne va', async ({ app }) => {
  await computerFinto(app, { consiglio: LEGGE_CONSIGLIO });
  const page = await home(app);
  await apri(page);
  const c = appBat(page).locator('.dash-bat-consiglio');
  await expect(c).toBeVisible({ timeout: 10_000 });
  const nomi = () => appBat(page).locator('.dash-bat-riga .dash-sis-disp-nome').allTextContents();
  const prima = await nomi();
  expect(prima.indexOf('Microsoft Teams')).toBeLessThan(prima.indexOf('Spotify'));

  const tasto = riga(page, 'Microsoft Teams').locator('.dash-bat-tasto');
  // Finita l'entrata della colonna: prima il tasto si muove con lei.
  await appBat(page).evaluate((n) => Promise.all(document.getAnimations()
    .filter((a) => a.effect?.target?.contains(n) && a.effect.getComputedTiming().iterations !== Infinity)
    .map((a) => a.finished.catch(() => {}))));
  const dove = await tasto.boundingBox();
  await page.mouse.move(dove.x + dove.width / 2, dove.y + dove.height / 2);
  await app.evaluate(() => { Object.assign(globalThis.__bat.pesi, { 'ms-teams': 3, spotify: 14 }); });
  await rimisura(app, page);
  expect(await nomi()).toEqual(prima);
  expect(await tasto.boundingBox()).toEqual(dove);
  await viaIlMouse(page);
  await expect.poll(async () => { const l = await nomi(); return l.indexOf('Spotify') < l.indexOf('Microsoft Teams'); }).toBe(true);

  // Il suggerimento, che attaccata la spina non serve più, resta finché ci si sta sopra.
  await c.hover();
  await app.evaluate(async () => {
    globalThis.__pc = { ...globalThis.__pc, batteria: { livello: 62, inCarica: true, collegata: true } };
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  });
  await rimisura(app, page);
  await expect(c).toBeVisible();
  await viaIlMouse(page);
  await expect(c).toBeHidden();
});

test('#2407 la stima nasce dalle letture della batteria: senza storia non si sa, dopo qualche decina di minuti sì', async ({ app }) => {
  await computerFinto(app, { senzaStoria: true });
  const page = await home(app);
  await apri(page);
  const frase = appBat(page).locator('.dash-bat-frase');
  await expect(frase).toHaveText('Fra qualche minuto so quanto dura');
  await page.keyboard.press('Escape');
  // Un'ora di letture vere del lettore di sistema, con l'orologio che va avanti fra l'una e l'altra.
  await app.evaluate(async () => {
    const vera = Date.now;
    const fine = vera();
    globalThis.SN_BATTERIA_MAIN._perProve.storia([]);
    try {
      for (let i = 0; i <= 20; i += 1) {
        Date.now = () => fine - (60 - i * 3) * 60_000;
        globalThis.__pc = { ...globalThis.__pc, batteria: { livello: 82 - i, inCarica: false, collegata: false } };
        await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
        await new Promise((r) => setTimeout(r, 5));
      }
    } finally { Date.now = vera; }
  });
  await apri(page);
  await expect(frase).toHaveText(/^Fino a(lle| domani alle) \d{2}:\d{2}, se continui così$/);
  await expect(appBat(page).locator('path.dash-bat-linea')).toHaveCount(1);
});

test('#2407 lo schermo si abbassa dalla sua riga e dal tasto destro si rimette com\'era', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await misurata(page);
  const schermo = riga(page, 'Schermo');
  const peso = async () => parseInt(await schermo.locator('.dash-bat-numero').textContent(), 10);
  const prima = await peso();
  await schermo.locator('.dash-bat-tasto', { hasText: 'Abbassa' }).click();
  // Sotto il mouse il title lo prende il suggerimento di Filo.
  await viaIlMouse(page);
  await expect(schermo).toHaveAttribute('title', /Luminosità al 40%/);
  await expect(schermo.locator('.dash-bat-tasto')).toHaveCount(0);
  expect((await fatti(app)).luce).toBe(40);
  expect(await peso()).toBeLessThan(prima);
  await schermo.click({ button: 'right' });
  await menuDi(page).voce('Rimetti al 70%').first().click();
  await viaIlMouse(page);
  await expect(schermo).toHaveAttribute('title', /Luminosità al 70%/);
  expect((await fatti(app)).luce).toBe(70);
});

test('#2407 un programma che resta acceso accanto all\'orologio non passa per chiuso', async ({ app }) => {
  await computerFinto(app, { sfondo: true });
  const page = await home(app);
  await apri(page);
  const tasto = riga(page, 'Microsoft Teams').locator('.dash-bat-tasto');
  await tasto.click({ timeout: 10_000 });
  await tasto.click();
  await expect(page.getByText(/resta acceso in sottofondo e continua a consumare/).first()).toBeVisible();
  await expect(riga(page, 'Microsoft Teams')).toBeVisible();
});

test('#2407 la modalità si cambia dai suoi tasti e dal tasto destro; dove il sistema non la lascia cambiare lo dice', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await misurata(page);
  await modo(page, 'risparmio').click();
  await expect(modo(page, 'risparmio')).toHaveAttribute('aria-checked', 'true');
  await expect(modo(page, 'bilanciata')).toHaveAttribute('aria-checked', 'false');
  await appBat(page).locator('.dash-bat-modalita').click({ button: 'right', position: { x: 4, y: 6 } });
  // Una voce per ogni modalità che non c'è già, ognuna in vista.
  await expect(menuDi(page).voce('Metti bilanciata').first()).toBeVisible();
  await expect(menuDi(page).voce('Metti risparmio')).toHaveCount(0);
  await superficieDelMenu(page).screenshot({ path: join(SHOTS, '2407-menu-modalita.png') });
  await menuDi(page).voce('Metti prestazioni').first().click();
  await expect(modo(page, 'prestazioni')).toHaveAttribute('aria-checked', 'true');
  expect((await fatti(app)).modalita).toEqual(['risparmio', 'prestazioni']);
  await page.keyboard.press('Escape');

  await computerFinto(app, { comandabile: false, salute: null });
  await apri(page);
  await misurata(page);
  await expect(modo(page, 'bilanciata')).toHaveAttribute('aria-checked', 'true');
  await expect(modo(page, 'risparmio')).toHaveAttribute('title', /non si cambia/);
  // Una salute che il sistema non dice è un trattino, non uno zero.
  await expect(appBat(page).locator('.dash-bat-salute')).toHaveText('Salute–');
  await page.keyboard.press('Escape');

  // Come su un Mac: si legge soltanto, e il clic porta alle impostazioni del sistema.
  await computerFinto(app, { comandabile: false, pannello: 'mac-batteria' });
  await app.evaluate(({ shell }) => { globalThis.__aperti = []; globalThis.__vera = shell.openExternal; shell.openExternal = async (u) => { globalThis.__aperti.push(u); }; });
  await apri(page);
  await misurata(page);
  await modo(page, 'risparmio').click();
  await expect.poll(() => app.evaluate(() => globalThis.__aperti)).toEqual([expect.stringContaining('Battery-Settings')]);
  await app.evaluate(({ shell }) => { shell.openExternal = globalThis.__vera; });
  await expect(modo(page, 'bilanciata')).toHaveAttribute('aria-checked', 'true');
  expect((await fatti(app)).modalita).toEqual([]);
});

test('#2407 il suggerimento lo sceglie il modello, col guadagno e il suo tasto; «Non adesso» lo toglie, e si spegne', async ({ app }) => {
  await computerFinto(app, { consiglio: LEGGE_CONSIGLIO });
  const page = await home(app);
  await apri(page);
  const c = appBat(page).locator('.dash-bat-consiglio');
  await expect(c).toBeVisible({ timeout: 10_000 });
  await expect(c).toContainText('Teams è fermo da tre ore');
  await expect(c.locator('.dash-bat-guadagno')).toHaveText(/^circa .*(minut|or[ae]).* in più$/);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, '2407-app-batteria-consiglio.png') });
  await tema(page, 'dark');
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, '2407-app-batteria-consiglio-scuro.png') });
  await tema(page, 'light');

  await c.click({ button: 'right' });
  await menuDi(page).voce('Non adesso').first().click();
  await expect(c).toBeHidden();
  // Chiusa e riaperta: la mossa scartata non torna, e il modello non si richiama a ogni apertura.
  await page.keyboard.press('Escape');
  await apri(page);
  await misurata(page);
  await page.waitForTimeout(500);
  await expect(c).toBeHidden();
  expect((await fatti(app)).consigli).toHaveLength(1);

  // Fatta la cosa consigliata, il consiglio se ne va con la sua riga.
  await page.keyboard.press('Escape');
  await computerFinto(app, { consiglio: LEGGE_CONSIGLIO });
  await apri(page);
  await expect(c).toBeVisible({ timeout: 10_000 });
  await c.locator('.dash-bat-tasto').click();
  await c.locator('.dash-bat-tasto', { hasText: 'Confermi?' }).click();
  await expect(c).toBeHidden();
  await expect(riga(page, 'Microsoft Teams')).toHaveCount(0);
  expect((await fatti(app)).chiusi).toHaveLength(1);

  await appBat(page).locator('.dash-bat-testa').click({ button: 'right' });
  await menuDi(page).voce('Spegni i suggerimenti').first().click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).batteriaSuggerimenti)).toBe(false);
  await page.keyboard.press('Escape');
  await computerFinto(app, { consiglio: LEGGE_CONSIGLIO });
  await apri(page);
  await misurata(page);
  await page.waitForTimeout(800);
  await expect(c).toBeHidden();
  expect((await fatti(app)).consigli).toEqual([]);
});

test('#2407 senza suggerimento da dare, o col modello giù, l\'app resta intera e muta', async ({ app }) => {
  await computerFinto(app, { consiglio: null });
  const page = await home(app);
  await apri(page);
  await misurata(page);
  await expect.poll(async () => (await fatti(app)).consigli.length).toBe(1);
  await page.waitForTimeout(300);
  await expect(appBat(page).locator('.dash-bat-consiglio')).toBeHidden();
  await expect(appBat(page).locator('.dash-sis-errore:visible')).toHaveCount(0);
  await expect(riga(page, 'Microsoft Teams')).toBeVisible();
});

test('#2407 in carica dice quando è piena, e staccando la spina la frase cambia senza riaprire', async ({ app }) => {
  await computerFinto(app, { inCarica: true, livello: 70 });
  const page = await home(app);
  await apri(page);
  await expect(appBat(page).locator('.dash-bat-frase')).toHaveText(/^Piena (domani )?alle \d{2}:\d{2}/);
  await misurata(page);
  await app.evaluate(async () => {
    globalThis.__pc = { ...globalThis.__pc, batteria: { livello: 70, inCarica: false, collegata: false } };
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  });
  await expect(appBat(page).locator('.dash-bat-frase')).not.toHaveText(/^Piena/, { timeout: 8_000 });
});

test('#2407 «Perché consuma?» lo chiede a Filo senza passargli il titolo della pagina, e una riga si trascina in chat', async ({ app }) => {
  await computerFinto(app, { scheda: 'inventata' });
  const page = await home(app);
  await apri(page);
  const scheda = riga(page, 'Il gioco del serpente');
  await expect(scheda).toBeVisible({ timeout: 10_000 });
  await scheda.dragTo(page.locator('#input'));
  await expect(page.locator('#input')).toHaveValue(/Il gioco del serpente: circa il \d+% del consumo/);
  await page.locator('#input').fill('');
  await modelloFinto(app, [{ text: 'Il gioco disegna di continuo.' }]);
  await apri(page).catch(() => {});
  await expect(scheda).toBeVisible({ timeout: 10_000 });
  // Il clic sulla riga apre gli stessi comandi del tasto destro.
  await scheda.locator('.dash-sis-disp-nome').click();
  await menuDi(page).voce('Perché consuma?').first().click();
  await expect(page.getByText('Il gioco disegna di continuo.')).toBeVisible({ timeout: 15_000 });
  const domanda = page.getByText(/Perché la scheda di giochi\.example consuma la batteria\?/).first();
  await expect(domanda).toBeVisible();
  await expect(domanda).not.toContainText('serpente');
});

test('#2407 «Perché consuma?» su un programma porta il suo nome segnato come testo di altri, anche se aspetta nel campo', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  const teams = riga(page, 'Microsoft Teams');
  const chiediPerche = async () => {
    await expect(teams).toBeVisible({ timeout: 10_000 });
    await teams.click({ button: 'right' });
    await menuDi(page).voce('Perché consuma?').first().click();
  };
  const fonti = () => app.evaluate(async () => (await globalThis.SN_IL_FILO.chats()).flatMap((c) => (c.fonti || []).map((f) => f.chiave)));
  // Come il messaggio parte dalla pagina: di chi sono le parole di ogni domanda.
  const segnate = () => page.evaluate(() => threadHistory.filter((m) => m.role === 'user')
    .map((m) => [/Perché Microsoft Teams consuma/.test(m.text), m.daFuori === true]));
  await modelloFinto(app, [{ text: 'Teams tiene acceso il video.' }, { text: 'Come prima.' }]);
  await chiediPerche();
  await expect(page.getByText('Teams tiene acceso il video.')).toBeVisible({ timeout: 15_000 });
  await expect.poll(fonti).toContain('chat:testo-di-altri');
  expect(await segnate()).toEqual([[true, true]]);

  await page.evaluate(() => { sending = true; });
  if (!(await appBat(page).isVisible())) await apri(page);
  await chiediPerche();
  await expect(page.locator('#input')).toHaveValue(/Perché Microsoft Teams consuma/);
  await page.evaluate(() => { sending = false; });
  await page.locator('#input').press('Enter');
  await expect(page.getByText('Come prima.')).toBeVisible({ timeout: 15_000 });
  await expect.poll(segnate).toEqual([[true, true], [true, true]]);
});

test('#2407 a parole: «quanto mi dura?» ha la stima, «metti il risparmio» lo mette, chiudere un programma chiede conferma', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  // Prima il comando: dopo la lettura dei nomi dei programmi, che scrive altri, un comando aspetta la conferma.
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c2', name: 'BATTERIA', arguments: '{"modalita":"risparmio"}' }] },
  ]);
  await chiedi(page, 'metti il risparmio');
  await expect.poll(async () => (await fatti(app)).modalita, { timeout: 15_000 }).toEqual(['risparmio']);
  // Il turno si chiude con la riga di ciò che è stato fatto, senza un'altra chiamata al modello.
  await expect(page.locator('.dash-activity-row', { hasText: 'Modalità risparmio' }).first()).toBeAttached({ timeout: 15_000 });
  await ripristina(app);

  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'BATTERIA', arguments: '{}' }] },
    { text: 'Dura fino a stasera.' },
  ]);
  await chiedi(page, 'quanto mi dura la batteria?');
  await expect(page.getByText('Dura fino a stasera.')).toBeVisible({ timeout: 15_000 });
  const dette = await app.evaluate(() => JSON.stringify(globalThis.__chatFinta_calls));
  // La stima c'è già nello stato, e l'azione porta chi consuma.
  expect(dette).toContain('Durata: ');
  expect(dette).toContain('Microsoft Teams');
  await ripristina(app);

  const esegui = (azione, opts) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a.azione, a.opts), { azione, opts });
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ autonomia: 'conservativo' }));
  // Quello che non si può chiudere lo dice subito, invece di chiedere un sì che non serve.
  const sistema = await esegui({ type: 'BATTERIA', chiudi: 'indicizza' }, {});
  expect(sistema.needsConfirm || false).toBe(false);
  expect(JSON.stringify(sistema)).toContain('è una parte del sistema');
  const chiesta = await esegui({ type: 'BATTERIA', chiudi: 'teams' }, {});
  expect(chiesta.executed).toBe(false);
  expect(chiesta.describe).toContain('Microsoft Teams');
  expect((await fatti(app)).chiusi).toEqual([]);
  const fatta = await esegui({ type: 'BATTERIA', chiudi: 'teams' }, { confirmed: true });
  expect(fatta.executed).toBe(true);
  expect((await fatti(app)).chiusi).toHaveLength(1);
});

test('#2407 su un computer senza batteria la voce non c\'è e l\'app non si apre', async ({ app }) => {
  await computerFinto(app);
  await app.evaluate(async () => {
    globalThis.__pc = { ...globalThis.__pc, batteria: null };
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  });
  const page = await home(app);
  await expect(page.locator('#altro .dash-sis-voce[data-voce="rete"]')).toBeVisible({ timeout: 8_000 });
  await expect(voce(page)).toBeHidden();
  await page.evaluate(() => window.SN_DASH_BATTERIA.apri());
  await expect(appBat(page)).toBeHidden();
  await expect(page.locator('#altro')).toBeVisible();
});

test('#2407 se il sistema non dice gli altri programmi restano Filo e lo schermo, e il titolo lo dice', async ({ app }) => {
  await computerFinto(app, { parziale: true });
  const page = await home(app);
  await apri(page);
  await misurata(page);
  await expect(riga(page, 'Microsoft Teams')).toHaveCount(0);
  await expect(appBat(page).locator('.dash-bt-titolo')).toHaveAttribute('title', /non ha detto quanto lavorano gli altri programmi/);
});
