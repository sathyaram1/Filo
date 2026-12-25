// #2116.3 giro 2, esplorazione: password mostrata nei modi che i siti usano, Filo spento sul sito, riquadro in moto.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, manda, quota, ROSA, ROSA_CSS, STILE } from './aiuto.mjs';

const rossi = (app, url) => app.evaluate(({ nativeImage }, u) => {
  const img = nativeImage.createFromDataURL(u); const b = img.toBitmap(); let n = 0;
  for (let i = 0; i < b.length; i += 4) if (b[i + 2] > 200 && b[i + 1] < 90 && b[i] < 90) n++;
  return n;
}, url);
const salva = (n, url) => { mkdirSync('tests/.shots/2116.3', { recursive: true }); if (url) writeFileSync(`tests/.shots/2116.3/${n}.png`, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')); };
const CSS = 'color:rgb(255,0,0);background:#fff;font:bold 20px sans-serif;width:180px;border:0;outline:0';

const accessi = {
  'gia compilata, mostrata col tasto': {
    corpo: `<input id="k" type="password" value="Gatto.Rosso.77" style="${CSS}"><button id="m" onclick="k.type='text'">Vedi</button>`,
    fai: async (f) => { await f.locator('#m').click(); },
  },
  'scritta in fretta e mostrata': {
    corpo: `<input id="k" type="password" style="${CSS}"><button id="m" onclick="k.type='text'">Vedi</button>`,
    fai: async (f, page) => { await f.locator('#k').click(); await page.keyboard.type('Gatto.Rosso.77'); await f.locator('#m').click(); },
  },
  'compilata dal sito e mostrata da sé': {
    corpo: `<input id="k" type="password" style="${CSS}"><script>setTimeout(()=>{k.value='Gatto.Rosso.77'},900);setTimeout(()=>{k.type='text'},1800)</script>`,
    fai: async () => {},
  },
  'mostrata in un componente aperto': {
    corpo: `<div id="o"></div><script>const r=o.attachShadow({mode:'open'});r.innerHTML='<input id="k" type="password" style="${CSS}"><button id="m">Vedi</button>';r.getElementById('m').onclick=()=>{r.getElementById('k').type='text'}</script>`,
    fai: async (f, page) => { await f.locator('#k').click(); await page.keyboard.type('Gatto.Rosso.77'); await f.locator('#m').click(); },
  },
};
for (const [nome, { corpo, fai }] of Object.entries(accessi)) {
  test(`esplora2: password ${nome}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const u = testServer.html(`<!doctype html><body style="margin:0;background:${ROSA_CSS}">${corpo}</body>`, { pubblico: true });
    const page = await apri(app, openTab, testServer, `<iframe id="f" src="${u}" style="${STILE}"></iframe>`);
    await fai(page.frameLocator('#f'), page);
    await new Promise((r) => setTimeout(r, 300));
    const { url, ms } = await manda(app, page);
    salva(`password-${nome.replace(/\W+/g, '-')}`, url);
    console.log(`ESITO password ${nome}: rossi ${url && await rossi(app, url)} rosa ${url && await quota(app, page, url, await page.locator('#f').boundingBox(), ROSA)} ${ms} ms`);
    expect(url).toBeTruthy();
    expect(await rossi(app, url)).toBe(0);
  });
}

for (const [nome, lista] of [['contenuto', ['sito-pubblico.test']], ['pagina', ['127.0.0.1']]]) {
  test(`esplora2: Filo spento sul sito del ${nome}, con una casella compilata nel contenuto`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    await app.evaluate(async (_e, l) => { await globalThis.SN_STORAGE.updateSettings({ blocklist: l }); }, lista);
    const u = testServer.html(`<!doctype html><body style="margin:0;background:${ROSA_CSS}"><input name="q" value="pizza a Trento"></body>`, { pubblico: true });
    const page = await apri(app, openTab, testServer, `<iframe id="f" src="${u}" style="${STILE}"></iframe>`).catch((e) => { console.log('ESITO non pronta', e.message.slice(0, 100)); return null; });
    if (!page) return;
    const { url, ms } = await manda(app, page);
    salva(`spento-${nome}`, url);
    console.log(`ESITO spento ${nome}: rosa ${url && await quota(app, page, url, await page.locator('#f').boundingBox(), ROSA)} ${ms} ms`);
  });
}

for (const k of [1, 2, 3]) {
  test(`esplora2: riquadro con la carta in moto veloce ${k}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const u = testServer.html(`<!doctype html><body style="margin:0;background:${ROSA_CSS}"><input autocomplete="cc-number" value="4111 1111 1111 1111" style="${CSS}"></body>`, { pubblico: true });
    const page = await apri(app, openTab, testServer, `<style>@keyframes m{from{transform:translateX(0)}to{transform:translateX(500px)}}</style><iframe id="f" src="${u}" style="${STILE};animation:m .5s linear infinite alternate"></iframe>`);
    const { url, ms } = await manda(app, page);
    salva(`moto-${k}`, url);
    console.log(`ESITO moto ${k}: rossi ${url && await rossi(app, url)} ${ms} ms`);
  });
}
