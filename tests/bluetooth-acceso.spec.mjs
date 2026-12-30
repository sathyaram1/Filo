// #2398 — un dispositivo Bluetooth abbinato che si accende: con niente che suona Filo lo collega e lo dice con Annulla;
// con la cassa collegata chiede, e «Collega» stacca la cassa, collega le cuffie e ci porta l'audio. La scelta per un
// dispositivo solo si dà dal tasto destro della riga e si vede in Preferenze. Computer e sonda sono finti nel main.

import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { home, ripristina } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const SHOTS = join('tests', '.shots');
const CUFFIE = 'AA:BB:CC:00:00:01';
const CASSA = 'AA:BB:CC:00:00:02';
const MOUSE = 'AA:BB:CC:00:00:03';
const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};
const dispositivi = ({ cassaCollegata }) => [
  { indirizzo: CUFFIE, nome: 'i17', collegato: false, classe: 0x240418 },
  { indirizzo: CASSA, nome: 'TREVI XF 480', collegato: cassaCollegata, classe: 0x240414 },
  { indirizzo: MOUSE, nome: 'MX Master 3', collegato: true, classe: 0x002580 },
];

// Il computer finto: elenco, collegamenti e uscita audio; il lettore dice i nomi dei collegati come quello vero. La
// sonda dice presente chi sta in __vicini, con la home in vista.
async function computerFinto(app, { cassaCollegata = false } = {}) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__pcChiamate = [];
    globalThis.__vicini = new Set();
    const disp = a.disp.map((d) => ({ ...d }));
    const nomiCollegati = () => disp.filter((d) => d.collegato).map((d) => d.nome);
    globalThis.__pc.bluetooth.dispositivi = nomiCollegati();
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { traccia('btElenco'); return { ok: true, acceso: true, dispositivi: disp.map((d) => ({ ...d })) }; },
      async btCollega(p) {
        traccia('btCollega', p);
        const d = disp.find((x) => x.indirizzo === p.indirizzo);
        if (!d) return { ok: false, errore: 'nessun-dispositivo' };
        d.collegato = p.collega;
        globalThis.__pc.bluetooth.dispositivi = nomiCollegati();
        return { ok: true, collegato: p.collega };
      },
      async btUscita(p) { traccia('btUscita', p); return { ok: true, uscita: 'spostata' }; },
      async btDimentica(p) { traccia('btDimentica', p); return { ok: true }; },
      async btCerca() { return { ok: true, acceso: true, dispositivi: [] }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    globalThis.SN_BLUETOOTH_ACCESI._perProve.azzera();
    globalThis.SN_DISPOSITIVI_VICINI.usaSonda(async (ind) => ({ presente: globalThis.__vicini.has(ind) }), { homeInVista: () => true });
    await globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'bluetooth', elenca: true });
  }, { stato: PARTENZA, disp: dispositivi({ cassaCollegata }) });
}

const chiamate = (app, nome) => app.evaluate((_e, n) => globalThis.__pcChiamate.filter((c) => c[0] === n).map((c) => c[1]), nome);
// Un giro della sonda finché il dispositivo ha la sua risposta: spento al primo, poi acceso.
async function sondato(app, ind, presente) {
  await app.evaluate((_e, { ind, presente }) => { if (presente) globalThis.__vicini.add(ind); else globalThis.__vicini.delete(ind); }, { ind, presente });
  await expect.poll(() => app.evaluate(async (_e, { ind, presente }) => {
    const V = globalThis.SN_DISPOSITIVI_VICINI;
    await V._perProve.giroSonda();
    const v = V._perProve.archivio().bt[ind];
    return !!(v && v.sonda && v.sonda.presente === presente);
  }, { ind, presente }), { timeout: 10_000 }).toBe(true);
}

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_DISPOSITIVI_VICINI._perProve.ripristina();
    globalThis.SN_BLUETOOTH_ACCESI._perProve.azzera();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('#2398 cuffie accese mentre suona la cassa: compare «Collego … al posto di …?», e Collega passa l\'audio alle cuffie', async ({ app, avvisi, shell }) => {
  await computerFinto(app, { cassaCollegata: true });
  await home(app);
  await sondato(app, CUFFIE, false);
  const inizio = Date.now();
  await sondato(app, CUFFIE, true);
  const vista = await avvisi();
  const domanda = vista.locator('.shell-notif.show', { hasText: 'al posto di' });
  await expect(domanda).toBeVisible({ timeout: 10_000 });
  // L'attesa si misura: dalla sonda che lo vede acceso al toast.
  console.log(`[2398] dalla sonda al toast: ${Date.now() - inizio} ms`);
  await expect(domanda.locator('.shell-notif-msg')).toHaveText(/^Collego .+ al posto di .+\?$/);
  expect(await chiamate(app, 'btCollega')).toEqual([]);
  mkdirSync(SHOTS, { recursive: true });
  await vista.screenshot({ path: join(SHOTS, '2398-toast-chiede.png') });
  await shell.emulateMedia({ colorScheme: 'dark' });
  await vista.screenshot({ path: join(SHOTS, '2398-toast-chiede-scuro.png') });
  await shell.emulateMedia({ colorScheme: 'light' });

  await domanda.locator('.shell-notif-action', { hasText: 'Collega' }).click();
  await expect.poll(() => chiamate(app, 'btCollega')).toEqual([{ indirizzo: CASSA, collega: false }, { indirizzo: CUFFIE, collega: true }]);
  expect(await chiamate(app, 'btUscita')).toEqual([{ indirizzo: CUFFIE, nome: 'i17' }]);
  await expect(vista.locator('.shell-notif.show .shell-notif-msg', { hasText: /^Audio su / })).toBeVisible({ timeout: 10_000 });
  await vista.screenshot({ path: join(SHOTS, '2398-toast-collegato.png') });
});

test('#2398 cuffie accese con niente che suona: Filo le collega da solo, porta lì l\'audio, e Annulla le scollega', async ({ app, avvisi }) => {
  await computerFinto(app, { cassaCollegata: false });
  await home(app);
  await sondato(app, CUFFIE, false);
  await sondato(app, CUFFIE, true);
  await expect.poll(() => chiamate(app, 'btCollega')).toEqual([{ indirizzo: CUFFIE, collega: true }]);
  expect(await chiamate(app, 'btUscita')).toEqual([{ indirizzo: CUFFIE, nome: 'i17' }]);
  const vista = await avvisi();
  const fatto = vista.locator('.shell-notif.show', { hasText: 'Audio su' });
  await expect(fatto).toBeVisible({ timeout: 10_000 });
  await fatto.locator('.shell-notif-action', { hasText: 'Annulla' }).click();
  await expect.poll(() => chiamate(app, 'btCollega')).toEqual([{ indirizzo: CUFFIE, collega: true }, { indirizzo: CUFFIE, collega: false }]);
  // Ancora accese: per loro non si richiede niente.
  await sondato(app, CUFFIE, true);
  expect((await chiamate(app, 'btCollega')).length).toBe(2);
});

test('#2398 «Quando si accende: niente» dal tasto destro sulla cassa: accesa non chiede niente, e la scelta sta in Preferenze', async ({ app, openTab }) => {
  await computerFinto(app, { cassaCollegata: false });
  const page = await home(app);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="bluetooth"]');
  await expect(voce).toBeVisible({ timeout: 8_000 });
  await voce.click();
  const app_ = page.locator('#bluetoothApp');
  const cassa = app_.locator(`.dash-sis-disp[data-indirizzo="${CASSA}"]`);
  await expect(cassa).toBeVisible({ timeout: 8_000 });
  await cassa.click({ button: 'right' });
  // Le due scelte che non valgono adesso; il mouse non ne ha (lo collega il sistema).
  await expect(menuDi(page).voce('Quando si accende: chiedi').first()).toBeVisible();
  await expect(menuDi(page).voce('Quando si accende: collegalo')).toHaveCount(0);
  await menuDi(page).voce('Quando si accende: chiedi').first().hover();
  await page.screenshot({ path: join(SHOTS, '2398-menu-riga.png') });
  await menuDi(page).voce('Quando si accende: niente').first().click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).bluetoothAccesiPer)).toEqual({ [CASSA]: 'niente' });
  await page.keyboard.press('Escape');
  const mouse = app_.locator(`.dash-sis-disp[data-indirizzo="${MOUSE}"]`);
  await mouse.click({ button: 'right' });
  await expect(menuDi(page).voce('Copia il nome').first()).toBeVisible();
  await expect(menuDi(page).voce(/Quando si accende/)).toHaveCount(0);
  await page.keyboard.press('Escape');

  await sondato(app, CASSA, false);
  await sondato(app, CASSA, true);
  await app.evaluate(() => globalThis.SN_BLUETOOTH_ACCESI._perProve.decisa());
  expect(await chiamate(app, 'btCollega')).toEqual([]);

  // In Preferenze si vede, e togliendola vale di nuovo quella per tutti.
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.evaluate(() => { for (const el of document.querySelectorAll('.solo-windows')) el.hidden = false; });
  const righe = pref.locator('#bluetoothAccesiPer .mem-riga');
  await expect(righe).toHaveCount(1, { timeout: 10_000 });
  await expect(righe.first()).toContainText('Filo non fa niente');
  await pref.locator('#bluetoothAccesi').scrollIntoViewIfNeeded();
  await pref.screenshot({ path: join(SHOTS, '2398-preferenze.png') });
  await righe.first().locator('.mem-via').click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).bluetoothAccesiPer)).toEqual({});
});
