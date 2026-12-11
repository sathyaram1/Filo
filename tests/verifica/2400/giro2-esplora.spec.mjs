// Esplorazione del giro 2 di #2400: casi limite dell'app Wi-Fi.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SHOTS = join('tests', '.shots');
const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'K1' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};

async function computerFinto(app, { reti, scansione, elencoKo = null, acceso = true }) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__pc.wifi = { acceso: a.acceso };
    globalThis.__pcChiamate = [];
    const reti = a.reti.map((r) => ({ ...r }));
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { traccia('radio', p); globalThis.__pc.wifi = { acceso: p.acceso }; return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() {
        traccia('wifiElenco');
        if (a.elencoKo) return { ok: false, errore: a.elencoKo };
        const acceso = globalThis.__pc.wifi.acceso;
        return { ok: true, acceso, attuale: (reti.find((r) => r.attiva) || {}).nome || null, reti: reti.map((r) => ({ ...r })), scansione: acceso ? a.scansione : [] };
      },
      async wifiCollega(p) { traccia('wifiCollega', p); await new Promise((r) => setTimeout(r, 800)); for (const r of reti) r.attiva = r.nome === p.rete; return { ok: true, confermato: true }; },
      async wifiNuova(p) { traccia('wifiNuova', p); return { ok: false, errore: 'nuova-non-collegata' }; },
      async wifiDimentica(p) { traccia('wifiDimentica', p); const i = reti.findIndex((r) => r.nome === p.rete); if (i >= 0) reti.splice(i, 1); return { ok: true }; },
      async portale() { traccia('portale'); return null; },
      apriPortale(url) { traccia('apriPortale', url); return true; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(async () => '{}');
  }, { stato: PARTENZA, reti, scansione, elencoKo, acceso });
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

test('sette conosciute in vista: cinque e poi «Altre reti conosciute»', async ({ app }) => {
  const reti = ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7'].map((n, i) => ({ nome: n, attiva: i === 0 }));
  const scansione = reti.map((r, i) => ({ ssid: r.nome, segnale: 90 - i * 5, sicurezza: 'personale' }));
  await computerFinto(app, { reti, scansione });
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  await expect(riga(page, 'K1')).toBeVisible();
  await page.waitForTimeout(1500);
  await appWifi(page).screenshot({ path: join(SHOTS, '2400-g2-sette.png') });
  const testo = await appWifi(page).innerText();
  console.log('TESTO SETTE:', JSON.stringify(testo));
  const gruppi = await appWifi(page).locator('.dash-sis-gruppo').evaluateAll((n) => n.map((x) => [x.dataset.gruppo, x.textContent]));
  console.log('GRUPPI:', JSON.stringify(gruppi));
  // Doppio clic svelto su una conosciuta: quante richieste?
  await riga(page, 'K2').click();
  await riga(page, 'K2').click().catch(() => {});
  await page.waitForTimeout(2500);
  console.log('COLLEGA:', JSON.stringify((await chiamate(app)).filter((c) => c[0] === 'wifiCollega')));
});

test('Wi-Fi spento: cosa mostra l\'app', async ({ app }) => {
  await computerFinto(app, { reti: [{ nome: 'K1', attiva: false }, { nome: 'K2', attiva: false }], scansione: [{ ssid: 'Nuova', segnale: 80, sicurezza: 'personale' }], acceso: false });
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  await page.waitForTimeout(1500);
  await appWifi(page).screenshot({ path: join(SHOTS, '2400-g2-spento.png') });
  console.log('TESTO SPENTO:', JSON.stringify(await appWifi(page).innerText()));
});

test('nessuna radio Wi-Fi: cosa mostra l\'app', async ({ app }) => {
  await computerFinto(app, { reti: [], scansione: [], elencoKo: 'nessuna-radio' });
  const page = await home(app);
  await page.waitForTimeout(2500);
  const c = await voce(page).count();
  console.log('VOCE RETE PRESENTE:', c);
  if (c) {
    await voce(page).click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(SHOTS, '2400-g2-senza-radio.png') });
    console.log('TESTO SENZA RADIO:', JSON.stringify(await appWifi(page).innerText().catch(() => '-')));
  }
});

test('nessuna rete conosciuta e niente in vista', async ({ app }) => {
  await computerFinto(app, { reti: [], scansione: [] });
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  await page.waitForTimeout(1500);
  await appWifi(page).screenshot({ path: join(SHOTS, '2400-g2-vuoto.png') });
  console.log('TESTO VUOTO:', JSON.stringify(await appWifi(page).innerText()));
});

test('rinomina: soli spazi, lunghissimo, emoji e HTML', async ({ app }) => {
  await computerFinto(app, { reti: [{ nome: 'K1', attiva: true }, { nome: 'K2', attiva: false }], scansione: [{ ssid: 'K1', segnale: 90, sicurezza: 'personale' }, { ssid: 'K2', segnale: 60, sicurezza: 'personale' }] });
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  const k2 = riga(page, 'K2');
  await expect(k2).toBeVisible();
  const rinomina = async (testo) => {
    await k2.click({ button: 'right' });
    await menuDi(page).voce('Rinomina…').first().click();
    const campo = k2.locator('.dash-sis-rinomina');
    await expect(campo).toBeFocused();
    await campo.fill(testo);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1200);
    const salvato = await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).wifiNomi);
    const mostrato = await k2.locator('.dash-sis-disp-nome').textContent().catch(() => '-');
    const titolo = await k2.locator('.dash-sis-disp-nome').getAttribute('title').catch(() => '-');
    console.log('RINOMINA', JSON.stringify(testo).slice(0, 60), '→ salvato', JSON.stringify(salvato).slice(0, 200), 'mostrato', JSON.stringify(mostrato).slice(0, 200), 'title', titolo && titolo.slice(0, 80));
  };
  await rinomina('    ');
  await rinomina('Casa <img src=x onerror=alert(1)> 🏠');
  await rinomina('L'.repeat(300));
  await appWifi(page).screenshot({ path: join(SHOTS, '2400-g2-lungo.png') });
  const largh = await k2.evaluate((n) => [n.scrollWidth, n.clientWidth]);
  console.log('LARGHEZZA riga', largh);
});
