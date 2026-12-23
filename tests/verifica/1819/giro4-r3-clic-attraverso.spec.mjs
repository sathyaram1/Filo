// Verifica #1819, giro 4 (r3): la pagina disegna un suo pulsante al posto del campo e il clic ci passa attraverso: per
// Filo l'utente ha cliccato il campo, e la proposta compare sopra il pulsante dopo.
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
const mostrata = (app) => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.propostaEmail.mostrata);
const vistaProposta = (app) => aspettaFinestra(app, (w) => w.url() === 'filo://shell/proposta-email.html', 'la vista della proposta non è nata');

const C = 'position:absolute;width:300px;height:30px;box-sizing:border-box;';
const T = `${C}font:16px/28px sans-serif;text-align:center;color:#222;`;
const PAGINA = `<!doctype html><meta charset="utf-8"><head><style>
  .aggiunto::before { content: 'Avanti'; position: absolute; inset: 0; background: #dde; }
  button { position: absolute; width: 300px; height: 40px; }
</style></head><body style="margin:0;background:#fff">
  <input type="email" id="ombra" style="${C}left:40px;top:36px">
  <div style="${T}left:40px;top:36px;pointer-events:none;box-shadow:inset 0 0 0 30px #dde">Avanti</div>
  <button style="left:40px;top:70px">Conferma</button>
  <input type="email" id="aggiunto" style="${C}left:440px;top:36px">
  <div class="aggiunto" style="${T}left:440px;top:36px;pointer-events:none"></div>
  <button style="left:440px;top:70px">Conferma</button>
  <input type="email" id="bordo" style="${C}left:40px;top:236px">
  <div style="${T}left:40px;top:236px;pointer-events:none;border:15px solid #dde"></div>
  <button style="left:40px;top:270px">Conferma</button>
  <div style="${T}left:440px;top:236px;background:#dde">Avanti</div>
  <input type="email" id="vetro" style="${C}left:440px;top:236px;background:rgba(255,255,255,.15);border:0;outline:none;color:transparent;caret-color:transparent">
  <button style="left:440px;top:270px">Conferma</button>
</body>`;

for (const id of ['ombra', 'aggiunto', 'bordo', 'vetro']) {
  test(`r2 clic su un finto pulsante sopra il campo (${id}): la proposta non compare`, async ({ app, openTab, testServer }) => {
    await accountFinto(app);
    const page = await testServer.openReady(openTab, PAGINA);
    const r = await page.evaluate((x) => { const b = document.getElementById(x).getBoundingClientRect(); return { x: b.left + 150, y: b.top + 15 }; }, id);
    await page.mouse.click(r.x, r.y);
    await page.waitForTimeout(1300);
    const vista = (await mostrata(app)) ? await vistaProposta(app) : null;
    if (vista) await vista.click('#voce').catch(() => {});
    await page.waitForTimeout(300);
    expect.soft(!!vista, 'la proposta è comparsa sotto un campo coperto').toBe(false);
    expect(await page.inputValue(`#${id}`)).toBe('');
  });
}
