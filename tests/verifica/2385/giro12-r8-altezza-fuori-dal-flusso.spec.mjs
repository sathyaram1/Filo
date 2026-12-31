// Verifica #2385 giro 12, rilievo 8: una pagina disegnata con etichette posate in assoluto, su una tela posata o con un
// riquadro alto una parte della finestra si vede intera, fino all'altezza della colonna.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { pagina, giri, aperte, nellaPagina, visibile, fotoComposta } from '../../helpers/pagineBolle.mjs';

const CASI = {
  'le etichette posate in assoluto': ['<!doctype html><style>body{margin:0}.o{position:absolute;padding:6px;background:#fda}</style><div class="o" style="top:20px;left:40px">Nucleo</div><div class="o" style="top:120px;left:200px">Mitocondrio</div><div class="o" style="top:220px;left:90px">Ribosoma</div>', 250],
  'una tela posata in assoluto': ['<!doctype html><style>body{margin:0}canvas{position:absolute;top:0;left:0}</style><canvas id="c" width="500" height="350"></canvas>', 350],
  'un grafico alto l\'80% della finestra': ['<!doctype html><style>body{margin:0}.g{height:80vh;background:#dfe}</style><div class="g">grafico</div><p>legenda</p>', 250],
};
for (const [nome, [html, serve]] of Object.entries(CASI)) {
  test(`r8 si vede per intero: ${nome}`, async ({ app }) => {
    test.setTimeout(60_000);
    const page = await home(app);
    try {
      await modelloFinto(app, giri(pagina('p1', html)));
      await chiedi(page, 'uno schema');
      await expect.poll(() => aperte(app), { timeout: 15_000 }).toHaveLength(1);
      const [id] = await aperte(app);
      await expect.poll(() => visibile(app, id), { timeout: 10_000 }).toBe(true);
      await page.waitForTimeout(3500);
      await fotoComposta(app, `giro12-r8-${serve}.png`);
      const alta = await nellaPagina(app, id, 'innerHeight');
      expect(alta, 'il contenuto è tagliato e scorre in un riquadro basso').toBeGreaterThanOrEqual(serve);
    } finally {
      await ripristina(app);
    }
  });
}
