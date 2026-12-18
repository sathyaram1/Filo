// #2378.2 giro 1 — una chat che cambia conversazione senza ricaricare (l'indirizzo cambia) subito dopo la ricarica: il
// testo scritto per la prima conversazione non deve finire nell'editor della seconda.
import { test, expect } from '../../fixtures/electron.mjs';

const pagina = `<!doctype html><html><head><title>Chat</title></head><body style="margin:0;padding:24px;font-family:sans-serif">
<nav><button id="anna">Anna</button> <button id="marco">Marco</button></nav>
<h2 id="con">Anna</h2>
<div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un messaggio" style="width:420px;min-height:60px;border:1px solid #999"></div>
<script>
  // Come le chat web: la conversazione sta nell'indirizzo, il riquadro per scrivere è lo stesso e si svuota al cambio.
  const box = document.getElementById('box');
  function apri(chi) {
    history.pushState({}, '', location.pathname + '?c=' + chi);
    document.getElementById('con').textContent = chi;
    box.textContent = '';
  }
  document.getElementById('anna').onclick = () => apri('anna');
  document.getElementById('marco').onclick = () => apri('marco');
</script></body></html>`;

function quanti(app) {
  return app.evaluate(async () => {
    const rq = process.mainModule.require;
    const T = rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js'));
    return (await T.stato()).campi;
  });
}

const testo = (page) => page.locator('#box').evaluate((el) => el.innerText.trim());

test('r1 il testo per Anna non finisce nella conversazione con Marco aperta subito dopo la ricarica', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina);
  await page.locator('#box').click();
  await page.keyboard.type('Anna, ci vediamo alle otto');
  await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  // Appena ricaricata, l'utente apre un'altra conversazione: l'indirizzo cambia, la pagina no.
  await page.locator('#marco').click();
  await expect(page.locator('#con')).toHaveText('marco');
  await page.waitForTimeout(4500);
  expect(await testo(page)).toBe('');
});
