// #3413, giro 2. Aperta Risolti e scesi subito in fondo, le righe che si guardano devono avere il loro testo: chi le
// riempie a fette parte dalla cima, e quelle in vista restano riquadri vuoti per un secondo e più.
import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione } from '../../helpers/gestioneGrande.mjs';

test('r1 scesi in fondo a Risolti appena aperta, le righe in vista hanno il loro testo', async () => {
  test.setTimeout(240_000);
  const userData = cartellaTemporanea('filo-vuote-');
  const app = await avviaGrande(userData, gestioneGrande(6000, join(userData, 'documenti-finti.json')));
  try {
    const { page } = await apriGestione(app);
    const dormi = (ms) => page.evaluate((m) => new Promise((r) => setTimeout(r, m)), ms);
    await dormi(5000);
    for (const dove of ['fondo', 'metà']) {
      await page.evaluate(() => window.__mgTest.setTab('inbox'));
      await dormi(600);
      const r = await page.evaluate(async (dove) => {
        window.__mgTest.setTab('resolved');
        const lista = document.getElementById('mgList');
        const el = [lista, lista.parentElement].find((x) => x.scrollHeight > x.clientHeight + 4);
        el.scrollTop = dove === 'fondo' ? el.scrollHeight : el.scrollHeight / 2;
        // Cinque fotogrammi: il tempo di accorgersi dello scorrimento e riempire una schermata di righe.
        for (let i = 0; i < 5; i += 1) await new Promise((f) => requestAnimationFrame(f));
        const R = el.getBoundingClientRect();
        const inVista = Array.from(lista.children).filter((e) => { const b = e.getBoundingClientRect(); return b.bottom > R.top && b.top < R.bottom; });
        return { inVista: inVista.length, vuote: inVista.filter((e) => !e.textContent.trim()).length };
      }, dove);
      expect(r.inVista, 'la prova vale solo con delle righe in vista').toBeGreaterThan(3);
      expect(r.vuote, `${dove}: righe vuote sotto gli occhi, su ${r.inVista}`).toBe(0);
    }
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
