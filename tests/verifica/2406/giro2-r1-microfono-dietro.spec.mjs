// #2406 giro 2 — il microfono dell'app Volume si ascolta solo con la home in vista. Playwright tiene visibile ogni pagina
// che aggancia: il passaggio dietro un'altra scheda si dice alla pagina come lo dice Chromium (provato anche dal vero,
// senza Playwright e con un server audio, dove il microfono restava aperto).
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

test('r1 passando a un\'altra scheda mentre l\'app rilegge chi suona, il microfono si spegne', async ({ app }) => {
  await app.evaluate(async () => {
    globalThis.__attesa = 0;
    const pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 40, muto: false }, wifi: { acceso: true } };
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async audioElenco() {
        globalThis.__letture = (globalThis.__letture || 0) + 1;
        await new Promise((r) => setTimeout(r, globalThis.__attesa));
        return { ok: true, porta: true, sessioni: [], uscite: [{ id: 'casse', nome: 'Casse', attuale: true }], ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }] };
      },
      async volume() { return { ok: true, volume: 40, muto: false, prima: 40 }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => pc);
  });
  const page = await home(app);
  await expect(page.locator('#altro .dash-sis-voce[data-voce="volume"]')).toBeVisible({ timeout: 8000 });
  await page.evaluate(() => {
    window.__tracce = [];
    window.__vista = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => window.__vista });
    window.__passa = (v) => { window.__vista = v; document.dispatchEvent(new Event('visibilitychange')); };
    const vero = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (...a) => { const s = await vero(...a); window.__tracce.push(...s.getTracks()); return s; };
  });
  const accesi = () => page.evaluate(() => window.__tracce.filter((t) => t.readyState === 'live').length);
  await page.locator('#altro .dash-sis-voce[data-voce="volume"]').click();
  await expect.poll(accesi).toBe(1);

  // Una lettura che dura mezzo secondo, e in quel mezzo secondo l'utente cambia scheda.
  const n = await app.evaluate(() => { globalThis.__attesa = 500; return globalThis.__letture; });
  await expect.poll(() => app.evaluate(() => globalThis.__letture), { intervals: [30] }).toBeGreaterThan(n);
  await page.evaluate(() => window.__passa('hidden'));
  expect(await accesi(), 'appena dietro è spento').toBe(0);
  await page.waitForTimeout(1500);
  expect(await accesi(), 'e resta spento finché la home non torna davanti').toBe(0);

  await page.evaluate(() => window.__passa('visible'));
  await expect.poll(accesi, { message: 'tornando davanti riparte da sé' }).toBe(1);
});
