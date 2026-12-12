// Verifica #2400 giro 4, rilievo 1: una rete nuova dei vicini che si chiama davvero «Casa» non toglie alla rete di casa
// il nome che il modello le ha dato, e «collegati a Casa» resta la rete di casa.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';

const STATO = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'TIM-12345678' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};

async function computerFinto(app) {
  await app.evaluate(async (_, stato) => {
    await globalThis.SN_RETI_WIFI.segnaLetta();
    globalThis.__pc = stato;
    globalThis.__pcChiamate = [];
    const reti = [{ nome: 'TIM-12345678', attiva: true }, { nome: 'FASTWEB-1-ABCD', attiva: false }];
    const scansione = [
      { ssid: 'TIM-12345678', segnale: 90, sicurezza: 'personale' },
      { ssid: 'FASTWEB-1-ABCD', segnale: 40, sicurezza: 'personale' },
      // La rete del vicino di pianerottolo, che si chiama proprio così.
      { ssid: 'Casa', segnale: 45, sicurezza: 'personale' },
    ];
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() { traccia('wifiElenco'); return { ok: true, acceso: true, attuale: 'TIM-12345678', reti: reti.map((r) => ({ ...r })), scansione }; },
      async wifiCollega(p) { traccia('wifiCollega', p); return { ok: true, confermato: true }; },
      async wifiNuova(p) { traccia('wifiNuova', p); return { ok: false, errore: 'nuova-non-collegata' }; },
      async wifiDimentica(p) { traccia('wifiDimentica', p); return { ok: true }; },
      async portale() { return null; },
      apriPortale() { return true; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    const NOMI = { 'TIM-12345678': ['Casa', 'casa'], 'FASTWEB-1-ABCD': ['Ufficio', 'ufficio'] };
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(async (messaggi) => {
      const dati = messaggi[1].content;
      const k = Object.keys(NOMI).find((n) => dati.includes(`Nome della rete: ${n}`));
      return k ? JSON.stringify({ nome: NOMI[k][0], icona: NOMI[k][1] }) : '{}';
    });
  }, STATO);
}

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_RETI_WIFI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('r1 la rete di casa resta «Casa» anche con una rete nuova dei vicini che si chiama davvero Casa, e a parole «Casa» è lei', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="rete"]');
  await expect(voce).toBeVisible({ timeout: 8_000 });
  await voce.click();
  const appWifi = page.locator('#wifiApp');
  await expect(appWifi).toBeVisible();
  const ufficio = appWifi.locator('.dash-wifi-rete[data-rete="FASTWEB-1-ABCD"] .dash-sis-disp-nome');
  await expect(ufficio).toHaveText('Ufficio', { timeout: 8_000 });
  // La rete di casa, collegata, si chiama come l'ha chiamata il modello.
  await expect(appWifi.locator('.dash-wifi-rete[data-rete="TIM-12345678"] .dash-sis-disp-nome')).toHaveText('Casa');
  // In chat «collegati a Casa»: la rete di casa, già collegata; non quella dei vicini.
  const r = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'WIFI', rete: 'Casa' });
  expect(r.describe || '', JSON.stringify(r)).not.toMatch(/«Casa»$|^Collegarsi a «Casa»/);
  expect(r.output && r.output.rete, JSON.stringify(r)).toBe('TIM-12345678');
});
