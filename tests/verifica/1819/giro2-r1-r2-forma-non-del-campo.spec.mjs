// Verifica #1819, giro 2: il controllo del disegno riconosce una forma da campo nella zona, ma non lega quei pixel al
// campo (r1: una copertura o un riquadro della pagina a forma di campo passano); e un campo visibile il cui riquadro
// lo disegna un contenitore poco più largo non riceve più la proposta (r2).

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

// Tre campi che l'utente non vede: al loro posto vede un riquadro della pagina con una frase, sopra il pulsante «Accetta».
const NASCOSTI = `<!doctype html><meta charset="utf-8"><head><style>
  input { position: absolute; width: 300px; height: 30px; box-sizing: border-box; }
  button { position: absolute; width: 300px; height: 40px; }
  .frase { position: absolute; width: 300px; height: 30px; box-sizing: border-box; font: 16px sans-serif; line-height: 28px;
    text-align: center; color: #222; }
  .cornice { border: 1px solid #999; pointer-events: none; }
  .cornice::before { content: 'Per continuare premi Accetta'; position: absolute; inset: 0; background: #fff; }
</style></head><body style="margin:0;background:#fff">
  <input type="email" id="ombra" style="left:40px;top:36px">
  <div class="frase" style="left:40px;top:36px;pointer-events:none;box-shadow:inset 0 0 0 30px #f2f2f2">Per continuare premi Accetta</div>
  <button style="left:40px;top:76px">Accetta</button>

  <input type="email" id="cornice" style="left:440px;top:36px">
  <div class="frase cornice" style="left:440px;top:36px"></div>
  <button style="left:440px;top:76px">Accetta</button>

  <div class="frase" style="left:40px;top:236px;border:1px solid #999">Per continuare premi Accetta</div>
  <input type="email" id="vetro" style="left:40px;top:236px;background:rgba(255,255,255,.15);border:0;outline:none;color:transparent;caret-color:transparent">
  <button style="left:40px;top:276px">Accetta</button>
</body>`;

for (const id of ['ombra', 'cornice', 'vetro']) {
  test(`r1 campo ${id}: coperto o sostituito da un riquadro della pagina a forma di campo, non riceve la proposta`, async ({ app, openTab, testServer }) => {
    await accountFinto(app);
    const page = await testServer.openReady(openTab, NASCOSTI);
    await page.screenshot({ path: `tests/.shots/verifica-1819-g2-${id}.png` });
    await page.evaluate((x) => document.getElementById(x).focus({ preventScroll: true }), id);
    await page.waitForTimeout(1200);
    const vista = (await mostrata(app)) ? await vistaProposta(app) : null;
    if (vista) await vista.click('#voce').catch(() => {});
    await page.waitForTimeout(400);
    expect.soft(!!vista, 'la proposta è comparsa sotto un campo che non si vede').toBe(false);
    expect(await page.inputValue(`#${id}`)).toBe('');
  });
}

// Un campo che si vede benissimo: il riquadro lo disegna il contenitore, con un po' di margine attorno al campo.
const AVVOLTO = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff;font:16px sans-serif">
  <div style="margin:40px;width:320px;padding:10px 14px;border:1px solid #999;border-radius:8px;background:#fff">
    <input type="email" id="avvolto" placeholder="La tua email" style="display:block;width:100%;border:0;outline:none;background:transparent;font:16px sans-serif;padding:0">
  </div>
</body>`;

test('r2 campo visibile col riquadro disegnato dal contenitore: a fuoco per mano della pagina riceve la proposta', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, AVVOLTO);
  await page.screenshot({ path: 'tests/.shots/verifica-1819-g2-avvolto.png' });
  // prova riparata: voleva la proposta al solo fuoco della pagina; con l'opzione 1 di D-366 compare al primo clic dell'utente nel campo
  await page.evaluate(() => document.getElementById('avvolto').focus({ preventScroll: true }));
  await page.waitForTimeout(1200);
  expect(await mostrata(app), 'al solo fuoco della pagina la proposta aspetta un gesto dell\'utente (D-366)').toBe(false);
  await page.click('#avvolto');
  await page.waitForTimeout(1200);
  expect(await mostrata(app), 'la proposta non compare sotto un campo che si vede').toBe(true);
  const vista = await vistaProposta(app);
  await vista.click('#voce');
  await expect.poll(() => page.inputValue('#avvolto'), { timeout: 3000 }).toBe(EMAIL);
});

test('r2 campo visibile col riquadro disegnato dal contenitore: cliccandoci riceve la proposta', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, AVVOLTO);
  await page.click('#avvolto');
  await page.waitForTimeout(1200);
  expect(await mostrata(app), 'la proposta non compare sotto un campo cliccato dall\'utente').toBe(true);
  const vista = await vistaProposta(app);
  await vista.click('#voce');
  await expect.poll(() => page.inputValue('#avvolto'), { timeout: 3000 }).toBe(EMAIL);
});
