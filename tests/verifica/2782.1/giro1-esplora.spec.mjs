// Verifica #2782.1, giro 1: la riga del nome nel menu della linguetta (a riposo dice di cosa parla, nessuna icona si
// sposta quando il nome compare o sparisce) e la nota-frase del menu di Gestione, intera e a capo, dentro lo schermo.
import { test, expect } from '../../fixtures/electron.mjs';
import { tastoDestro, aspettaMenu, apriEAspetta, fotoDelMenu } from '../../helpers/menuLinguetta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

function nelMenu(app, fn, arg) {
  return app.evaluate(({ BrowserWindow }, { codice, arg }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    return m ? m.webContents.executeJavaScript(`(${codice})(${JSON.stringify(arg)})`) : null;
  }, { codice: fn.toString(), arg });
}
function tasto(app, keyCode) {
  return app.evaluate(({ BrowserWindow }, k) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    m.webContents.sendInputEvent({ type: 'keyDown', keyCode: k });
    m.webContents.sendInputEvent({ type: 'keyUp', keyCode: k });
  }, keyCode);
}
function muovi(app, x, y) {
  return app.evaluate(({ BrowserWindow }, { x, y }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    m.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) });
  }, { x, y });
}
const misura = (app) => nelMenu(app, () => {
  const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
  const n = document.querySelector('.nome');
  return {
    nome: n ? { testo: n.textContent, r: r(n), riposo: n.classList.contains('riposo'), title: n.getAttribute('title') || '',
      tagliato: n.scrollWidth > n.clientWidth + 1, figli: n.children.length } : null,
    celle: [...document.querySelectorAll('.griglia .cella')].map(r),
    centri: [...document.querySelectorAll('.griglia .cella')].map((c) => { const b = c.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }),
    altro: [...document.querySelectorAll('.menu > :not(.griglia):not(.nome)')].map(r),
    trabocca: document.documentElement.scrollHeight > window.innerHeight + 1 || document.documentElement.scrollWidth > window.innerWidth + 1,
    larghezza: window.innerWidth,
  };
});

async function controllaFermo(app, titolo) {
  await new Promise((r) => setTimeout(r, 500));
  const riposo = await misura(app);
  expect(riposo.nome, 'riga del nome').not.toBeNull();
  expect(riposo.nome.riposo).toBe(true);
  expect(riposo.nome.testo.trim().length, 'a riposo la riga dice di cosa parla').toBeGreaterThan(0);
  if (titolo) expect(riposo.nome.testo + riposo.nome.title).toContain(titolo.slice(0, 20));
  expect(riposo.trabocca, 'il menu sta nella sua finestra').toBe(false);
  // Frecce: il nome compare, niente si sposta.
  await tasto(app, 'Right');
  await expect.poll(() => misura(app).then((m) => m.nome.riposo)).toBe(false);
  let m = await misura(app);
  expect(m.nome.testo).toMatch(/^Blocca/);
  expect(m.celle).toEqual(riposo.celle);
  expect(m.nome.r).toEqual(riposo.nome.r);
  expect(m.altro).toEqual(riposo.altro);
  // Il puntatore su ogni icona: uguale.
  for (const [x, y] of riposo.centri) {
    await muovi(app, x, y);
    await new Promise((r) => setTimeout(r, 60));
    m = await misura(app);
    expect(m.nome.riposo).toBe(false);
    expect(m.celle).toEqual(riposo.celle);
    expect(m.nome.r).toEqual(riposo.nome.r);
    expect(m.trabocca).toBe(false);
  }
  return riposo;
}

for (const tema of ['light', 'dark']) {
  test(`linguetta: a riposo la riga dice la scheda, e il nome non sposta le icone (${tema})`, async ({ app, shell, testServer }) => {
    await app.evaluate((_e, tema) => globalThis.__filoHandlers.applySettingsUpdate({ theme: tema }), tema);
    const id = await apriEAspetta(app, testServer.html('<title>Ricette della nonna</title><p>uno'));
    await tastoDestro(shell, `.tab[data-id="${id}"]`);
    await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
    await controllaFermo(app, 'Ricette della nonna');
    await fotoDelMenu(app, `tests/.shots/2782.1-linguetta-${tema}.png`);
  });
}

test('linguetta col titolo lunghissimo, con markup ed emoji: riga tagliata a vista, intera all\'hover, niente markup', async ({ app, shell, testServer }) => {
  const titolo = '<b>Grassetto</b> 🍝🍝 ' + 'parola '.repeat(60);
  const id = await apriEAspetta(app, testServer.html(`<title>${titolo.replace(/</g, '&lt;')}</title><p>uno`));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  const r = await controllaFermo(app);
  expect(r.nome.figli, 'nessun markup del titolo nel menu').toBe(0);
  expect(r.nome.testo).toContain('<b>Grassetto</b>');
  expect(r.larghezza).toBeLessThan(700);
  if (r.nome.tagliato) expect(r.nome.title.length).toBeGreaterThan(200);
  await fotoDelMenu(app, 'tests/.shots/2782.1-linguetta-lunga.png');
});

test('menu del tasto «nuova scheda»: a riposo la riga non è vuota e il nome non sposta niente', async ({ app, shell }) => {
  await shell.evaluate(() => {
    const el = document.getElementById('tab-new');
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: Math.round(r.left + 5), clientY: Math.round(r.top + 5) }));
  });
  await expect.poll(() => misura(app).then((m) => m && m.celle.length), { timeout: 8000 }).toBeGreaterThan(0);
  await new Promise((r) => setTimeout(r, 500));
  const riposo = await misura(app);
  expect(riposo.nome.testo.trim()).not.toBe('');
  for (const [x, y] of riposo.centri) {
    await muovi(app, x, y);
    await new Promise((r) => setTimeout(r, 60));
    const m = await misura(app);
    expect(m.celle).toEqual(riposo.celle);
    expect(m.nome.r).toEqual(riposo.nome.r);
  }
});

test('barra laterale, tasto destro sull\'ora e sulla striscia: a riposo la riga del nome non è una fascia vuota', async ({ app, openTab, testServer }) => {
  const { barraPage, comandaBarra, pannelloFermo } = await import('../../helpers/barra.mjs');
  await testServer.openReady(openTab, '<!doctype html><p>uno');
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  await barra.locator('#ora').click({ button: 'right' });
  await expect.poll(() => misura(app).then((m) => m && m.celle.length), { timeout: 8000 }).toBeGreaterThan(0);
  await new Promise((r) => setTimeout(r, 500));
  const ora = await misura(app);
  await fotoDelMenu(app, 'tests/.shots/2782.1-barra-ora.png');
  const esiti = { ora: ora.nome && ora.nome.testo };
  await tasto(app, 'Escape');
  await barra.locator('#striscia').click({ button: 'right', position: { x: 1, y: 200 } }).catch(() => {});
  await new Promise((r) => setTimeout(r, 800));
  const s = await misura(app);
  if (s && s.nome) { esiti.striscia = s.nome.testo; await fotoDelMenu(app, 'tests/.shots/2782.1-barra-striscia.png'); }
  expect(esiti.ora && esiti.ora.trim(), JSON.stringify(esiti)).toBeTruthy();
  if ('striscia' in esiti) expect(esiti.striscia.trim(), JSON.stringify(esiti)).toBeTruthy();
});

// ── Gestione: la nota che è una frase ──────────────────────────────────────────────────────────────────────────────
const SPAM = { _id: 'riga-spam', text: 'Testo.', name: 'Prova', seq: 12, subSeq: 0, createdAt: '2026-06-22T10:00:00Z', images: [],
  status: 'spam', clientId: 'tester@example.com' };

async function apriGestione(openTab, { w, h } = {}) {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.SN_FEEDBACK && window.filo);
  if (w) await page.setViewportSize({ width: w, height: h }).catch(() => {});
  await page.evaluate((f) => {
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData([f]);
    window.__mgTest.setTab('inbox');
  }, SPAM);
  await expect(page.locator('.mg-item[data-id="riga-spam"]')).toBeVisible();
  return page;
}

async function fraseDiFidato(page, { x, y, tastiera = false }) {
  await page.mouse.click(x, y, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.pannelli.first()).toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `tests/.shots/2782.1-gestione-aperto-${x}-${y}.png` }).catch(() => {});
  const fid = menu.locator('.sn-menu-griglia .sn-menu-row-btn[aria-label*="Segna fidato"]');
  await expect(fid).toHaveCount(1);
  const prima = await menu.principale.evaluate((m) => [...m.querySelectorAll('.sn-menu-griglia .sn-menu-row-btn')].map((b) => {
    const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)];
  }));
  console.log('RIPOSO-GESTIONE', JSON.stringify(await menu.nome.first().textContent()));
  if (tastiera) {
    const n = await menu.locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn').evaluateAll((els) => els.findIndex((e) => /Segna fidato/.test(e.getAttribute('aria-label'))));
    for (let i = 0; i <= n; i++) await page.keyboard.press('ArrowRight');
  } else {
    await fid.hover();
  }
  await expect(menu.nome.first()).toContainText('Segna fidato');
  const esito = await page.evaluate(() => {
    const r = (e) => e.getBoundingClientRect();
    const nome = document.querySelector('.sn-menu-nome');
    const frasi = [...document.querySelectorAll('.sn-menu-frase')].filter((f) => !f.hidden && f.offsetParent);
    const f = frasi[0];
    const menu = document.querySelector('.sn-menu:not(.sn-menu-sub)');
    const rf = f ? r(f) : null;
    const rm = r(menu);
    const cs = f ? getComputedStyle(f) : null;
    return {
      nomeTesto: nome.textContent,
      nomeAvvertimento: /Attenzione/.test(nome.textContent),
      larghezzaMenu: Math.round(rm.width),
      frase: f ? f.textContent : '',
      dentro: rf ? rf.left >= 0 && rf.top >= 0 && rf.right <= innerWidth && rf.bottom <= innerHeight : null,
      aCapo: rf ? rf.height > 24 : null,
      tagliata: f ? f.scrollHeight > f.clientHeight + 1 || f.scrollWidth > f.clientWidth + 1 : null,
      sopraMenu: rf ? !(rf.bottom <= rm.top + 1 || rf.top >= rm.bottom - 1 || rf.right <= rm.left + 1 || rf.left >= rm.right - 1) : null,
      sfondo: cs ? cs.backgroundColor : '',
      vw: innerWidth, vh: innerHeight,
    };
  });
  const dopo = await menu.principale.evaluate((m) => [...m.querySelectorAll('.sn-menu-griglia .sn-menu-row-btn')].map((b) => {
    const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)];
  }));
  return { ...esito, fermo: JSON.stringify(prima) === JSON.stringify(dopo), menu };
}

// Il punto deve stare sulla riga per aprire il suo menu: si porta la riga sotto il punto, non il clic fuori.
function sottoIlPunto(page, x, y) {
  return page.evaluate(({ x, y }) => {
    const el = document.querySelector('.mg-item[data-id="riga-spam"]');
    Object.assign(el.style, { position: 'fixed', left: `${x - 150}px`, top: `${y - 20}px`, width: '155px', height: '25px', zIndex: 50 });
  }, { x, y });
}

function controllaFrase(e) {
  expect(e.nomeAvvertimento, `accanto al nome niente avvertimento: ${e.nomeTesto}`).toBe(false);
  expect(e.larghezzaMenu).toBeLessThan(500);
  expect(e.frase).toMatch(/Attenzione: .*guardalo prima\./);
  expect(e.dentro, JSON.stringify(e)).toBe(true);
  expect(e.aCapo).toBe(true);
  expect(e.tagliata).toBe(false);
  expect(e.sopraMenu, 'la frase non copre le icone').toBe(false);
  expect(e.fermo, 'le icone non si spostano').toBe(true);
}

test('Gestione: «Segna fidato» su uno spam, la frase intera, a capo, dentro lo schermo (in mezzo, a destra, in basso)', async ({ openTab }) => {
  test.setTimeout(90_000);
  const page = await apriGestione(openTab);
  const b = await page.locator('.mg-item[data-id="riga-spam"]').boundingBox();
  const vp = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  const punti = { mezzo: [b.x + 20, b.y + b.height / 2], destra: [vp.w - 6, b.y + b.height / 2], basso: [b.x + 20, vp.h - 6], angolo: [vp.w - 6, vp.h - 6] };
  for (const [nome, [x, y]] of Object.entries(punti)) {
    if (nome !== 'mezzo') await sottoIlPunto(page, x, y);
    const e = await fraseDiFidato(page, { x, y });
    await page.screenshot({ path: `tests/.shots/2782.1-gestione-${nome}.png` }).catch(() => {});
    controllaFrase(e, nome);
    await page.keyboard.press('Escape');
    await expect(e.menu.pannelli).toHaveCount(0);
  }
});

test('Gestione: con la tastiera la frase compare come col puntatore', async ({ openTab }) => {
  const page = await apriGestione(openTab);
  const b = await page.locator('.mg-item[data-id="riga-spam"]').boundingBox();
  const e = await fraseDiFidato(page, { x: b.x + 20, y: b.y + b.height / 2, tastiera: true });
  controllaFrase(e);
});

test('Gestione in una finestra stretta: la frase resta intera e dentro', async ({ openTab }) => {
  const page = await apriGestione(openTab, { w: 640, h: 560 });
  const riga = page.locator('.mg-item[data-id="riga-spam"]');
  await riga.scrollIntoViewIfNeeded();
  const b = await riga.boundingBox();
  const e = await fraseDiFidato(page, { x: b.x + b.width - 8, y: b.y + b.height / 2 });
  await page.screenshot({ path: 'tests/.shots/2782.1-gestione-stretta.png' }).catch(() => {});
  controllaFrase(e);
});
