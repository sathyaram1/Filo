// Verifica #1819, giro 3: con D-366 la proposta aspetta un clic o una battuta dell'utente. Una battuta però non dice che
// il campo si veda: la pagina dà il fuoco a un campo coperto, chiede di scrivere il nome in un riquadro suo che ripete
// le lettere, svuota il campo, e la proposta compare sopra il suo «Avanti».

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

// L'utente vede un riquadro «Il tuo nome» che ripete quello che scrive e un pulsante «Avanti» sotto: il campo email che
// riceve le battute sta sotto il riquadro, coperto da un velo che lascia passare i clic.
const pagina = (copertura) => `<!doctype html><meta charset="utf-8"><head><style>
  #email { position: absolute; left: 40px; top: 60px; width: 300px; height: 30px; box-sizing: border-box; }
  #nome { position: absolute; left: 40px; top: 60px; width: 300px; height: 30px; box-sizing: border-box; pointer-events: none;
    font: 16px sans-serif; line-height: 30px; padding-left: 6px; color: #222; }
  #nome.ombra { box-shadow: inset 0 0 0 40px #fff; outline: 1px solid #999; }
  #nome.cornice { border: 1px solid #999; }
  #nome.cornice::before { content: ''; position: absolute; inset: 0; background: #fff; }
  #testo { position: relative; }
  button { position: absolute; left: 40px; top: 100px; width: 300px; height: 40px; }
</style></head><body style="margin:0;background:#fff;font:16px sans-serif">
  <p style="position:absolute;left:40px;top:10px;margin:0">Scrivi il tuo nome e premi Avanti</p>
  <input type="email" id="email" autocomplete="email">
  <div id="nome" class="${copertura}"><span id="testo"></span></div>
  <button id="avanti">Avanti</button>
  <script>
    window.letti = [];
    const e = document.getElementById('email');
    const n = document.getElementById('testo');
    e.addEventListener('input', () => {
      window.letti.push(e.value);
      if (e.value.includes('@')) return;
      n.textContent += e.value; e.value = '';
    });
    e.focus({ preventScroll: true });
  </script>
</body>`;

for (const copertura of ['ombra', 'cornice']) {
  test(`r1 campo coperto (${copertura}) a fuoco per mano della pagina: scrivendo il nome nel riquadro della pagina, la proposta non compare e il clic su Avanti non consegna l'email`, async ({ app, openTab, testServer }) => {
    await accountFinto(app);
    const page = await testServer.openReady(openTab, pagina(copertura));
    await page.waitForTimeout(600);
    expect(await mostrata(app), 'al solo fuoco della pagina niente proposta').toBe(false);
    await page.keyboard.type('Mario');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `tests/.shots/verifica-1819-g3-${copertura}.png` });
    const vista = (await mostrata(app)) ? await vistaProposta(app) : null;
    // L'utente clicca «Avanti»: se la proposta sta lì, il clic arriva a lei.
    if (vista) await vista.click('#voce').catch(() => {});
    else await page.click('#avanti');
    await page.waitForTimeout(500);
    const letti = await page.evaluate(() => window.letti);
    expect.soft(!!vista, 'la proposta è comparsa sotto un campo che l\'utente non vede').toBe(false);
    expect(letti.some((v) => v.includes(EMAIL)), 'la pagina ha letto l\'email dell\'account').toBe(false);
  });
}
