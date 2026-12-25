// #2406, dopo il riallineamento: le icone delle uscite e il movimento delle icone arrivato da main stanno insieme nell'app.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test('le uscite hanno il loro disegno fermo, e il muto di una riga passa da uno stato all\'altro muovendosi', async ({ app }) => {
  await app.evaluate(async () => {
    const pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 40, muto: false }, wifi: { acceso: true } };
    const audio = { ok: true, porta: true, ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }],
      uscite: [
        { id: 'casse', nome: 'Casse', breve: 'Casse', icona: 'casse', attuale: true },
        { id: 'monitor', nome: 'LG HDR 4K', breve: 'LG HDR 4K', icona: 'schermo' },
        { id: 'cuffie', nome: 'WH-1000XM4', breve: 'WH-1000XM4', icona: 'cuffie', bluetooth: true }],
      sessioni: [{ pid: 100, id: 'spotify', nome: 'Spotify', volume: 60, muto: false, attivo: true, uscita: 'casse', flussi: [1] }] };
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async audioElenco() { return JSON.parse(JSON.stringify(audio)); },
      async audioProgramma(p) { const x = audio.sessioni[0]; if (p.muto != null) x.muto = p.muto; return { ok: true, volume: x.volume, muto: x.muto, prima: x.volume }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => pc);
    globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_ESTETICA', token: 'icone.movimento', valore: 'acceso' });
  });
  const page = await home(app);
  await page.locator('#altro .dash-sis-voce[data-voce="volume"]').click();
  const vol = page.locator('#volumeApp');
  await expect(vol.locator('.dash-vol-riga[data-id="spotify"]')).toBeVisible();
  for (const k of ['uscitaCasse', 'uscitaSchermo', 'dispCuffie']) {
    const svg = vol.locator(`svg[data-ic="${k}"]`).first();
    await expect(svg).toBeVisible();
    expect(await svg.evaluate((s) => [s.children.length > 1, s.getAnimations({ subtree: true }).length])).toEqual([true, 0]);
  }
  await page.evaluate(() => {
    window.__moti = [];
    const vera = Element.prototype.animate;
    Element.prototype.animate = function (...a) { const s = this.closest('svg[data-ic]'); if (s) window.__moti.push(s.getAttribute('data-ic')); return vera.apply(this, a); };
  });
  const muto = vol.locator('.dash-vol-riga[data-id="spotify"] .dash-vol-muto');
  await muto.click();
  await expect(muto.locator('svg[data-ic="volumeMute"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__moti.length)).toBeGreaterThan(0);
  await page.waitForTimeout(700);
  const uguale = await muto.evaluate((b) => b.querySelector('svg').innerHTML.replace(/\s+style="[^"]*"/g, '') === (() => { const d = document.createElement('div'); d.innerHTML = window.SN_ICONS.volumeMute(18); return d.firstChild.innerHTML; })());
  expect(uguale).toBe(true);
  await vol.screenshot({ path: join('tests', '.shots', 'giro4-volume.png') });
});
