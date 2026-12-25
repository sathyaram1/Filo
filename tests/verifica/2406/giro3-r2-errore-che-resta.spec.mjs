// #2406, giro 3: l'errore «non sta più suonando» va via quando il programma torna a suonare.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test('r2 il programma ricomincia a suonare: la frase che lo dava per fermo sparisce', async ({ app }) => {
  await app.evaluate(async () => {
    const pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 40, muto: false }, wifi: { acceso: true } };
    const S = (id, nome) => ({ pid: 100, id, nome, volume: 60, muto: false, attivo: true, uscita: 'casse', flussi: [1] });
    globalThis.__audio = { ok: true, porta: true,
      uscite: [{ id: 'casse', nome: 'Casse', breve: 'Casse', icona: 'casse', attuale: true }],
      ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }], sessioni: [S('spotify', 'Spotify'), S('zoom', 'Zoom')] };
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async audioElenco() { return JSON.parse(JSON.stringify(globalThis.__audio)); },
      async audioProgramma(p) {
        const x = globalThis.__audio.sessioni.find((y) => y.id === p.programma);
        if (!x) return { ok: false, errore: 'programma-muto' };
        if (p.muto != null) x.muto = p.muto;
        return { ok: true, volume: x.volume, muto: x.muto, prima: x.volume };
      },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => pc);
  });
  const page = await home(app);
  await page.locator('#altro .dash-sis-voce[data-voce="volume"]').click();
  const vol = page.locator('#volumeApp');
  const zoom = vol.locator('.dash-vol-riga[data-id="zoom"]');
  const errore = vol.locator('.dash-sis-errore', { hasText: 'Zoom' });
  await expect(zoom).toBeVisible();

  await app.evaluate(() => { globalThis.__zoom = globalThis.__audio.sessioni.pop(); });
  await zoom.locator('.dash-vol-muto').click();
  await expect(errore).toBeVisible();
  await page.mouse.move(400, 300);
  await expect(zoom).toHaveCount(0, { timeout: 8000 });

  await app.evaluate(() => { globalThis.__audio.sessioni.push(globalThis.__zoom); });
  await expect(zoom).toBeVisible({ timeout: 8000 });
  await expect(errore).toBeHidden({ timeout: 8000 });
});
