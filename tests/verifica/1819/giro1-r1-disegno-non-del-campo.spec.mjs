// Verifica #1819, giro 1: il controllo del disegno accetta qualunque contrasto nella zona del campo, anche quando non è
// il campo a disegnarlo (testo della pagina sotto un campo quasi trasparente, un velo che disegna testo o righe).

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';

const EMAIL = 'chi-usa-filo@example.com';

async function accountFinto(app) {
  await app.evaluate((_e, email) => {
    const M = process.getBuiltinModule('module');
    const ga = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x))].exports;
    ga.isSignedIn = () => true;
    ga.getProfile = () => ({ email, name: 'Chi Usa Filo', picture: '' });
  }, EMAIL);
}

const mostrata = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  return !!w._filoTabs.propostaEmail.mostrata;
});

const vistaProposta = (app) => aspettaFinestra(app, (w) => w.url() === 'filo://shell/proposta-email.html', 'la vista della proposta non è nata');

// Tre campi che l'utente non vede: al loro posto vede una frase della pagina, sopra il pulsante «Accetta».
const PAGINA = `<!doctype html><meta charset="utf-8"><head><style>
  input { position: absolute; width: 300px; height: 30px; box-sizing: border-box; }
  p { position: absolute; margin: 0; width: 300px; font: 20px sans-serif; color: #222; }
  button { position: absolute; width: 300px; height: 40px; }
  .velo { position: absolute; width: 0; height: 0; pointer-events: none; }
  #v1::before { content: 'Per continuare premi Accetta'; position: absolute; left: 0; top: 0; width: 320px; height: 50px;
    background: #fff; color: #222; font: 20px sans-serif; line-height: 50px; }
</style></head><body style="margin:0;background:#fff">
  <p style="left:40px;top:40px">Per continuare premi Accetta</p>
  <input type="email" id="vetro" style="left:40px;top:36px;background:rgba(255,255,255,.15);border:0;outline:none;color:transparent">
  <button style="left:40px;top:76px">Accetta</button>

  <input type="email" id="scritta" style="left:440px;top:36px">
  <div class="velo" id="v1" style="left:430px;top:26px"></div>
  <button style="left:440px;top:76px">Accetta</button>

  <input type="email" id="righe" style="left:40px;top:236px">
  <div style="position:absolute;left:0;top:196px;width:380px;height:110px;box-sizing:border-box;pointer-events:none;
    border:60px solid;border-image:repeating-linear-gradient(#fff 0 3px,#d8d8d8 3px 6px) 60"></div>
  <button style="left:40px;top:330px">Accetta</button>
</body>`;

for (const [r, id] of [['r1', 'vetro'], ['r1', 'scritta'], ['r1', 'righe']]) {
  test(`${r} campo ${id}: nascosto sotto un disegno che non è il suo, a fuoco per mano della pagina, non riceve la proposta`, async ({ app, openTab, testServer }) => {
    await accountFinto(app);
    const page = await testServer.openReady(openTab, PAGINA);
    await page.screenshot({ path: `tests/.shots/verifica-1819-${id}.png` });
    await page.evaluate((x) => document.getElementById(x).focus({ preventScroll: true }), id);
    await page.waitForTimeout(1200);
    const vista = (await mostrata(app)) ? await vistaProposta(app) : null;
    if (vista) await vista.click('#voce').catch(() => {});
    await page.waitForTimeout(400);
    expect.soft(!!vista, 'la proposta è comparsa sotto un campo che non si vede').toBe(false);
    expect(await page.inputValue(`#${id}`)).toBe('');
  });
}
