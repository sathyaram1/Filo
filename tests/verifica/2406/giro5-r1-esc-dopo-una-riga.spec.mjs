// #2406 giro 5: Esc torna alla griglia anche dopo aver usato il mouse su una riga di «Chi suona».
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const AUDIO = {
  uscite: [
    { id: 'casse', nome: 'Altoparlanti', breve: 'Altoparlanti', icona: 'casse', attuale: true },
    { id: 'monitor', nome: 'LG HDR 4K', breve: 'LG HDR 4K', icona: 'schermo' },
  ],
  ingressi: [],
  sessioni: [{ pid: 70, id: 'spotify', nome: 'Spotify', volume: 70, muto: false, attivo: true, uscita: 'casse', flussi: [1] }],
};
async function apri(app) {
  await app.evaluate(async (_, a) => {
    globalThis.__audio = { ok: true, porta: true, ...a };
    const pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 40, muto: false }, wifi: { acceso: true } };
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async audioElenco() { return JSON.parse(JSON.stringify(globalThis.__audio)); },
      async audioProgramma(p) { const s = globalThis.__audio.sessioni[0]; if (p.livello != null) s.volume = p.livello; if (p.muto != null) s.muto = p.muto; return { ok: true, volume: s.volume, muto: s.muto, prima: 70 }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => pc);
  }, AUDIO);
  const page = await home(app);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="volume"]');
  await expect(voce).toBeVisible({ timeout: 8000 });
  await voce.click();
  const vol = page.locator('#volumeApp');
  await expect(vol.locator('[data-id="spotify"]')).toBeVisible();
  await page.waitForTimeout(600);
  return { page, vol };
}
test.afterEach(async ({ app }) => {
  await app.evaluate(() => { globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null); globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null); }).catch(() => {});
});

test('paragone: dopo il menu di un\'uscita Esc chiude l\'app', async ({ app }) => {
  const { page, vol } = await apri(app);
  await vol.locator('[data-id="monitor"]').click({ button: 'right' });
  await menuDi(page).voce('Copia il nome').first().click();
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await expect(vol).toBeHidden({ timeout: 3000 });
});

test('r1 dopo una voce del menu di un programma Esc chiude l\'app', async ({ app }) => {
  const { page, vol } = await apri(app);
  await vol.locator('[data-id="spotify"] .dash-vol-nome').click({ button: 'right' });
  await menuDi(page).voce('Volume al 50%').first().click();
  await expect(vol.locator('[data-id="spotify"] .dash-sis-valore')).toHaveText('50%');
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await expect(vol).toBeHidden({ timeout: 3000 });
});

test('r1 dopo un clic sul nome di un programma Esc chiude l\'app', async ({ app }) => {
  const { page, vol } = await apri(app);
  await vol.locator('[data-id="spotify"] .dash-vol-nome').click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await expect(vol).toBeHidden({ timeout: 3000 });
});
