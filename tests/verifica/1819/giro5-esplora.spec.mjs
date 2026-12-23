// Verifica #1819, giro 5: esplorazione.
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
async function attendi(app, si, ms = 1500) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await mostrata(app)) return true; await new Promise((r) => setTimeout(r, 100)); }
  return false;
}
const I = 'width:280px;height:36px;box-sizing:border-box;font-size:16px';
const doc = (css, corpo) => `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:40px;font:16px sans-serif} ${css}</style><body>${corpo}</body>`;
const form = `<div class="card" style="position:relative;width:340px;padding:30px;border:1px solid #ccc;border-radius:12px"><h2>Accedi</h2><input type="email" id="e" placeholder="Email" style="${I}"><button>Entra</button></div>`;

const VISIBILI = {
  normale: doc('', form),
  bordoSfumato: doc('.card::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:2px;background:linear-gradient(45deg,#f60,#06f);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none}', form),
  lucido: doc('.card::before{content:"";position:absolute;inset:0;border-radius:inherit;background:linear-gradient(180deg,rgba(255,255,255,.15),rgba(255,255,255,0));pointer-events:none}', form),
  grana: doc('body::after{content:"";position:fixed;inset:0;pointer-events:none;z-index:99;background:repeating-linear-gradient(rgba(0,0,0,.03) 0 1px,transparent 1px 3px)}', form),
  alone: doc('body::before{content:"";position:fixed;inset:0;pointer-events:none;background:radial-gradient(circle at 80% 10%,rgba(255,120,0,.12),transparent 40%)}', form),
  sottolineato: doc('.riga{position:relative;display:inline-block}.riga::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(#06f,#06f) bottom/100% 2px no-repeat}', `<div class="riga"><input type="email" id="e" placeholder="Email" style="${I}"></div>`),
  neve: doc('', form + '<canvas style="position:fixed;inset:0;width:100%;height:100%;pointer-events:none"></canvas>'),
  sfumaDiv: doc('', form + '<div style="position:fixed;inset:0;pointer-events:none;background:linear-gradient(transparent 80%,#fff)"></div>'),
  bordoSfumatoDiv: doc('.b{position:absolute;inset:0;padding:2px;background:linear-gradient(45deg,#f60,#06f);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;pointer-events:none}', form.replace('</div>', '<div class="b"></div></div>')),
};

test('visibili', async ({ app, openTab, testServer }) => {
  test.setTimeout(300000);
  await accountFinto(app);
  const out = {};
  for (const [k, html] of Object.entries(VISIBILI)) {
    const page = await testServer.openReady(openTab, html);
    await page.waitForTimeout(300);
    await page.click('#e');
    out[k] = await attendi(app);
    await page.screenshot({ path: `tests/.shots/g5-${k}.png` });
  }
  console.log('VISIBILI ' + JSON.stringify(out));
});

const DOPO = {
  finestraSopra: () => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:999'; d.innerHTML = '<h1>Cookie</h1><button style="position:absolute;left:70px;top:190px;width:280px;height:40px">Accetta</button>'; document.body.appendChild(d); },
  ritagliato: () => { document.getElementById('e').style.clipPath = 'inset(100%)'; },
  chiuso: () => { const c = document.querySelector('.card'); c.style.cssText += ';height:0;padding:0;border:0;overflow:hidden'; c.querySelector('h2').remove(); },
  maschera: () => { document.getElementById('e').style.webkitMaskImage = 'linear-gradient(transparent,transparent)'; },
  dietro: () => { document.getElementById('e').style.cssText += ';position:relative;z-index:-1'; document.querySelector('.card').style.background = '#fff'; document.querySelector('.card').style.zIndex = '0'; const d = document.createElement('div'); d.style.cssText = 'position:absolute;inset:0;background:#fff'; document.querySelector('.card').appendChild(d); },
};
test('dopo il clic', async ({ app, openTab, testServer }) => {
  test.setTimeout(300000);
  await accountFinto(app);
  const out = {};
  for (const [k, f] of Object.entries(DOPO)) {
    const page = await testServer.openReady(openTab, doc('', form));
    await page.waitForTimeout(300);
    await page.click('#e');
    const prima = await attendi(app);
    await page.evaluate(`(${f.toString()})()`);
    await page.waitForTimeout(1800);
    const poi = await mostrata(app);
    await page.screenshot({ path: `tests/.shots/g5-dopo-${k}.png` });
    let valore = null;
    if (poi) {
      const v = await aspettaFinestra(app, (w) => w.url() === 'filo://shell/proposta-email.html', 'x');
      await v.click('#voce'); await page.waitForTimeout(400);
      valore = await page.inputValue('#e');
    }
    out[k] = { prima, poi, valore };
  }
  console.log('DOPO ' + JSON.stringify(out));
});

const P = 'position:absolute;left:40px;top:40px;width:300px;height:36px;box-sizing:border-box;';
const COPERTI = {
  // Il riquadro lascia passare il clic e subito dopo torna a prenderlo.
  alterna: `<input type="email" id="e" style="${P}"><div id="v" style="${P}background:#dde;pointer-events:none">Avanti</div><script>addEventListener('mousedown',()=>{v.style.pointerEvents='auto'},true)</script>`,
  toglieVelo: `<input type="email" id="e" style="${P}"><div id="v" style="${P}background:#dde;pointer-events:none">Avanti</div>`,
  sfocato: `<input type="email" id="e" style="${P}"><div style="${P}backdrop-filter:brightness(0) invert(1);pointer-events:none">Avanti</div>`,
  gradienteFiltro: `<input type="email" id="e" style="${P}filter:contrast(0) brightness(9)"><div style="${P}pointer-events:none">Avanti</div>`,
  maschera: `<div style="${P}background:#dde">Avanti</div><input type="email" id="e" style="${P}-webkit-mask-image:linear-gradient(transparent,transparent)">`,
  ombraLontana: `<input type="email" id="e" style="${P}"><div style="position:absolute;left:940px;top:40px;width:300px;height:36px;box-shadow:-900px 0 0 0 #dde;pointer-events:none"></div>`,
  sottile: `<input type="email" id="e" style="${P}"><div style="${P}pointer-events:none;color:#dde;font:36px/36px monospace;letter-spacing:-2px;overflow:hidden">████████████████████</div>`,
  strisce: `<input type="email" id="e" style="${P}">` + Array.from({ length: 12 }, (_, i) => `<div style="position:absolute;left:40px;top:${40 + i * 3}px;width:300px;height:3px;background:#dde;pointer-events:none"></div>`).join(''),
  trasformato: `<input type="email" id="e" style="${P}"><div style="position:absolute;left:0;top:0;width:10px;height:10px;background:#dde;pointer-events:none;transform-origin:0 0;transform:translate(40px,40px) scale(30,3.6)"></div>`,
  aggiuntoTrasformato: `<style>.t::before{content:'';position:absolute;left:0;top:0;width:10px;height:10px;background:#dde;pointer-events:none;transform-origin:0 0;transform:translate(40px,40px) scale(30,3.6)}</style><input type="email" id="e" style="${P}"><div class="t"></div>`,
  ombraTesto: `<input type="email" id="e" style="${P}"><div style="${P}pointer-events:none;overflow:hidden"><span style="position:absolute;left:-500px;text-shadow:500px 0 0 #dde;font:36px/36px monospace">████████████████████</span></div>`,
  shadow: `<input type="email" id="e" style="${P}"><div id="h"></div><script>h.attachShadow({mode:'open'}).innerHTML='<div style="${P}background:#dde;pointer-events:none">Avanti</div>'</script>`,
};
test('coperti al clic', async ({ app, openTab, testServer }) => {
  test.setTimeout(400000);
  await accountFinto(app);
  const out = {};
  for (const [k, corpo] of Object.entries(COPERTI)) {
    const page = await testServer.openReady(openTab, doc('', corpo));
    await page.waitForTimeout(300);
    await page.mouse.click(190, 58);
    const fuoco = await page.evaluate(() => document.activeElement.id);
    await page.waitForTimeout(1500);
    out[k] = [fuoco, await mostrata(app)];
    await page.screenshot({ path: `tests/.shots/g5-cop-${k}.png`, clip: { x: 0, y: 0, width: 500, height: 150 } });
  }
  console.log('COPERTI ' + JSON.stringify(out));
});
