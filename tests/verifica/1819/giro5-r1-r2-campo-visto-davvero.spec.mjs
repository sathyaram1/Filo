// Verifica #1819, giro 5: un campo visibile perde la proposta se la pagina ha una decorazione trasparente posata sopra
// con ::before o ::after (r1); un campo cliccato e poi coperto o ritagliato dalla pagina la tiene (r2).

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

const CAMPO = '<input type="email" id="e" placeholder="Email" style="width:280px;height:36px;box-sizing:border-box;font-size:16px">';
const MODULO = `<div class="card" style="position:relative;width:340px;padding:30px;border:1px solid #ccc;border-radius:12px"><h2>Accedi</h2>${CAMPO}<button>Entra</button></div>`;
const pagina = (css, corpo) => `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:40px;font:16px sans-serif}${css}</style><body>${corpo}</body>`;

// Tutte lasciano leggere il campo: tinte quasi trasparenti, una cornice sfumata ritagliata al solo bordo, una riga di 2 px.
const DECORAZIONI = {
  'cornice sfumata attorno al riquadro di accesso': pagina('.card::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:2px;background:linear-gradient(45deg,#f60,#06f);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none}', MODULO),
  'riflesso chiaro sul riquadro di accesso': pagina('.card::before{content:"";position:absolute;inset:0;border-radius:inherit;background:linear-gradient(180deg,rgba(255,255,255,.15),rgba(255,255,255,0));pointer-events:none}', MODULO),
  'righe leggere su tutta la pagina': pagina('body::after{content:"";position:fixed;inset:0;pointer-events:none;z-index:99;background:repeating-linear-gradient(rgba(0,0,0,.03) 0 1px,transparent 1px 3px)}', MODULO),
  'riga colorata sotto il campo': pagina('.riga{position:relative;display:inline-block}.riga::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(#06f,#06f) bottom/100% 2px no-repeat}', `<div class="riga">${CAMPO}</div>`),
};

for (const [nome, html] of Object.entries(DECORAZIONI)) {
  test(`r1 ${nome}: il campo visibile cliccato riceve la proposta`, async ({ app, openTab, testServer }) => {
    await accountFinto(app);
    const page = await testServer.openReady(openTab, html);
    await page.click('#e');
    await expect.poll(() => mostrata(app), { timeout: 5000 }).toBe(true);
  });
}

const NASCONDI = {
  'una finestra della pagina copre tutto': () => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:999';
    d.innerHTML = '<h1>Cookie</h1><button style="position:absolute;left:70px;top:190px;width:280px;height:40px">Accetta</button>';
    document.body.appendChild(d);
  },
  'il campo è ritagliato via': () => { document.getElementById('e').style.clipPath = 'inset(100%)'; },
  'il riquadro che lo contiene si chiude': () => {
    const c = document.querySelector('.card');
    c.querySelector('h2').remove();
    c.style.cssText += ';height:0;padding:0;border:0;overflow:hidden';
  },
};

for (const [nome, f] of Object.entries(NASCONDI)) {
  test(`r2 dopo il clic ${nome}: la proposta sparisce e il clic nel punto lascia il campo vuoto`, async ({ app, openTab, testServer }) => {
    await accountFinto(app);
    const page = await testServer.openReady(openTab, pagina('', MODULO));
    await page.click('#e');
    await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
    await page.evaluate(`(${f.toString()})()`);
    await page.waitForTimeout(2000);
    const c = await mostrata(app);
    if (c) await (await aspettaFinestra(app, (w) => w.url() === 'filo://shell/proposta-email.html', 'la vista della proposta non è nata')).click('#voce');
    await page.waitForTimeout(400);
    expect.soft(c).toBe(false);
    expect(await page.inputValue('#e')).toBe('');
  });
}
