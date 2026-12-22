// #2944.1 giro 1 — il ritorno al punto sulle pagine che riscrivono l'ancora scorrendo, nelle forme che i siti usano:
// replaceState, pushState, assegnazione dell'ancora, e una scheda riaperta con un'ancora già nell'indirizzo.

import { electron } from '../../helpers/electronAlTurno.mjs';
import { rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, argomentiScala, chiudiApp, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const paragrafi = Array.from({ length: 120 }, (_, i) => `<p>Paragrafo ${i + 1} della guida, letto con calma.</p>`).join('');
const pagina = (segna) => `<title>Guida</title><body style="margin:0;font:18px serif">${paragrafi}<script>
  addEventListener('scroll', () => { const a = '#y' + Math.round(scrollY); ${segna} });
  addEventListener('load', () => setTimeout(() => document.body.insertAdjacentHTML('beforeend', ${JSON.stringify(paragrafi)}), 300));
</script></body>`;

const VARIANTI = [
  ['replaceState', "history.replaceState(null, '', a)", ''],
  ['pushState', "history.pushState(null, '', a)", ''],
  ['ancora assegnata', 'location.hash = a', ''],
  ['indirizzo salvato con ancora', "history.replaceState(null, '', a)", '#y120'],
];

for (const [nome, segna, ancoraIniziale] of VARIANTI) {
  test(`riaperta a metà resta a metà col testo arrivato dopo: ${nome}`, async ({ testServer }) => {
    test.setTimeout(90_000);
    const base = testServer.html(pagina(segna));
    const url = base + ancoraIniziale;
    const userData = cartellaTemporanea('filo-verifica-2944-1-');
    let app;
    try {
      app = await electron.launch({
        args: [...argomentiScala, '.'],
        cwd: RADICE,
        env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
      });
      await primaFinestra(app);
      await app.evaluate(({ BrowserWindow }, u) => {
        BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { restoreScrollPct: 50 });
      }, url);
      const w = await aspettaFinestra(app, (x) => x.url().startsWith(base), 'la guida');
      await w.waitForLoadState('load');
      await expect.poll(() => w.evaluate((prima) => location.hash !== prima && /^#y\d{3,}$/.test(location.hash), ancoraIniziale),
        { message: 'il primo tentativo ha cambiato l\'ancora' }).toBe(true);
      await new Promise((r) => setTimeout(r, 1500));
      const pos = await w.evaluate(() => Math.round(scrollY / (document.documentElement.scrollHeight - innerHeight) * 100));
      expect(pos, 'riaperta a metà, resta a metà anche dopo il testo arrivato tardi').toBeGreaterThanOrEqual(46);
      expect(pos).toBeLessThanOrEqual(54);
    } finally {
      if (app) await chiudiApp(app);
      rmSync(userData, { recursive: true, force: true });
    }
  });
}
