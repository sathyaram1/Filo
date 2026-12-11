// #2400 giro 2, r2: un comando dato dalla riga di una rete (Dimentica, collegarsi, Rinomina) deve arrivare a quella
// rete, anche quando un'altra rete si chiama, nella home, come un pezzo del suo nome vero.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';

const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'TIM-87654321' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};
// Casa e la casa dei genitori, tutte e due di TIM: il modello chiama la seconda col nome del gestore, come gli chiede
// di fare quando non ha indizi.
const RETI = [{ nome: 'TIM-87654321', attiva: true }, { nome: 'TIM-12345678', attiva: false }];
const SCANSIONE = [{ ssid: 'TIM-87654321', segnale: 90, sicurezza: 'personale' }, { ssid: 'TIM-12345678', segnale: 60, sicurezza: 'personale' }];
const NOMI = { 'TIM-12345678': ['Casa', 'casa'], 'TIM-87654321': ['TIM', 'altro'] };

async function computerFinto(app) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__pcChiamate = [];
    const reti = a.reti.map((r) => ({ ...r }));
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { traccia('radio', p); globalThis.__pc.wifi = { acceso: p.acceso }; return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() {
        traccia('wifiElenco');
        return { ok: true, acceso: true, attuale: (reti.find((r) => r.attiva) || {}).nome || null, reti: reti.map((r) => ({ ...r })), scansione: a.scansione };
      },
      async wifiCollega(p) { traccia('wifiCollega', p); for (const r of reti) r.attiva = r.nome === p.rete; return { ok: true, confermato: true }; },
      async wifiNuova(p) { traccia('wifiNuova', p); return { ok: false, errore: 'nuova-non-collegata' }; },
      async wifiDimentica(p) { traccia('wifiDimentica', p); return { ok: true }; },
      async portale() { return null; },
      apriPortale() { return true; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(async (messaggi) => {
      const dati = messaggi[1].content;
      const k = Object.keys(a.nomi).find((n) => dati.includes(`Nome della rete: ${n}`));
      return k ? JSON.stringify({ nome: a.nomi[k][0], icona: a.nomi[k][1] }) : '{}';
    });
  }, { stato: PARTENZA, reti: RETI, scansione: SCANSIONE, nomi: NOMI });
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

test('r2 Dimentica, il clic e Rinomina sulla riga «Casa» arrivano a TIM-12345678, non alla rete chiamata «TIM»', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  const casa = riga(page, 'TIM-12345678');
  await expect(casa.locator('.dash-sis-disp-nome')).toHaveText('Casa', { timeout: 8_000 });
  await expect(riga(page, 'TIM-87654321').locator('.dash-sis-disp-nome')).toHaveText('TIM', { timeout: 8_000 });

  // Rinomina «Casa»: il nome dato va a TIM-12345678.
  await casa.click({ button: 'right' });
  await menuDi(page).voce('Rinomina…').first().click();
  const campo = casa.locator('.dash-sis-rinomina');
  await expect(campo).toBeFocused();
  await campo.fill('Casa mia');
  await page.keyboard.press('Enter');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).wifiNomi), { timeout: 8_000 })
    .toEqual({ 'TIM-12345678': 'Casa mia' });

  // Il clic su «Casa mia» collega TIM-12345678.
  await expect(casa.locator('.dash-sis-disp-nome')).toHaveText('Casa mia', { timeout: 8_000 });
  await casa.click();
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'wifiCollega').map((c) => c[1].rete), { timeout: 8_000 })
    .toEqual(['TIM-12345678']);

  // Dimentica dalla riga della rete «TIM» (adesso non collegata): la conferma nomina lei, e il computer dimentica lei.
  const tim = riga(page, 'TIM-87654321');
  await expect(tim).not.toHaveClass(/dash-sis-attuale/, { timeout: 8_000 });
  await tim.click({ button: 'right' });
  await menuDi(page).voce('Dimentica la rete…').first().click();
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'wifiDimentica').map((c) => c[1].rete), { timeout: 8_000 })
    .toEqual(['TIM-87654321']);
});
