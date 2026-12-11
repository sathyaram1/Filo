// Verifica #2400 giro 1, rilievo 2: chiesto a parole di collegarsi a una rete nuova con la password, Filo apre già
// l'app Wi-Fi sulla password di quella rete, invece di mandare l'utente a cercarla.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'TIM-1234' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};

async function computerFinto(app) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { globalThis.__pc.wifi = { acceso: p.acceso }; return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() {
        return { ok: true, acceso: true, attuale: 'TIM-1234', reti: [{ nome: 'TIM-1234', attiva: true }],
          scansione: [{ ssid: 'TIM-1234', segnale: 90, sicurezza: 'personale' }, { ssid: 'Bar Sole', segnale: 70, sicurezza: 'personale' }] };
      },
      async wifiCollega() { return { ok: true, confermato: true }; },
      async wifiNuova() { return { ok: true, confermato: true }; },
      async wifiDimentica() { return { ok: true }; },
      async portale() { return null; },
      apriPortale() { return true; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(async () => '{}');
  }, { stato: PARTENZA });
}

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_RETI_WIFI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('r2 «collegati a Bar Sole» a parole: la home apre l\'app Wi-Fi col campo della password di Bar Sole pronto', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await expect(page.locator('#altro .dash-sis-voce[data-voce="rete"]')).toBeVisible({ timeout: 8_000 });
  await livelloAutonomia(app, 'conservativo');
  const esegui = (opts) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a.azione, a.opts), { azione: { type: 'WIFI', rete: 'bar sole' }, opts });
  await esegui({});
  const fatta = await esegui({ confirmed: true });
  expect(fatta.output, JSON.stringify(fatta)).toMatchObject({ ok: false, errore: 'serve-password', rete: 'Bar Sole' });
  const campo = page.locator('#wifiApp .dash-wifi-password input');
  await expect(campo).toBeVisible({ timeout: 8_000 });
  await expect(campo).toHaveAttribute('aria-label', /Bar Sole/);
});
