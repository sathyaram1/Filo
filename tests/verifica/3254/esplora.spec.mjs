import { test, expect } from '../../fixtures/electron.mjs';

const RETE = 'rete-pubblicitaria.test';
const NEGOZIO = 'negozio-finto.test';
test.use({ hostInPiu: [RETE, NEGOZIO] });
const su = (url, host) => url.replace(/\/\/[^/:]+/, `//${host}`);

const modello = (app, risposta, ritardo = 0) => app.evaluate(({ BrowserWindow }, o) => {
  globalThis.__domande = [];
  globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async (m) => {
    globalThis.__domande.push(m[1].content);
    if (o.ritardo) await new Promise((ok) => setTimeout(ok, o.ritardo));
    return o.risposta;
  });
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  globalThis.__vis = [];
  const inizia = tm._iniziaGiudizio.bind(tm);
  tm._iniziaGiudizio = (t, ...a) => {
    const v = t.view; const vero = v.setVisible.bind(v);
    v.setVisible = (x) => { globalThis.__vis.push(`${x} ${new Error().stack.split('\n').slice(2, 5).map((r) => r.trim().replace(/.*\/src\//, '')).join(' < ')}`); return vero(x); };
    return inizia(t, ...a);
  };
}, { risposta, ritardo });
const B = (js) => `<title>Pagina</title><button id="b" style="width:200px;height:60px" onclick="${js}">vai</button>`;

for (const [nome, privacy, come] of [['serie', false, ''], ['serie noopener', false, ",'_blank','noopener'"], ['privacy', true, '']]) {
  test(`visibile da nascosta: ${nome}`, async ({ app, openTab, testServer }) => {
    if (privacy) await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ security: { cookies: { mode: 'privacy' }, cookieMode: 'privacy' } }));
    const url = su(testServer.html('<title>AD</title><body style="background:red;margin:0"><h1>PUBBLICITA</h1>'), NEGOZIO);
    const page = await openTab(testServer.html(B(`window.open('${url}'${come.replace(/'/g, "\\'").replace(/\\'/g, "'")})`), { pubblico: true }));
    await modello(app, 'pubblicita', 1300);
    await page.click('#b');
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.inGiudizio.length), { timeout: 4000 }).toBe(1);
    await page.waitForTimeout(700);
    const r = await app.evaluate(async ({ BrowserWindow, desktopCapturer }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const t = w._filoTabs.inGiudizio[0];
      const img = (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 900, height: 700 } }))[0].thumbnail;
      return { vis: t && t.view.getVisible(), b: t && t.view.getBounds(), giri: globalThis.__vis, png: img.toPNG().toString('base64') };
    });
    const { writeFileSync, mkdirSync } = await import('node:fs');
    mkdirSync('tests/.shots', { recursive: true });
    writeFileSync(`tests/.shots/nascosta-${nome.replace(' ', '-')}.png`, Buffer.from(r.png, 'base64'));
    delete r.png;
    console.log(nome, JSON.stringify(r, null, 1));
  });
}
