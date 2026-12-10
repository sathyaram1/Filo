// Esplorazione della verifica #3069: si cancella prima della critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { tastoDestro, rigaDelNome, fotoDelMenu } from '../../helpers/menuLinguetta.mjs';
import { barraPage, comandaBarra } from '../../helpers/barra.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC', 'base64');
function wav(secondi) {
  const dati = 8000 * secondi;
  const b = Buffer.alloc(44 + dati, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + dati, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(dati, 40);
  return b;
}
const salva = (n, o) => writeFileSync(`${SHOTS}/v3069-esplora-${n}.json`, JSON.stringify(o, null, 1));

const stato = (menu) => menu.valuta(() => {
  const root = document.querySelector('.sn-menu:not(.sn-menu-sub)');
  if (!root) return null;
  const r = root.getBoundingClientRect();
  const btns = [...root.querySelectorAll('.sn-menu-griglia .sn-menu-row-btn')].filter((x) => x.getClientRects().length);
  const b = btns.map((x) => x.getBoundingClientRect());
  const nome = root.querySelector('.sn-menu-nome');
  return {
    icone: btns.map((x) => `${x.getAttribute('aria-label')}|${x.getAttribute('data-sn-verbo')}`),
    nome: nome ? nome.textContent : null, nomeTitle: nome ? nome.getAttribute('title') : null,
    nomeHtml: nome ? nome.innerHTML.slice(0, 300) : null,
    largo: Math.round(r.width), sinistra: Math.round(Math.min(...b.map((x) => x.left)) - r.left), destra: Math.round(r.right - Math.max(...b.map((x) => x.right))),
  };
});

async function pagina(openTab, testServer, titolo = 'Pane fatto in casa senza impastare: la ricetta facile') {
  const img = testServer.asset(PNG, 'image/png');
  const audio = testServer.asset(wav(65), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head>${titolo === null ? '' : `<title>${titolo}</title>`}</head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:2600px">
  <p id="testo">Questo è un paragrafo con parecchie parole da selezionare per vedere cosa dice la riga del nome a riposo.</p>
  <a id="link" href="http://127.0.0.1:9/ricette/pane/fatto-in-casa?x=1" style="display:inline-block;padding:8px">un collegamento</a>
  <p><input id="campo" name="cognome" placeholder="Il tuo cognome" style="width:300px"></p>
  <p><input id="anonimo" style="width:300px"></p>
  <img id="foto" src="${img}" width="160" height="90" alt="Un gatto rosso">
  <audio id="aud" src="${audio}" controls preload="auto" style="display:block"></audio>
  <video id="film" src="${audio}" width="700" height="300" preload="auto" style="display:block;background:#222"></video>
  <div id="vuoto" style="height:300px"></div>
  </body></html>`);
  await page.waitForFunction(() => document.getElementById('film').readyState >= 1 && document.getElementById('foto').complete);
  return page;
}

async function apri(page, sel, nomeShot) {
  const menu = menuDi(page);
  await page.locator(sel).click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(300);
  await menu.principale.screenshot({ path: `${SHOTS}/v3069-e-${nomeShot}.png` }).catch(() => {});
  return { menu, s: await stato(menu) };
}

test('esplora contesti', async ({ app, openTab, testServer }) => {
  const out = {};
  const page = await pagina(openTab, testServer);
  for (const [sel, n] of [['#film', 'film'], ['#aud', 'audio'], ['#link', 'link'], ['#foto', 'foto'], ['#campo', 'campo'], ['#anonimo', 'anonimo'], ['#vuoto', 'pagina']]) {
    const { menu, s } = await apri(page, sel, n);
    out[n] = s;
    if (await menu.piu.isVisible().catch(() => false)) {
      out[n].piuChiuso = await menu.piu.getAttribute('aria-label');
      await menu.piu.click();
      await page.waitForTimeout(400);
      out[n].piuAperto = await menu.piu.getAttribute('aria-label');
      await menu.piu.hover();
      await page.waitForTimeout(100);
      out[n].piuNome = (await stato(menu)).nome;
      await menu.principale.screenshot({ path: `${SHOTS}/v3069-e-${n}-piu.png` }).catch(() => {});
      out[n].dopoPiu = (await stato(menu)).icone;
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    salva('contesti', out);
  }
  await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('testo')); getSelection().removeAllRanges(); getSelection().addRange(r); });
  out.selezione = (await apri(page, '#testo', 'selezione')).s;
  await page.keyboard.press('Escape');
  salva('contesti', out);
});

test('esplora senza titolo', async ({ app, openTab, testServer }) => {
  const out = {};
  const page = await pagina(openTab, testServer, null);
  out.pagina = (await apri(page, '#vuoto', 'senzatitolo')).s;
  await page.keyboard.press('Escape');
  out.film = (await apri(page, '#film', 'senzatitolo-film')).s;
  await page.keyboard.press('Escape');
  salva('senzatitolo', out);
});

test('esplora appunti', async ({ app, openTab, testServer, shell }) => {
  const out = {};
  const page = await pagina(openTab, testServer);
  const leggi = () => app.evaluate(({ clipboard }) => clipboard.readText());
  const scrivi = (t) => app.evaluate(({ clipboard }, t) => clipboard.writeText(t), t);
  for (const [s, n] of [['#link', 'link'], ['#film', 'film'], ['#vuoto', 'pagina'], ['#foto', 'foto']]) {
    await scrivi('vuoto');
    const { menu } = await apri(page, s, `${n}-share`);
    const share = menu.icona('share');
    out[`share_${n}`] = { c: await share.count(), vis: await share.first().isVisible().catch(() => false) };
    if (out[`share_${n}`].vis) {
      await share.first().click();
      await page.waitForTimeout(1000);
      out[`share_${n}`].appunti = await leggi();
      await app.evaluate(async ({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
        const img = await w.webContents.capturePage();
        require('fs').writeFileSync(`${process.cwd()}/tests/.shots/v3069-e-win-${Date.now()}.png`, img.toPNG());
      }).catch(() => {});
      await page.screenshot({ path: `${SHOTS}/v3069-e-${n}-dopo-share.png` }).catch(() => {});
    }
    await page.keyboard.press('Escape');
    salva('appunti', out);
  }
  const { menu } = await apri(page, '#foto', 'foto-copia');
  out.copiaFoto = { c: await menu.icona('copy').count() };
  const storia = () => shell.evaluate(() => window.filoShell.message({ type: 'get_clipboard_history' }));
  out.copiaFoto.prima = JSON.stringify(await storia()).slice(0, 300);
  if (out.copiaFoto.c) {
    await menu.icona('copy').first().click();
    await page.waitForTimeout(1200);
    out.copiaFoto.testo = await leggi();
    out.copiaFoto.formati = await app.evaluate(({ clipboard }) => (clipboard.availableFormats ? clipboard.availableFormats() : 'n/d'));
    out.copiaFoto.dopo = JSON.stringify(await storia()).slice(0, 300);
  }
  await page.keyboard.press('Escape');
  const m2 = await apri(page, '#foto', 'foto-sub');
  if (await m2.menu.icona('copy').count()) {
    await m2.menu.icona('copy').first().click({ button: 'right' });
    await page.waitForTimeout(500);
    out.copiaFotoSub = await m2.menu.locator('.sn-menu-sub .sn-menu-item').allTextContents();
    await m2.menu.principale.screenshot({ path: `${SHOTS}/v3069-e-foto-sub-copy.png` }).catch(() => {});
  }
  await page.keyboard.press('Escape');
  const m3 = await apri(page, '#foto', 'foto-sub2');
  if (await m3.menu.icona('share').count()) {
    await m3.menu.icona('share').first().click({ button: 'right' });
    await page.waitForTimeout(500);
    out.shareFotoSub = await m3.menu.locator('.sn-menu-sub .sn-menu-item').allTextContents();
  }
  await page.keyboard.press('Escape');
  const m4 = await apri(page, '#link', 'link-sub');
  if (await m4.menu.icona('share').count()) {
    await m4.menu.icona('share').first().click({ button: 'right' });
    await page.waitForTimeout(500);
    out.shareLinkSub = await m4.menu.locator('.sn-menu-sub .sn-menu-item').allTextContents();
  }
  await page.keyboard.press('Escape');
  salva('appunti', out);
});

test('esplora immagine', async ({ app, openTab, testServer, shell }) => {
  const out = {};
  const page = await pagina(openTab, testServer, 'Titolo <img src=x onerror="document.title=1"> <b>b</b> 😀');
  out.paginaHtml = (await apri(page, '#vuoto', 'html')).s;
  await page.keyboard.press('Escape');
  const storia = () => shell.evaluate(() => window.filoShell.message({ type: 'get_clipboard_history' })).then((x) => JSON.stringify(x).slice(0, 200)).catch((e) => String(e));
  await app.evaluate(({ clipboard }) => clipboard.writeText('vuoto'));
  out.prima = await storia();
  const { menu } = await apri(page, '#foto', 'foto-copia');
  await menu.icona('copy').first().click();
  await page.waitForTimeout(1500);
  out.testo = await app.evaluate(({ clipboard }) => clipboard.readText());
  out.formati = await app.evaluate(({ clipboard }) => clipboard.availableFormats());
  out.dopo = await storia();
  await page.keyboard.press('Escape');
  const m2 = await apri(page, '#foto', 'foto-sub');
  await m2.menu.icona('copy').first().click({ button: 'right' });
  await page.waitForTimeout(600);
  out.copiaSub = await m2.menu.locator('.sn-menu-sub .sn-menu-item').allTextContents();
  await m2.menu.principale.screenshot({ path: `${SHOTS}/v3069-e-foto-sub-copy.png` }).catch(() => {});
  await page.keyboard.press('Escape');
  const m3 = await apri(page, '#link', 'link-sub');
  await m3.menu.icona('share').first().click({ button: 'right' });
  await page.waitForTimeout(600);
  out.shareLinkSub = await m3.menu.locator('.sn-menu-sub .sn-menu-item').allTextContents();
  await page.keyboard.press('Escape');
  const m4 = await apri(page, '#film', 'film-sub');
  await m4.menu.icona('share').first().click({ button: 'right' });
  await page.waitForTimeout(600);
  out.shareFilmSub = await m4.menu.locator('.sn-menu-sub .sn-menu-item').allTextContents();
  await page.keyboard.press('Escape');
  salva('immagine', out);
});

test('esplora linguetta al passaggio', async ({ app, openTab, testServer, shell }) => {
  const out = {};
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome: 'passaggio' } }));
  await testServer.openReady(openTab, '<!doctype html><title>Una scheda col suo titolo</title><body><h1>x</h1></body>');
  const id = await shell.evaluate(() => document.querySelector('.tab')?.getAttribute('data-id'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await new Promise((r) => setTimeout(r, 700));
  await fotoDelMenu(app, `${SHOTS}/v3069-e-linguetta-pass.png`);
  out.riposo = await rigaDelNome(app);
  out.misura = await app.evaluate(({ BrowserWindow }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    return m ? m.webContents.executeJavaScript(`(() => { const n = document.querySelector('.nome'); const c = document.querySelector('.cella'); return JSON.stringify({ nomeH: n ? n.getBoundingClientRect().height : null, cella: c.getBoundingClientRect().top }); })()`) : null;
  });
  out.hover = await rigaDelNome(app, 'Duplica');
  await new Promise((r) => setTimeout(r, 300));
  out.misuraHover = await app.evaluate(({ BrowserWindow }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    return m ? m.webContents.executeJavaScript(`(() => { const n = document.querySelector('.nome'); const c = document.querySelector('.cella'); return JSON.stringify({ nomeH: n ? n.getBoundingClientRect().height : null, cella: c.getBoundingClientRect().top }); })()`) : null;
  });
  await fotoDelMenu(app, `${SHOTS}/v3069-e-linguetta-pass-hover.png`);
  salva('linguetta', out);
});

test('esplora finestra', async ({ app, openTab, testServer, shell }) => {
  const out = {};
  await testServer.openReady(openTab, '<!doctype html><title>Una scheda col suo titolo</title><body><h1>x</h1></body>');
  const id = await shell.evaluate(() => document.querySelector('.tab.active, .tab[aria-selected="true"]')?.getAttribute('data-id') || document.querySelector('.tab')?.getAttribute('data-id'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await new Promise((r) => setTimeout(r, 700));
  out.linguettaRiposo = await rigaDelNome(app);
  await fotoDelMenu(app, `${SHOTS}/v3069-e-linguetta.png`);
  out.linguettaCelle = await app.evaluate(({ BrowserWindow }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    return m ? m.webContents.executeJavaScript(`JSON.stringify([...document.querySelectorAll('.griglia .cella')].map((c) => c.getAttribute('aria-label') + '|' + (c.className)))`) : null;
  });
  await shell.keyboard?.press?.('Escape').catch(() => {});
  salva('finestra', out);
  await comandaBarra(app, 'clic');
  const barra = await barraPage(app);
  await barra.waitForTimeout(800);
  out.barra = await barra.evaluate(() => [...document.querySelectorAll('#nav .ico')].map((e) => `${e.getAttribute('data-id')}|${e.getAttribute('data-sugg')}|${e.getAttribute('aria-label')}|${(e.querySelector('svg')?.innerHTML || '').slice(0, 60)}`));
  await barra.screenshot({ path: `${SHOTS}/v3069-e-barra.png` }).catch(() => {});
  salva('finestra', out);
});
