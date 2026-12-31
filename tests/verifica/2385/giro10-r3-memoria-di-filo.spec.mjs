// Verifica #2385 giro 10, rilievo 3: la memoria che una pagina accumula in «Blob» sta nel processo di Filo, non nel suo:
// il limite di memoria della pagina deve vedere anche quella, o chiudere la pagina.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
// Circa 1,8 GB a pezzi da 50 MB: oltre il limite di 1 GB che vale per una pagina.
const GONFIA = `<!doctype html><body><p>ciao</p><script>
const tenuti = []; let n = 0;
const passo = () => { const a = new Uint8Array(50e6); for (let i = 0; i < a.length; i += 4096) a[i] = Math.random() * 255; tenuti.push(new Blob([a])); n += 1; if (n < 36) setTimeout(passo, 60); };
setTimeout(passo, 1500);
</script></body>`;
const diFilo = (app) => app.evaluate(({ app: a }) => Math.round(a.getAppMetrics().find((m) => m.type === 'Browser').memory.workingSetSize / 1024));

test('r3 una pagina che accumula memoria si chiude, e Filo non si gonfia al posto suo', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  try {
    const prima = await diFilo(app);
    await modelloFinto(app, [{ text: '', toolCalls: [pagina('p1', GONFIA)] }, { text: 'Ecco.' }]);
    await chiedi(page, 'una pagina');
    await expect(page.locator('.dash-pagina').first()).toBeVisible({ timeout: 15_000 });
    let massimo = prima;
    for (let i = 0; i < 15 && !(await page.locator('.dash-pagina-ferma').count()); i += 1) {
      await page.waitForTimeout(1000);
      massimo = Math.max(massimo, await diFilo(app));
    }
    console.log(`[misura] processo di Filo: ${prima} MB prima, ${massimo} MB al massimo`);
    expect(massimo - prima, 'MB cresciuti nel processo di Filo per colpa della pagina').toBeLessThan(1200);
  } finally {
    await ripristina(app);
  }
});
