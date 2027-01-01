// #4303 giro 3, rilievo 2: un tasto che il sito usa resta suo anche quando l'effetto è lo schermo intero o sta dentro un
// componente della pagina.
import { test, expect } from '../../fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

const chat = (app, cosa) => app.evaluate(({ BrowserWindow }, cosa) => {
  const c = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto;
  if (cosa === 'prepara') c._vista();
  return cosa === 'barra' ? c.barraVisibile() : c.pronta;
}, cosa);

async function apri(app, openTab, testServer, html) {
  const page = await testServer.openReady(openTab, `<!doctype html><title>Video</title><body>${html}</body>`);
  await chat(app, 'prepara');
  await expect.poll(() => chat(app)).toBe(true);
  await tastieraAllaPagina(app);
  return page;
}

test('r2 F porta a schermo intero: uscendo non c’è una barra con la «f»', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, `<div id="d">video</div><script>addEventListener('keydown', (e) => { if (e.key === 'f') d.requestFullscreen(); });</script>`);
  await batti(app, ['f']);
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForTimeout(900);
  expect(await chat(app, 'barra')).toBe(false);
});

const LUNGO = '<p>Il knockout serve a capire cosa fa un gene.</p>'.repeat(60);
const A_TASTO = (js) => `<script>addEventListener('keydown', (e) => { if (e.key === 'n') { ${js} } });</script>`;
for (const [cosa, html] of [
  ['va alla pagina dopo', (s) => `${LUNGO}${A_TASTO(`location.href = '${s.html('<title>Dopo</title><p>La pagina dopo</p>')}';`)}`],
  ['scorre con un movimento dolce', () => `${LUNGO}<div id="fine">fine</div>${A_TASTO('fine.scrollIntoView({ behavior: \'smooth\' });')}`],
  ['scorre un riquadro interno', () => `<div id="box" style="height:200px;overflow:auto">${LUNGO}</div>${A_TASTO('box.scrollTop += 90;')}`],
  ['toglie l’audio a un video dentro un componente', () => `<div id="h"></div><script>h.attachShadow({ mode: 'open' }).innerHTML = '<video></video>';</script>${A_TASTO('const v = h.shadowRoot.querySelector(\'video\'); v.muted = !v.muted;')}`],
]) {
  test(`r2 N ${cosa}: la barra non compare`, async ({ app, openTab, testServer }) => {
    const page = await apri(app, openTab, testServer, html(testServer));
    await batti(app, ['n']);
    await page.waitForTimeout(1200);
    expect(await chat(app, 'barra')).toBe(false);
  });
}

test('r2 il tasto cambia qualcosa dentro un componente: la barra non compare', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, `<div id="h"></div><script>const s = h.attachShadow({ mode: 'open' }); s.innerHTML = '<b>0</b>';
    addEventListener('keydown', (e) => { if (e.key === 'm') s.querySelector('b').textContent = 'muto'; });</script>`);
  await batti(app, ['m']);
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => h.shadowRoot.textContent)).toBe('muto');
  expect(await chat(app, 'barra')).toBe(false);
});
