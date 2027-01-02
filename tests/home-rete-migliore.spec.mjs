// #4309 — il cambio automatico della rete e lo storico come li vede l'utente: l'app Wi-Fi della home (la frase, «Torna a
// …», «Come va», «Non passare mai…»), le Preferenze, la pagina d'errore. La regia è quella vera su un computer finto col
// suo orologio; le regole con tutte le letture stanno in tests/unit/reteMigliore.test.mjs.

import { join, resolve } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home, ripristina } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const SHOTS = join('tests', '.shots');
const NOMI = { 'TIM-1234': ['Casa', 'casa'], 'Ripetitore-G': ['Garage', 'casa'], 'iPhone di Aldo': ['iPhone di Aldo', 'hotspot'] };
const RETI = ['TIM-1234', 'Ripetitore-G', 'iPhone di Aldo'];
const SEGNALI = { 'TIM-1234': 60, 'Ripetitore-G': 85, 'iPhone di Aldo': 95 };

// `globalThis.__rete`: { attuale, ora, come (rete → ms di Internet, null se non arriva), vivo (il router risponde), collegate }.
async function computerFinto(app) {
  await app.evaluate(async (_e, a) => {
    await globalThis.SN_RETI_WIFI.segnaLetta();
    // Lo storico va a ore: a cavallo di due, la misura di adesso finirebbe già nel «di solito».
    const S = { attuale: 'TIM-1234', ora: new Date().setMinutes(5), come: { 'TIM-1234': 20, 'Ripetitore-G': 20, 'iPhone di Aldo': 20 }, vivo: true, collegate: [] };
    globalThis.__rete = S;
    const stato = () => ({
      batteria: { livello: 70, inCarica: false, collegata: false }, rete: { online: true, tipo: 'wifi', nome: S.attuale },
      bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 25, muto: false }, wifi: { acceso: true },
    });
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() {
        return { ok: true, acceso: true, attuale: S.attuale, reti: a.reti.map((nome) => ({ nome, attiva: nome === S.attuale })),
          scansione: a.reti.map((ssid) => ({ ssid, segnale: a.segnali[ssid], sicurezza: 'personale' })) };
      },
      async wifiCollega(p) { S.collegate.push(p.rete); S.attuale = p.rete; return { ok: true, confermato: true }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => stato());
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(async (messaggi) => {
      const k = Object.keys(a.nomi).find((n) => messaggi[1].content.includes(`Nome della rete: ${n}`));
      return k ? JSON.stringify({ nome: a.nomi[k][0], icona: a.nomi[k][1] }) : '{}';
    });
    const C = globalThis.SN_COMANDI_SISTEMA;
    const elenco = async () => { const r = await C.comanda({ cosa: 'wifi', elenca: true }); return [...r.elenco, ...(r.nuove || [])]; };
    // Lo storico di una settimana: il ripetitore va bene, tre cadute di Casa.
    const R = globalThis.SN_RETE_MIGLIORE;
    const sto = R.vuoto();
    for (let g = 7; g > 0; g -= 1) {
      for (let i = 0; i < 20; i += 1) for (const n of a.reti.slice(0, 2)) R.registra(sto, n, { quante: 3, persi: 0, ms: 22 }, S.ora - g * 86_400_000 + i * 20_000);
      R.registraVelocita(sto, 'TIM-1234', 10_000_000, S.ora - g * 86_400_000);
      if (g < 4) R.registraCaduta(sto, 'TIM-1234', S.ora - g * 86_400_000);
    }
    process.mainModule.require(a.modulo).avvia({ computer: {
      ora: () => S.ora, presente: () => true, letto: () => Infinity,
      rete: () => ({ online: true, tipo: 'wifi', nome: S.attuale }), schede: () => ({ firma: S.attuale, vpn: false }),
      router: async () => ({ ok: S.vivo, ms: S.vivo ? 3 : null }), trovaRouter: async () => ({ ip: '192.168.1.1', fisico: S.attuale }),
      internet: async (n) => Array.from({ length: n }, () => ({ ok: S.come[S.attuale] !== null, ms: S.come[S.attuale] })),
      traffico: async () => 0, microfono: async () => S.mic === true, scaricoDaCapo: () => false, portale: async () => null,
      elenco, profili: async () => ({ consumo: [], protette: a.reti }), carica: async () => ({ sto }), salva: async () => {},
      collega: (nome, voce, vale) => process.mainModule.require(a.comandi).passaARete(voce, vale),
      impostazioni: async () => { const s = await globalThis.SN_STORAGE.getSettings(); return { cfg: R.normalizza(s.reteMigliore), escluse: s.wifiEscluse || {} }; },
      cambiato: async () => { await elenco(); globalThis.SN_RETI_WIFI.avvisa(); }, fraseCambiata: () => globalThis.SN_RETI_WIFI.avvisa(),
    } });
  }, { reti: RETI, segnali: SEGNALI, nomi: NOMI, modulo: resolve('src', 'main', 'services', 'reteMiglioreComputer.js'), comandi: resolve('src', 'main', 'services', 'comandiSistema.js') });
}
const metti = (app, cambio) => app.evaluate((_e, c) => Object.assign(globalThis.__rete, c), cambio);
/** Fa passare `secondi` per la regia, un passo ogni due. */
const passano = (app, secondi) => app.evaluate(async (_e, n) => {
  const g = globalThis.SN_RETE_MIGLIORE_MAIN.regia();
  for (let i = 0; i < n; i += 2) { globalThis.__rete.ora += 2000; await g.passo(); await new Promise((r) => setTimeout(r, 5)); }
}, secondi);
const collegate = (app) => app.evaluate(() => globalThis.__rete.collegate);
const appWifi = (page) => page.locator('#wifiApp');
const riga = (page, rete) => appWifi(page).locator(`.dash-wifi-rete[data-rete="${rete}"]`);
const frase = (page, rete) => riga(page, rete).locator('.dash-rete-stato');

async function apri(app) {
  const page = await home(app);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="rete"]');
  await expect(voce).toBeVisible({ timeout: 8_000 });
  await voce.click();
  await expect(riga(page, 'TIM-1234').locator('.dash-sis-disp-nome')).toHaveText('Casa', { timeout: 8_000 });
  await expect(riga(page, 'Ripetitore-G').locator('.dash-sis-disp-nome')).toHaveText('Garage', { timeout: 8_000 });
  // Una frase nuova aspetta che il puntatore lasci la riga che sposterebbe.
  await page.mouse.move(5, 5);
  return page;
}

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_RETE_MIGLIORE_MAIN.ferma();
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_RETI_WIFI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('#4309 la rete di casa va male: Filo passa al ripetitore e non all\'hotspot, «Torna a» la riprende, e scelta a mano resta anche se è lenta', async ({ app }) => {
  await computerFinto(app);
  const page = await apri(app);
  await passano(app, 20);
  await expect(frase(page, 'TIM-1234')).toHaveCount(0);
  await metti(app, { come: { 'TIM-1234': 900, 'Ripetitore-G': 20, 'iPhone di Aldo': 20 } });
  await passano(app, 20);
  expect(await collegate(app)).toEqual([]);
  await expect(frase(page, 'TIM-1234')).toHaveText('Lenta', { timeout: 8_000 });
  await passano(app, 30);
  expect(await collegate(app)).toEqual(['Ripetitore-G']);
  await expect(riga(page, 'Ripetitore-G')).toHaveClass(/dash-sis-attuale/, { timeout: 8_000 });
  const torna = appWifi(page).locator('.dash-rete-torna');
  await expect(torna).toHaveText('Torna a «Casa»', { timeout: 8_000 });
  await expect(torna).toHaveAttribute('title', /^Casa era lenta da \d+ secondi$/);
  await passano(app, 30);
  // «Perché hai cambiato rete?»: ciò che il modello riceve ha il motivo e la rete a cui tornare, coi nomi mostrati.
  const chat = await app.evaluate((_e, f) => process.mainModule.require(f).leggi(), resolve('src', 'main', 'services', 'reteMiglioreChat.js'));
  const detto = [...chat.righe, ...chat.nomi].join('\n');
  expect(detto).toMatch(/Da Casa a Garage: Casa era lenta da \d+ secondi/);
  expect(detto).toContain('La rete di prima, a cui si può tornare: Casa');
  expect(detto).toMatch(/iPhone di Aldo;.*hotspot di un telefono/);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, '4309-torna.png') });
  await riga(page, 'Ripetitore-G').click({ button: 'right' });
  await expect(menuDi(page).voce('Torna a «Casa»').first()).toBeVisible();
  await page.keyboard.press('Escape');

  await torna.click();
  await expect(riga(page, 'TIM-1234')).toHaveClass(/dash-sis-attuale/, { timeout: 8_000 });
  await expect(torna).toHaveCount(0);
  await page.mouse.move(5, 5);
  await passano(app, 120);
  expect(await collegate(app)).toEqual(['Ripetitore-G', 'TIM-1234']);
  await expect(frase(page, 'TIM-1234')).toHaveText('Lenta. Non cambio: l\'hai scelta tu', { timeout: 8_000 });
  await expect(frase(page, 'TIM-1234')).toHaveAttribute('title', /Di solito risponde in 22 ms/);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.waitForTimeout(600);
  await appWifi(page).screenshot({ path: join(SHOTS, '4309-frase-scuro.png') });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'light' } }));
});

test('#4309 «Come va» dice come va una rete e si cancella con ritorno; «Non passare mai» ferma il cambio e si toglie in Preferenze; l\'interruttore sta anche nel riquadro', async ({ app, openTab }) => {
  await computerFinto(app);
  const page = await apri(app);
  await riga(page, 'TIM-1234').click({ button: 'right' });
  await menuDi(page).voce('Come va').first().click();
  const box = appWifi(page).locator('.dash-rete-comeva');
  await expect(box).toContainText('80 Mbit/s', { timeout: 8_000 });
  await expect(box).toContainText('22 ms');
  await page.waitForTimeout(300);
  await appWifi(page).screenshot({ path: join(SHOTS, '4309-come-va.png') });
  // Trascinato in chat porta il contenuto.
  await box.dragTo(page.locator('#input'));
  await expect(page.locator('#input')).toHaveValue(/Come va la rete Wi-Fi Casa[\s\S]*80 Mbit\/s/);
  await page.locator('#input').fill('');
  await box.click({ button: 'right' });
  await menuDi(page).voce('Cancella lo storico di questa rete').first().click();
  await expect(box).toContainText('Non l\'ho ancora provata', { timeout: 8_000 });
  await page.getByRole('button', { name: 'Annulla' }).first().click();
  await expect(box).toContainText('80 Mbit/s', { timeout: 8_000 });
  await box.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(appWifi(page)).toBeVisible();

  // Verso l'hotspot non ci va comunque: la voce non c'è.
  await riga(page, 'iPhone di Aldo').click({ button: 'right' });
  await expect(menuDi(page).voce('Come va').first()).toBeVisible();
  await expect(menuDi(page).voce('Non passare mai a questa rete da solo')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await riga(page, 'Ripetitore-G').click({ button: 'right' });
  await menuDi(page).voce('Non passare mai a questa rete da solo').first().click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).wifiEscluse)).toEqual({ 'Ripetitore-G': 'Garage' });
  await metti(app, { come: { 'TIM-1234': 900, 'Ripetitore-G': 20, 'iPhone di Aldo': 20 } });
  await passano(app, 60);
  expect(await collegate(app)).toEqual([]);

  await page.keyboard.press('Escape');
  await page.locator('#altro .dash-sis-voce[data-voce="rete"]').click({ button: 'right' });
  const spegni = page.locator('.dash-sis-box.sn-select-pop').getByText('Non passare da solo alla rete migliore');
  await expect(spegni).toBeVisible({ timeout: 8_000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, '4309-riquadro.png') });
  await spegni.click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).reteMigliore.attivo)).toBe(false);

  const pref = await openTab('filo://preferences/preferences.html#sec-rete');
  await expect(pref.locator('#reteDaSola')).not.toBeChecked({ timeout: 8_000 });
  await pref.locator('#reteDaSola').check();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).reteMigliore.attivo)).toBe(true);
  await pref.locator('#sec-rete').screenshot({ path: join(SHOTS, '4309-preferenze.png') });
  await pref.locator('#wifiEscluse .mem-via').click();
  await expect(pref.locator('#retiEscluse')).toBeHidden();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).wifiEscluse)).toEqual({});
  // Un numero fuori scala torna nei limiti, e il campo lo mostra.
  await pref.locator('#reteAttesa').fill('2');
  await pref.locator('#reteAttesa').blur();
  await expect(pref.locator('#reteAttesa')).toHaveValue('10');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).reteMigliore.attesaS)).toBe(10);
  const cancella = pref.locator('#reteCancella');
  await cancella.click();
  await expect(pref.locator('#reteCancellaEsito')).toHaveText('Cancellato.');
  await pref.locator('#sec-rete-avanzate').screenshot({ path: join(SHOTS, '4309-avanzate.png') });
  await cancella.click();
  await expect(pref.locator('#reteCancellaEsito')).toHaveText('Rimesso.');
  expect(await app.evaluate(() => globalThis.SN_RETE_MIGLIORE_MAIN.regia().conosciute().includes('TIM-1234'))).toBe(true);
});

test('#4309 su Windows senza il permesso di vedere le reti vicine, Preferenze e chat lo dicono, e «Permetti» lo dà', async ({ app, openTab }) => {
  await computerFinto(app);
  await app.evaluate(({ shell }, comandi) => {
    const M = globalThis.SN_RETE_MIGLIORE_MAIN;
    const C = process.mainModule.require(comandi);
    const P = { manca: true, risponde: false, aperti: [], prima: [M, M.daPermettere, M.possibile, shell.openExternal, C.comanda] };
    globalThis.__permesso = P;
    M.possibile = async () => true;
    M.daPermettere = async () => P.manca;
    shell.openExternal = async (uri) => { P.aperti.push(uri); };
  }, resolve('src', 'main', 'services', 'comandiSistema.js'));
  try {
    const chat = () => app.evaluate(async (_e, f) => (await process.mainModule.require(f).leggi()).righe.join('\n'), resolve('src', 'main', 'services', 'reteMiglioreChat.js'));
    expect(await chat()).toMatch(/Filo non può ancora cambiare rete da solo/);
    const pref = await openTab('filo://preferences/preferences.html#sec-rete');
    const manca = pref.locator('#retePermesso');
    await expect(manca).toBeVisible({ timeout: 8_000 });
    await pref.locator('#sec-rete').scrollIntoViewIfNeeded();
    await pref.locator('#sec-rete').screenshot({ path: join(SHOTS, '4309-permesso.png') });
    // Già negato: Windows non chiede più, e si concede da lui.
    await pref.locator('#retePermetti').click();
    await expect.poll(() => app.evaluate(() => globalThis.__permesso.aperti)).toEqual(['ms-settings:privacy-location']);
    await expect(manca).toContainText('Consenti alle app desktop di accedere alla posizione');
    await pref.locator('#sec-rete').screenshot({ path: join(SHOTS, '4309-permesso-negato.png') });
    await app.evaluate(() => { globalThis.__permesso.manca = false; });
    await pref.locator('#retePermetti').click();
    await expect(manca).toBeHidden();
    await expect(pref.locator('#reteDaSola')).toBeVisible();
    expect(await chat()).toMatch(/Filo passa da solo a una rete conosciuta migliore/);
  } finally {
    await app.evaluate(({ shell }) => { const [M, da, po, apri] = globalThis.__permesso.prima; Object.assign(M, { daPermettere: da, possibile: po }); shell.openExternal = apri; });
  }
});

test('#4309 chi guarda un film senza toccare mouse e tastiera c\'è, e Filo bada alla sua rete', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const presente = (suona) => app.evaluate(({ BrowserWindow }, a) => {
    globalThis.SN_SISTEMA_MAIN._perProve.inattivita('idle');
    const wc = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs[0].view.webContents;
    wc.isCurrentlyAudible = () => a.suona;
    try { return process.mainModule.require(a.modulo).computerVero().presente(); } finally { delete wc.isCurrentlyAudible; globalThis.SN_SISTEMA_MAIN._perProve.inattivita(); }
  }, { suona, modulo: resolve('src', 'main', 'services', 'reteMiglioreComputer.js') });
  expect([await presente(true), await presente(false)]).toEqual([true, false]);
});
