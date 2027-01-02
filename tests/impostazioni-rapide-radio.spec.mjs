// #874.3 — Bluetooth, Wi-Fi e muto nella carta «Impostazioni rapide»: lo stesso comando dei riquadri delle voci e della
// chat, e lo stesso stato nei due posti. Il computer è finto nel main (lettore ed esecutore cambiano lo stesso oggetto).

import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { conLeCarteSotto } from './helpers/tastiHome.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};

async function computerFinto(app, { negato = null, elenchiFermi = false } = {}) {
  await app.evaluate(async (_, a) => {
    // Gli elenchi rileggono anche la radio: fermi, la radio resta quella di prima della pausa.
    const elenco = (v) => (a.elenchiFermi ? new Promise(() => {}) : Promise.resolve(v));
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__pcChiamate = [];
    const pc = globalThis.__pc;
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async volume(p) {
        globalThis.__pcChiamate.push(['volume', p]);
        const prima = pc.volume.livello;
        if (p.muto != null) pc.volume.muto = p.muto;
        return { ok: true, volume: pc.volume.livello, muto: pc.volume.muto, prima };
      },
      async radio(p) {
        globalThis.__pcChiamate.push(['radio', p]);
        if (a.negato) return { ok: false, errore: a.negato };
        if (p.radio === 'wifi') {
          pc.wifi.acceso = p.acceso;
          pc.rete = p.acceso ? { online: true, tipo: 'wifi', nome: 'Casa' } : { online: false };
        } else pc.bluetooth = { acceso: p.acceso, dispositivi: [] };
        return { ok: true, acceso: p.acceso };
      },
      btElenco() { return elenco({ ok: true, acceso: pc.bluetooth.acceso, dispositivi: [] }); },
      wifiElenco() { return elenco({ ok: true, acceso: pc.wifi.acceso, reti: [], attuale: null }); },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  }, { stato: PARTENZA, negato, elenchiFermi });
}

const chiamate = (app) => app.evaluate(() => globalThis.__pcChiamate.filter((c) => !/Elenco$/.test(c[0])));
const carta = (page) => page.locator('article.dash-carta', { has: page.locator('.dash-pastiglia', { hasText: 'Tema scuro' }) });
const pastiglia = (page, cosa) => carta(page).locator(`.dash-pastiglia[data-sistema="${cosa}"]`);
const voce = (page, v) => page.locator(`#altro .dash-sis-voce[data-voce="${v}"]`);

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
  }).catch(() => {});
});

test('la carta ha Bluetooth, Wi-Fi e muto; premere Bluetooth spegne il computer finto e la voce della griglia lo segue', async ({ app }) => {
  await computerFinto(app);
  const page = await conLeCarteSotto(app, await home(app));
  for (const [cosa, nome] of [['bluetooth', 'Bluetooth'], ['wifi', 'Wi-Fi'], ['muto', 'Muto']]) {
    await expect(pastiglia(page, cosa)).toHaveText(nome, { timeout: 10_000 });
    const t = await pastiglia(page, cosa).getAttribute('title');
    expect(t.split(':')[0].trim().split(/\s+/).length, `hover di ${cosa}: «${t}»`).toBeLessThanOrEqual(2);
  }
  await expect(pastiglia(page, 'bluetooth')).toHaveAttribute('aria-pressed', 'true');
  await expect(pastiglia(page, 'wifi')).toHaveAttribute('aria-pressed', 'true');
  await expect(pastiglia(page, 'muto')).toHaveAttribute('aria-pressed', 'false');

  const inizio = Date.now();
  await pastiglia(page, 'bluetooth').click();
  await expect(pastiglia(page, 'bluetooth')).toHaveAttribute('aria-pressed', 'false');
  console.log(`[misura] Bluetooth spento dalla carta in ${Date.now() - inizio} ms (computer finto)`);
  // La stessa richiesta che manda il riquadro della voce.
  expect(await chiamate(app)).toEqual([['radio', { radio: 'bluetooth', acceso: false }]]);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('data-stato', 'spento', { timeout: 5_000 });

  // Muto e Wi-Fi: un clic, lo stato nella carta e nella voce.
  await pastiglia(page, 'muto').click();
  await expect(pastiglia(page, 'muto')).toHaveAttribute('aria-pressed', 'true');
  await expect(voce(page, 'volume')).toHaveAttribute('title', 'Muto', { timeout: 5_000 });
  await pastiglia(page, 'wifi').click();
  await expect(pastiglia(page, 'wifi')).toHaveAttribute('aria-pressed', 'false');
  expect((await chiamate(app)).slice(1)).toEqual([['volume', { muto: true }], ['radio', { radio: 'wifi', acceso: false }]]);
});

test('il riquadro della voce e la carta sono lo stesso interruttore: acceso da una parte, si vede dall\'altra; tasto destro come gli altri', async ({ app }) => {
  await computerFinto(app);
  const page = await conLeCarteSotto(app, await home(app));
  await expect(pastiglia(page, 'bluetooth')).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  // Dal riquadro della voce (la strada che già c'era) si spegne: la carta lo sa.
  await voce(page, 'bluetooth').click({ button: 'right' });
  await page.locator('.dash-sis-box .sn-select-option', { hasText: /Spegni/ }).first().click();
  await expect(pastiglia(page, 'bluetooth')).toHaveAttribute('aria-pressed', 'false', { timeout: 5_000 });
  await page.keyboard.press('Escape');
  // Tasto destro sulla pastiglia: la sua azione, come per Tema scuro.
  await pastiglia(page, 'bluetooth').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await menu.locator('.sn-menu-griglia [data-sn-verbo="switchOn"]').click();
  await expect(pastiglia(page, 'bluetooth')).toHaveAttribute('aria-pressed', 'true', { timeout: 5_000 });
  expect((await chiamate(app)).map((c) => c[1].acceso)).toEqual([false, true]);
});

test('un comando rifiutato dal sistema lo dice e lascia lo stato com\'era', async ({ app }) => {
  await computerFinto(app, { negato: 'accesso-DeniedByUser' });
  const page = await conLeCarteSotto(app, await home(app));
  await expect(pastiglia(page, 'wifi')).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await pastiglia(page, 'wifi').click();
  await expect(page.getByText('Windows non lascia a Filo accendere e spegnere le radio.', { exact: false }).first()).toBeVisible({ timeout: 5_000 });
  await expect(pastiglia(page, 'wifi')).toHaveAttribute('aria-pressed', 'true');

  // #3111 — anche un comando che si rompe nel main, e torna senza una frase, lo dice.
  await app.evaluate(() => {
    const C = process.mainModule.require(`${process.cwd()}/src/main/services/comandiSistema.js`);
    const vera = C.comanda;
    C.comanda = async () => { C.comanda = vera; throw new Error('rotto per prova'); };
  });
  await pastiglia(page, 'bluetooth').click();
  await expect(page.getByText('Filo non ha risposto: riprova.').first()).toBeVisible({ timeout: 5_000 });
  await expect(pastiglia(page, 'bluetooth')).toHaveAttribute('aria-pressed', 'true');
});

// #1696.1 — dopo una pausa, finché Filo non ha riletto le radio, l'interruttore Wi-Fi dice quello che dicono la voce e il
// suo riquadro (collegati al Wi-Fi: acceso), e un clic solo lo spegne.
test('dopo una pausa, collegati al Wi-Fi: l\'interruttore è acceso come la voce e un clic lo spegne', async ({ app }) => {
  await computerFinto(app, { elenchiFermi: true });
  const page = await conLeCarteSotto(app, await home(app));
  await expect(pastiglia(page, 'wifi')).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  // Il lettore ha dormito: la lettura che riparte tarda, e lo stato di prima della pausa ha le radio da rileggere.
  await app.evaluate(() => {
    globalThis.__libera = null;
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(() => new Promise((r) => { globalThis.__libera = () => r(globalThis.__pc); }));
    globalThis.SN_SISTEMA_MAIN._perProve.invecchia(5 * 60 * 1000);
  });
  await page.reload();
  await expect(voce(page, 'rete')).toHaveAttribute('aria-label', /^Collegato al Wi-Fi/, { timeout: 10_000 });
  await expect(pastiglia(page, 'bluetooth')).toHaveAttribute('aria-pressed', 'mixed');
  await expect(pastiglia(page, 'wifi')).toHaveAttribute('aria-pressed', 'true');
  // #2400 — il clic apre l'app Wi-Fi: il riquadro rapido è al tasto destro.
  await voce(page, 'rete').click({ button: 'right' });
  await expect(page.locator('.dash-sis-box .sn-select-option', { hasText: 'Spegni il Wi-Fi' })).toBeVisible();
  await page.keyboard.press('Escape');
  await pastiglia(page, 'wifi').click();
  await expect(pastiglia(page, 'wifi')).toHaveAttribute('aria-pressed', 'false', { timeout: 5_000 });
  expect(await chiamate(app)).toEqual([['radio', { radio: 'wifi', acceso: false }]]);
  await app.evaluate(() => globalThis.__libera && globalThis.__libera());
});

for (const tema of ['light', 'dark']) {
  test(`aspetto della carta con i tre interruttori, tema ${tema === 'dark' ? 'scuro' : 'chiaro'}`, async ({ app }) => {
    await computerFinto(app);
    const page = await conLeCarteSotto(app, await home(app));
    await page.evaluate((t) => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: t } }), tema);
    await expect(pastiglia(page, 'muto')).toBeVisible({ timeout: 10_000 });
    await pastiglia(page, 'bluetooth').click();
    await expect(pastiglia(page, 'bluetooth')).toHaveAttribute('aria-pressed', 'false');
    await page.mouse.move(0, 0);
    await carta(page).screenshot({ path: `tests/.shots/874-impostazioni-rapide-${tema}.png` });
    await page.screenshot({ path: `tests/.shots/874-home-${tema}.png` });
  });
}
