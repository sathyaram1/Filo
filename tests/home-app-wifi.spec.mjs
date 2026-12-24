// #2400 — il Wi-Fi è un'app della colonna destra della home, come il Bluetooth: il clic sulla voce della rete mostra la
// collegata, le conosciute in vista con un nome che si capisce, le nuove (la password si scrive nell'app) e «Non in
// vista»; ogni rete si rinomina, si dimentica, si copia. Il computer è finto nel main; sopra la strada vera.

import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home, ripristina } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';

const SHOTS = join('tests', '.shots');
const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'TIM-1234' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};
// Le conosciute: la collegata, una in vista, una non in vista. Le nuove: con la password, aperta, aziendale.
const RETI = [
  { nome: 'TIM-1234', attiva: true },
  { nome: 'FASTWEB-Ufficio', attiva: false },
  { nome: 'Albergo Roma', attiva: false },
];
const SCANSIONE = [
  { ssid: 'TIM-1234', segnale: 90, sicurezza: 'personale' },
  { ssid: 'FASTWEB-Ufficio', segnale: 40, sicurezza: 'personale' },
  { ssid: 'Bar Sole', segnale: 70, sicurezza: 'personale' },
  { ssid: 'Stazione FS', segnale: 55, sicurezza: 'aperta' },
  { ssid: 'Ditta <b>srl</b>', segnale: 20, sicurezza: 'aziendale' },
];
const PORTALE = 'http://accedi.stazione.test/';
// Come il modello chiamerebbe le reti (retiWifi.js): finto, per sapere cosa si vede.
const NOMI = { 'TIM-1234': ['Casa', 'casa'], 'FASTWEB-Ufficio': ['Ufficio', 'ufficio'], 'Stazione FS': ['Stazione', 'viaggio'], 'Bar Sole': ['Bar Sole', 'pubblico'] };

// `apriVero`: la pagina d'accesso si apre con la strada vera, in una scheda di Filo.
async function computerFinto(app, { reti = RETI, scansione = SCANSIONE, nomi = NOMI, stato = PARTENZA, portale = PORTALE, apriVero = false } = {}) {
  await app.evaluate(async (_, a) => {
    // Su Windows la home legge le reti prima del clic solo dopo una lettura riuscita: qui ce n'è già stata una.
    await globalThis.SN_RETI_WIFI.segnaLetta();
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__pcChiamate = [];
    const reti = a.reti.map((r) => ({ ...r }));
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    const collegata = (nome) => { for (const r of reti) r.attiva = r.nome === nome; globalThis.__pc.rete = { online: true, tipo: 'wifi', nome }; };
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { traccia('radio', p); globalThis.__pc.wifi = { acceso: p.acceso }; return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() {
        traccia('wifiElenco');
        const acceso = globalThis.__pc.wifi.acceso;
        return { ok: true, acceso, attuale: (reti.find((r) => r.attiva) || {}).nome || null, reti: reti.map((r) => ({ ...r })), scansione: acceso ? a.scansione : [] };
      },
      async wifiCollega(p) { traccia('wifiCollega', p); collegata(p.rete); return { ok: true, confermato: true }; },
      async wifiNuova(p) {
        traccia('wifiNuova', p);
        if (p.sicurezza !== 'aperta' && p.password !== 'giusta123') return { ok: false, errore: 'nuova-non-collegata' };
        reti.push({ nome: p.rete, attiva: false });
        collegata(p.rete);
        return { ok: true, confermato: true };
      },
      async wifiDimentica(p) { traccia('wifiDimentica', p); const i = reti.findIndex((r) => r.nome === p.rete); if (i >= 0) reti.splice(i, 1); return { ok: true }; },
      async portale() { traccia('portale'); return a.portale; },
      ...(a.apriVero ? {} : { apriPortale(url) { traccia('apriPortale', url); return true; } }),
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(async (messaggi) => {
      const dati = messaggi[1].content;
      const k = Object.keys(a.nomi).find((n) => dati.includes(`Nome della rete: ${n}`));
      return k ? JSON.stringify({ nome: a.nomi[k][0], icona: a.nomi[k][1] }) : '{}';
    });
  }, { stato, reti, scansione, portale, nomi, apriVero });
}

const chiamate = (app) => app.evaluate(() => globalThis.__pcChiamate);
const voce = (page) => page.locator('#altro .dash-sis-voce[data-voce="rete"]');
const appWifi = (page) => page.locator('#wifiApp');
const riga = (page, rete) => appWifi(page).locator(`.dash-wifi-rete[data-rete="${rete}"]`);

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_RETI_WIFI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

async function apri(page) {
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  await expect(appWifi(page)).toBeVisible();
}

test('#2400 il clic sulla voce della rete dà la colonna all\'app Wi-Fi: la collegata in cima, le conosciute in vista, le nuove, «Non in vista»; Esc e il tasto destro come per il Bluetooth', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  // L'attesa si misura: le reti si leggono già all'apertura della home, e l'app le mostra subito.
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'wifiElenco').length, { timeout: 8_000 }).toBeGreaterThan(0);
  const t0 = Date.now();
  await voce(page).click();
  await expect(riga(page, 'TIM-1234')).toBeVisible();
  const ms = Date.now() - t0;
  test.info().annotations.push({ type: 'apertura dell\'app Wi-Fi', description: `${ms} ms` });
  expect(ms).toBeLessThan(1500);
  await expect(page.locator('#right')).toHaveAttribute('data-app', 'wifi');
  await expect(page.locator('#altro')).toBeHidden();
  // I nomi li dà il modello, una volta per rete: «Casa» col nome vero piccolo sotto, e la sua icona.
  await expect(riga(page, 'TIM-1234').locator('.dash-sis-disp-nome')).toHaveText('Casa', { timeout: 8_000 });
  await expect(riga(page, 'TIM-1234').locator('.dash-sis-disp-vero')).toHaveText('TIM-1234');
  await expect(riga(page, 'TIM-1234')).toHaveClass(/dash-sis-attuale/);
  await expect(riga(page, 'TIM-1234')).toHaveAttribute('aria-label', 'Casa (TIM-1234), collegata, segnale pieno, con password');
  // La collegata non ha niente da collegare: il clic apre i suoi comandi, e l'app resta aperta.
  await riga(page, 'TIM-1234').click();
  await expect(menuDi(page).voce('Rinomina…').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(appWifi(page)).toBeVisible();
  await expect(riga(page, 'FASTWEB-Ufficio').locator('.dash-sis-disp-nome')).toHaveText('Ufficio');
  // Le nuove per segnale, col lucchetto dove serve la password; un nome con l'HTML resta testo.
  const nuove = appWifi(page).locator('.dash-wifi-nuove .dash-wifi-rete');
  await expect(nuove).toHaveCount(3);
  await expect(nuove.nth(0)).toHaveAttribute('data-rete', 'Bar Sole');
  await expect(nuove.nth(1)).toHaveAttribute('data-rete', 'Stazione FS');
  await expect(nuove.nth(0).locator('.dash-wifi-segno svg')).toHaveCount(2);
  await expect(nuove.nth(1).locator('.dash-wifi-segno svg')).toHaveCount(1);
  await expect(nuove.nth(2).locator('.dash-sis-disp-nome')).toHaveText('Ditta <b>srl</b>');
  await expect(appWifi(page).locator('.dash-wifi-nuove b')).toHaveCount(0);
  // L'ordine nella colonna: collegata e conosciute in vista, nuove, «Non in vista» (chiusa, con la lontana dentro).
  const ordine = await appWifi(page).evaluate((host) => {
    const pos = (n) => [...host.querySelectorAll('*')].indexOf(n);
    return [pos(host.querySelector('[data-rete="TIM-1234"]')), pos(host.querySelector('[data-rete="FASTWEB-Ufficio"]')),
      pos(host.querySelector('.dash-wifi-nuove')), pos(host.querySelector('.dash-sis-gruppo[data-gruppo="lontani"]'))];
  });
  expect(ordine.every((x) => x >= 0)).toBe(true);
  expect(ordine).toEqual([...ordine].sort((a, b) => a - b));
  await expect(riga(page, 'Albergo Roma')).toBeHidden();
  await appWifi(page).locator('.dash-sis-gruppo[data-gruppo="lontani"]').click();
  await expect(riga(page, 'Albergo Roma')).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, '2400-app-wifi.png') });
  await appWifi(page).screenshot({ path: join(SHOTS, '2400-app-wifi-colonna.png') });

  await page.keyboard.press('Escape');
  await expect(appWifi(page)).toBeHidden();
  await expect(page.locator('#altro')).toBeVisible();
  await expect(page.locator('#input')).toBeFocused();

  // Il tasto destro sulla voce resta il riquadro rapido, con le stesse righe delle reti conosciute.
  await voce(page).click({ button: 'right' });
  const box = page.locator('.dash-sis-box.sn-select-pop');
  await expect(box).toBeVisible();
  await expect(box.locator('.dash-wifi-rete[data-rete="TIM-1234"] .dash-sis-disp-nome')).toHaveText('Casa', { timeout: 8_000 });
  await expect(appWifi(page)).toBeHidden();
  await box.screenshot({ path: join(SHOTS, '2400-riquadro-rete.png') });
  await page.keyboard.press('Escape');

  // Una sola app per volta: il Wi-Fi prende la colonna dal Bluetooth.
  await page.evaluate(() => window.SN_DASH_BLUETOOTH.apri());
  await expect(page.locator('#bluetoothApp')).toBeVisible();
  await page.evaluate(() => window.SN_DASH_WIFI.apri());
  await expect(appWifi(page)).toBeVisible();
  await expect(page.locator('#bluetoothApp')).toBeHidden();
  // Col tema scuro le righe, il segnale e il lucchetto restano leggibili.
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.waitForTimeout(600);
  await appWifi(page).screenshot({ path: join(SHOTS, '2400-app-wifi-scuro.png') });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'light' } }));
  await page.keyboard.press('Escape');
  await expect(appWifi(page)).toBeHidden();
});

test('#2400 una rete nuova con la password: il clic la chiede nell\'app, troppo corta o sbagliata lo dice, giusta si collega', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await riga(page, 'Bar Sole').click();
  const campo = appWifi(page).locator('.dash-wifi-password input');
  await expect(campo).toBeFocused({ timeout: 8_000 });
  await expect(campo).toHaveAttribute('type', 'password');
  // L'occhio mostra quello che si scrive.
  await campo.fill('corta');
  await appWifi(page).locator('.dash-wifi-occhio').click();
  await expect(campo).toHaveAttribute('type', 'text');
  await expect(campo).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(appWifi(page).locator('.dash-wifi-password .dash-sis-errore')).toContainText('da 8 a 63 caratteri', { timeout: 8_000 });
  expect((await chiamate(app)).filter((c) => c[0] === 'wifiNuova')).toEqual([]);
  await campo.fill('sbagliata1');
  await page.keyboard.press('Enter');
  await expect(appWifi(page).locator('.dash-wifi-password .dash-sis-errore')).toContainText('password sbagliata', { timeout: 8_000 });
  await expect(campo).toHaveClass(/dash-bt-codice-errato/);
  await appWifi(page).screenshot({ path: join(SHOTS, '2400-app-wifi-password.png') });
  await campo.fill('giusta123');
  const t0 = Date.now();
  await page.keyboard.press('Enter');
  await expect(appWifi(page).locator('.dash-wifi-password')).toHaveCount(0, { timeout: 8_000 });
  // Collegata: adesso è fra le conosciute, in cima.
  await expect(riga(page, 'Bar Sole')).toHaveClass(/dash-sis-attuale/, { timeout: 8_000 });
  test.info().annotations.push({ type: 'collegamento a una rete nuova (computer finto)', description: `${Date.now() - t0} ms` });
  await expect(appWifi(page).locator('.dash-wifi-nuove [data-rete="Bar Sole"]')).toHaveCount(0);
  const n = (await chiamate(app)).filter((c) => c[0] === 'wifiNuova').map((c) => c[1]);
  expect(n).toEqual([{ rete: 'Bar Sole', password: 'sbagliata1', sicurezza: 'personale' }, { rete: 'Bar Sole', password: 'giusta123', sicurezza: 'personale' }]);
  // La password non resta nelle impostazioni né nella pagina.
  expect(JSON.stringify(await app.evaluate(() => globalThis.SN_STORAGE.getSettings()))).not.toContain('giusta123');
  expect(await page.content()).not.toContain('giusta123');
  // Il collegamento, letto dalla home, insegna il posto della rete (le reti intorno) e il giorno: l'ordine e il nome
  // del modello li usano.
  await expect.poll(() => app.evaluate(() => {
    const v = globalThis.SN_RETI_WIFI._perProve.archivio().reti['Bar Sole'] || {};
    return { vicine: Object.keys(v.vicine || {}).sort(), giorni: (v.feriali || 0) + (v.festivi || 0) };
  }), { timeout: 8_000 }).toEqual({ vicine: ['Ditta <b>srl</b>', 'FASTWEB-Ufficio', 'Stazione FS', 'TIM-1234'], giorni: 1 });
});

test('#2400 una rete aperta si collega col clic e apre la sua pagina d\'accesso in una scheda; una aziendale dice dove si configura', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await riga(page, 'Stazione FS').click();
  await expect(riga(page, 'Stazione FS')).toHaveClass(/dash-sis-attuale/, { timeout: 8_000 });
  const c = await chiamate(app);
  expect(c.find((x) => x[0] === 'wifiNuova')[1]).toEqual({ rete: 'Stazione FS', password: '', sicurezza: 'aperta' });
  expect(c.find((x) => x[0] === 'apriPortale')[1]).toBe(PORTALE);
  await riga(page, 'Ditta <b>srl</b>').click();
  const errore = appWifi(page).locator('.dash-wifi-nuove > .dash-sis-errore');
  await expect(errore).toContainText('aziendali', { timeout: 8_000 });
  expect((await chiamate(app)).filter((x) => x[0] === 'wifiNuova' && x[1].rete === 'Ditta <b>srl</b>')).toEqual([]);
  // Esc in un pannello della password chiude il pannello e lascia l'app aperta.
  await riga(page, 'Bar Sole').click();
  await expect(appWifi(page).locator('.dash-wifi-password input')).toBeFocused({ timeout: 8_000 });
  await page.keyboard.press('Escape');
  await expect(appWifi(page).locator('.dash-wifi-password')).toHaveCount(0);
  await expect(appWifi(page)).toBeVisible();
});

test('#2400 gestione dall\'app: Rinomina dal menu della riga (il nome dato vince, e si toglie), Dimentica con conferma anche da «Non in vista», Copia il nome', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  const casa = riga(page, 'TIM-1234');
  await expect(casa.locator('.dash-sis-disp-nome')).toHaveText('Casa', { timeout: 8_000 });
  await casa.hover();
  await casa.locator('.dash-bt-piu').click();
  for (const v of ['Rinomina…', 'Dimentica la rete…', 'Copia il nome']) await expect(menuDi(page).voce(v).first()).toBeVisible();
  await menuDi(page).voce('Rinomina…').first().click();
  const campo = casa.locator('.dash-sis-rinomina');
  await expect(campo).toBeFocused();
  await campo.fill('Casa al mare');
  await page.keyboard.press('Enter');
  await expect(casa.locator('.dash-sis-disp-nome')).toHaveText('Casa al mare', { timeout: 8_000 });
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).wifiNomi)).toEqual({ 'TIM-1234': 'Casa al mare' });
  await expect(appWifi(page)).toBeVisible();
  // Il nome dato si toglie dallo stesso menu, e torna quello di Filo.
  await casa.click({ button: 'right' });
  await menuDi(page).voce('Togli il nome dato').first().click();
  await expect(casa.locator('.dash-sis-disp-nome')).toHaveText('Casa', { timeout: 8_000 });

  // Una rete nuova si rinomina anche lei.
  await riga(page, 'Stazione FS').click({ button: 'right' });
  await expect(menuDi(page).voce('Dimentica la rete…')).toHaveCount(0);
  await menuDi(page).voce('Copia il nome').first().click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('Stazione FS');

  // Dimentica da «Non in vista»: col nome della home nella conferma.
  await appWifi(page).locator('.dash-sis-gruppo[data-gruppo="lontani"]').click();
  await riga(page, 'Albergo Roma').click({ button: 'right' });
  await menuDi(page).voce('Dimentica la rete…').first().click();
  expect(await confirmText(page)).toContain('Albergo Roma');
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'wifiDimentica').map((c) => c[1].rete)).toEqual(['Albergo Roma']);
  await expect(riga(page, 'Albergo Roma')).toHaveCount(0, { timeout: 8_000 });
});

test('#2400 trascinata in chat, una rete porta il suo nome; a parole si rinomina e si collega una nuova, che chiede la password nell\'app', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await expect(riga(page, 'TIM-1234').locator('.dash-sis-disp-nome')).toHaveText('Casa', { timeout: 8_000 });
  await riga(page, 'TIM-1234').dragTo(page.locator('#input'));
  await expect(page.locator('#input')).toHaveValue(/Casa \(TIM-1234\), rete Wi-Fi collegata/);
  await page.locator('#input').fill('');

  const esegui = (azione, opts = {}) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a.azione, a.opts), { azione, opts });
  // Il nome nella home è un'etichetta di Filo: si dà senza conferma, e si vede nell'app aperta.
  const nome = await esegui({ type: 'WIFI', rete: 'la rete di casa', rinomina: 'Casa dei nonni' });
  expect(nome.executed).toBe(true);
  await expect(riga(page, 'TIM-1234').locator('.dash-sis-disp-nome')).toHaveText('Casa dei nonni', { timeout: 8_000 });
  // Una rete nuova si trova anche a parole, e la conferma la nomina; la password non passa dalla chat: la si scrive
  // nell'app.
  await livelloAutonomia(app, 'conservativo');
  const azione = { type: 'WIFI', rete: 'bar sole', password: 'giusta123' };
  const chiesta = await esegui(azione);
  expect(chiesta.executed).toBe(false);
  expect(chiesta.describe).toContain('Bar Sole');
  const fatta = await esegui(azione, { confirmed: true });
  expect(fatta.output, JSON.stringify(fatta)).toMatchObject({ ok: false, errore: 'serve-password', rete: 'Bar Sole' });
  expect((await chiamate(app)).filter((c) => c[0] === 'wifiNuova')).toEqual([]);
  // La home apre già l'app sul campo della password di quella rete.
  const campo = appWifi(page).locator('.dash-wifi-password input');
  await expect(campo).toBeVisible({ timeout: 8_000 });
  await expect(campo).toHaveAttribute('aria-label', /Bar Sole/);
});

test('#2400 la password scritta con calma resta nel suo campo mentre l\'app rilegge le reti e arrivano i nomi; Invio la usa e la chat resta vuota', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  const letture = async () => (await chiamate(app)).filter((c) => c[0] === 'wifiElenco').length;
  await riga(page, 'Bar Sole').click();
  const prima = await letture();
  const campo = appWifi(page).locator('.dash-wifi-password input');
  await expect(campo).toBeFocused({ timeout: 8_000 });
  // Chi legge la password dal cartellino del router: un tasto ogni mezzo secondo, mentre l'elenco si ridisegna.
  for (const c of 'giusta123') { await page.keyboard.type(c); await page.waitForTimeout(600); }
  // La seconda lettura, qualche secondo dopo l'apertura, è passata mentre si scriveva.
  expect(await letture()).toBeGreaterThan(prima);
  await expect(page.locator('#input')).toHaveValue('');
  await expect(campo).toHaveValue('giusta123');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'wifiNuova').map((c) => c[1].password), { timeout: 8_000 }).toEqual(['giusta123']);
  // Collegata: l'app si rilegge e la rete passa fra le conosciute (anche se le righe nuove erano nate dall'elenco già letto).
  await expect(riga(page, 'Bar Sole')).toHaveClass(/dash-sis-attuale/, { timeout: 8_000 });
});

test('#2400 un comando dalla riga arriva a quella rete anche se un\'altra si chiama, nella home, come un pezzo del suo nome vero', async ({ app }) => {
  // Casa e la casa dei genitori, tutte e due di TIM: il modello chiama la seconda col nome del gestore.
  await computerFinto(app, {
    stato: { ...PARTENZA, rete: { online: true, tipo: 'wifi', nome: 'TIM-87654321' } },
    reti: [{ nome: 'TIM-87654321', attiva: true }, { nome: 'TIM-12345678', attiva: false }],
    scansione: [{ ssid: 'TIM-87654321', segnale: 90, sicurezza: 'personale' }, { ssid: 'TIM-12345678', segnale: 60, sicurezza: 'personale' }],
    nomi: { 'TIM-12345678': ['Casa', 'casa'], 'TIM-87654321': ['TIM', 'altro'] },
  });
  const page = await home(app);
  await apri(page);
  const casa = riga(page, 'TIM-12345678');
  await expect(casa.locator('.dash-sis-disp-nome')).toHaveText('Casa', { timeout: 8_000 });
  await expect(riga(page, 'TIM-87654321').locator('.dash-sis-disp-nome')).toHaveText('TIM', { timeout: 8_000 });
  await casa.click({ button: 'right' });
  await menuDi(page).voce('Rinomina…').first().click();
  await casa.locator('.dash-sis-rinomina').fill('Casa mia');
  await page.keyboard.press('Enter');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).wifiNomi), { timeout: 8_000 })
    .toEqual({ 'TIM-12345678': 'Casa mia' });
  await expect(casa.locator('.dash-sis-disp-nome')).toHaveText('Casa mia', { timeout: 8_000 });
  await casa.click();
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'wifiCollega').map((c) => c[1].rete), { timeout: 8_000 })
    .toEqual(['TIM-12345678']);
  const tim = riga(page, 'TIM-87654321');
  await expect(tim).not.toHaveClass(/dash-sis-attuale/, { timeout: 8_000 });
  await tim.click({ button: 'right' });
  await menuDi(page).voce('Dimentica la rete…').first().click();
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'wifiDimentica').map((c) => c[1].rete), { timeout: 8_000 })
    .toEqual(['TIM-87654321']);
});

test('#3782 chiesta dalla chat, una rete mai usata sporca il compito come il testo di uno sconosciuto; una conosciuta no', async ({ app }) => {
  await computerFinto(app);
  const classe = (nome) => app.evaluate(async (_e, n) => {
    const a = { type: 'WIFI', nome: n };
    const r = await globalThis.SN_EXECUTE_FILO_ACTION(a, {});
    const fonte = globalThis.SN_ACTION_LEVELS.fonteDi({ ...a, _output: r.output || { ok: true } });
    return fonte && fonte.classe;
  }, nome);
  expect(await classe('stazione'), 'il nome vero l\'ha scelto chi è vicino').toBe(5);
  expect(await classe('frigorifero'), 'fra le reti lette ci sono le nuove').toBe(5);
  expect(await classe('fastweb')).toBe(3);
});

test('#2400 la pagina d\'accesso di una rete aperta si apre davvero in una scheda di Filo', async ({ app, testServer }) => {
  const pagina = testServer.html('<title>Accedi</title><p>Accedi alla rete della stazione</p>');
  await computerFinto(app, { portale: pagina, apriVero: true });
  const page = await home(app);
  await apri(page);
  await riga(page, 'Stazione FS').click();
  await expect(riga(page, 'Stazione FS')).toHaveClass(/dash-sis-attuale/, { timeout: 8_000 });
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return w ? w._filoTabs.tabs.map((t) => String(t.url || '')) : [];
  }), { timeout: 8_000 }).toContain(pagina);
});
