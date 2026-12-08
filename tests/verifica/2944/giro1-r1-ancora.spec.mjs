// Verifica #2944 giro 1: una pagina che scrive l'ancora mentre la si scorre resta la stessa pagina, e il secondo
// tentativo del ritorno al punto (quello per i contenuti caricati dopo) la deve ancora portare al punto.
import { _electron as electron } from '@playwright/test';
import { rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, argomentiScala, chiudiApp, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const paragrafi = Array.from({ length: 120 }, (_, i) => `<p>Paragrafo ${i + 1} dell'articolo lungo.</p>`).join('');
// Come un sito di documentazione: l'ancora segue la lettura, e il resto dell'articolo arriva poco dopo il caricamento.
const ARTICOLO = `<title>Ancora</title><body style="margin:0;font:18px serif">${paragrafi}<script>
  addEventListener('scroll', () => history.replaceState(null, '', '#y' + Math.round(scrollY)));
  addEventListener('load', () => setTimeout(() => document.body.insertAdjacentHTML('beforeend', ${JSON.stringify(paragrafi)}), 150));
</script></body>`;

test('r1 la pagina che segna l\'ancora mentre la si scorre torna comunque al punto dopo i contenuti arrivati tardi', async ({ testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html(ARTICOLO);
  const userData = cartellaTemporanea('filo-verifica-2944-');
  let app;
  try {
    app = await electron.launch({ args: [...argomentiScala, '.'], cwd: RADICE, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
    await primaFinestra(app);
    await app.evaluate(({ BrowserWindow }, u) => {
      BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { restoreScrollPct: 50 });
    }, url);
    const w = await aspettaFinestra(app, (x) => x.url().startsWith(url), 'l\'articolo');
    await w.waitForLoadState('load');
    await new Promise((r) => setTimeout(r, 2000));
    const pos = await w.evaluate(() => Math.round(scrollY / (document.documentElement.scrollHeight - innerHeight) * 100));
    expect(pos, 'riaperta a metà, la pagina deve stare a metà anche dopo i paragrafi arrivati tardi').toBeGreaterThanOrEqual(45);
    expect(pos).toBeLessThanOrEqual(55);
  } finally {
    if (app) await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});
