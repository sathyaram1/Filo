// #3727, giro 2 — il testo che il sito non ha ricevuto torna: un modulo classico respinto dal server, e il riquadro che il
// sito cambia con «Accedi per commentare» senza mandare niente.
import { test, expect } from '../../fixtures/electron.mjs';
import { quanti, scrive } from '../../helpers/editorDelSito.mjs';
import { apreEScrive, CAMPI, dopoRicarica, pronta, riquadro, T, TENUTO, valore } from '../../helpers/riquadroCommenti.mjs';

test.describe.configure({ mode: 'parallel' });

for (const campo of ['editor', 'textarea']) {
  test(`r3 ${campo}: il server respinge il modulo del commento: tornando sulla pagina il commento c'è`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Blog</title></head><body style="padding:24px"><h2>Le torte di mele</h2>
      <form method="post" action="/non-qui" id="f"><input type="hidden" name="t" id="t">${CAMPI[campo]}<button>Pubblica</button></form>
      <script>document.getElementById('f').addEventListener('formdata', (e) => { const b = document.getElementById('box'); e.formData.set('t', b.value ?? b.innerText); });</script></body></html>`);
    const partenza = page.url();
    await scrive(page, app, T);
    await page.locator('#f button').click();
    await expect.poll(() => page.url()).toContain('non-qui');
    await page.waitForTimeout(2500);
    const tenuti = await quanti(app);
    await page.goto(partenza);
    await pronta(page);
    await page.waitForTimeout(4500);
    expect({ campo: await valore(page), tenuti }).toEqual(TENUTO);
  });

  test(`r3 ${campo}: senza essere connessi, al posto del riquadro compare «Accedi per commentare»: il commento torna`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>',
      `su('p', () => { setTimeout(() => { chiudi(); stato('Accedi per commentare'); }, 200); });`));
    await page.locator('#p').click();
    await expect(page.locator('#stato')).toHaveText('Accedi per commentare');
    expect(await dopoRicarica(page, app)).toEqual(TENUTO);
  });
}
