// Verifica #2782, giro 1: la proposta del correttore e il suo perché sono una voce sola, il perché sotto e grigio; il nome
// dell'icona sotto il puntatore compare sopra le icone senza spostare niente, con la combinazione di tasti accanto.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi, nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const PAGINA = (stile = '') => `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
<main><textarea id="ta" lang="it" style="display:block;width:760px;height:120px;font:22px monospace;${stile}"></textarea></main>
</body>`;

async function apri(app, openTab, testServer, { errori, tema = 'light', html = PAGINA() }) {
  await app.evaluate(async (_e, { errori, tema }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      theme: tema,
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: true, ripetizioni: true, automatica: false },
    });
    globalThis.__errori = errori;
    const finto = async ({ messages }) => {
      const sistema = String(messages[0].content);
      const t = String(messages[messages.length - 1].content);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (sistema.includes('Sei il controllo rapido')) {
        const righe = Object.entries(globalThis.__errori).filter(([p]) => t.includes(p))
          .map(([p, [c, m]]) => `[${p}][${c}][${m}][errore]`);
        return fine(righe.join('\n') || 'NIENTE');
      }
      return fine('');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { errori, tema });
  const page = await testServer.openReady(openTab, html, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  return page;
}

async function tastoDestroSu(page, loc) {
  const b = await riquadroDelSegno(loc);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  await expect(menuDi(page).pannelli.first()).toBeVisible({ timeout: 5000 });
  return menuDi(page);
}

const ERRORI = { 'barra parti': ['barra parte', 'accordo tra soggetto e verbo'] };
const TESTO = 'la barra parti dall alto ';

for (const tema of ['light', 'dark']) {
  test(`proposta e perché in una voce sola, il perché sotto e più tenue (${tema})`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const page = await apri(app, openTab, testServer, { errori: ERRORI, tema });
    await page.locator('#ta').click();
    await batti(page, TESTO);
    const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'parti' });
    await expect(segno).toHaveCount(1, { timeout: 8000 });
    await expect(segno).not.toHaveClass(/sn-dubbio/, { timeout: 8000 });
    const menu = await tastoDestroSu(page, segno);
    const prima = menu.primaCorrezione;
    await expect(prima).toContainText('parte');
    await expect(prima).toContainText('accordo tra soggetto e verbo');
    await page.waitForTimeout(400);
    await menu.superficie.screenshot({ path: `tests/.shots/2782-g1-proposta-${tema}.png` }).catch(() => {});

    const misure = await prima.evaluate((el) => {
      const main = el.querySelector('.sn-menu-correction-main');
      const label = main && main.querySelector('.sn-menu-label');
      const perche = el.querySelector('.sn-menu-segno');
      if (!main || !label || !perche) return { manca: { main: !!main, label: !!label, perche: !!perche } };
      const rl = label.getBoundingClientRect();
      const rp = perche.getBoundingClientRect();
      const cl = getComputedStyle(label);
      const cp = getComputedStyle(perche);
      const luce = (c) => { const m = c.match(/[\d.]+/g).map(Number); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
      return {
        stessaVoce: main.contains(perche),
        sotto: rp.top >= rl.bottom - 1,
        allineati: Math.abs(rp.left - rl.left) <= 2,
        coloreLabel: cl.color,
        colorePerche: cp.color,
        // «più tenue»: col tema chiaro il perché è più chiaro della proposta, col tema scuro più scuro.
        luceLabel: luce(cl.color),
        lucePerche: luce(cp.color),
        separatoriFra: [...el.querySelectorAll('.sn-menu-sep, hr')].length,
      };
    });
    expect(misure.manca).toBeUndefined();
    expect(misure.stessaVoce).toBe(true);
    expect(misure.sotto).toBe(true);
    expect(misure.allineati).toBe(true);
    expect(misure.colorePerche).not.toBe(misure.coloreLabel);
    if (tema === 'light') expect(misure.lucePerche).toBeGreaterThan(misure.luceLabel);
    else expect(misure.lucePerche).toBeLessThan(misure.luceLabel);

    // Un clic sul perché è un clic sulla voce: corregge.
    await prima.locator('.sn-menu-segno').click();
    await expect(page.locator('#ta')).toHaveValue('la barra parte dall alto ');
  });
}

test('con più errori le icone stanno in righe piene e ognuna ha un disegno suo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apri(app, openTab, testServer, {
    errori: { ...ERRORI, 'quseta': ['questa', 'refuso'] },
  });
  await page.locator('#ta').click();
  await batti(page, `${TESTO}e quseta `);
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'parti' });
  await expect(segniDi(page, '.sn-spell-overlay .sn-errore')).toHaveCount(2, { timeout: 8000 });
  await expect(segno).not.toHaveClass(/sn-dubbio/, { timeout: 8000 });
  const menu = await tastoDestroSu(page, segno);
  await expect(menu.primaCorrezione).toContainText('parte');
  await page.waitForTimeout(600);
  await menu.superficie.screenshot({ path: 'tests/.shots/2782-g1-piu-errori.png' }).catch(() => {});
  const griglia = await menu.principale.evaluate((m) => {
    const icone = [...m.querySelectorAll('.sn-menu-griglia .sn-menu-row-btn')].filter((b) => b.offsetParent);
    const righe = {};
    for (const b of icone) { const t = Math.round(b.getBoundingClientRect().top); righe[t] = (righe[t] || 0) + 1; }
    const disegni = icone.map((b) => (b.querySelector('svg') || {}).innerHTML || '');
    return { righe: Object.values(righe), nomi: icone.map((b) => b.getAttribute('aria-label')), doppi: disegni.length - new Set(disegni).size };
  });
  // Solo l'ultima riga può essere più corta della prima.
  const [primaRiga, ...resto] = griglia.righe;
  for (const n of resto.slice(0, -1)) expect(n, JSON.stringify(griglia)).toBe(primaRiga);
  if (resto.length) expect(resto.at(-1), JSON.stringify(griglia)).toBeLessThanOrEqual(primaRiga);
  expect(griglia.doppi, JSON.stringify(griglia.nomi)).toBe(0);
});

async function posizioni(menu) {
  return menu.principale.evaluate((m) => {
    const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
    return {
      icone: [...m.querySelectorAll('.sn-menu-griglia .sn-menu-row-btn')].filter((b) => b.offsetParent).map(r),
      seguito: [...m.children].filter((c) => !c.classList.contains('sn-menu-griglia')).map(r),
      menu: r(m),
    };
  });
}

async function controllaNomi(page, menu, { schermo }) {
  // Il menu entra con un passaggio breve: si misura a passaggio finito.
  await page.waitForTimeout(600);
  const prima = await posizioni(menu);
  const icone = menu.locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn:visible');
  const n = await icone.count();
  expect(n).toBeGreaterThan(2);
  const esiti = [];
  for (let i = 0; i < n; i++) {
    const ic = icone.nth(i);
    await ic.hover();
    const nome = menu.nome.first();
    await expect(nome).toBeVisible();
    const etichetta = (await ic.getAttribute('aria-label')) || '';
    await expect(nome).toContainText(etichetta.split(/\s/)[0]);
    const dopo = await posizioni(menu);
    const fatti = await nome.evaluate((el, ic) => {
      const rn = el.getBoundingClientRect();
      const nota = el.querySelector('.sn-menu-nome-nota');
      const ri = document.querySelector('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn').getBoundingClientRect();
      const rnota = nota && nota.textContent.trim() ? nota.getBoundingClientRect() : null;
      return {
        sopra: rn.bottom <= ri.top + 1,
        testo: el.textContent,
        tagliato: el.scrollWidth > el.clientWidth + 1,
        notaStessaRiga: rnota ? Math.abs((rnota.top + rnota.bottom) / 2 - (rn.top + rn.bottom) / 2) <= 6 && rnota.height < 24 : null,
        nota: rnota ? nota.textContent : '',
      };
    });
    esiti.push({ etichetta, ...fatti });
    expect(fatti.sopra, `nome sopra le icone per «${etichetta}»`).toBe(true);
    expect(dopo.icone, `le icone non si spostano per «${etichetta}»`).toEqual(prima.icone);
    expect(dopo.seguito.map((r) => r[1]), `quello sotto non si sposta per «${etichetta}»`).toEqual(prima.seguito.map((r) => r[1]));
    expect(fatti.tagliato, `nome intero per «${etichetta}»: ${fatti.testo}`).toBe(false);
    if (fatti.notaStessaRiga !== null) expect(fatti.notaStessaRiga, `tasti accanto al nome per «${etichetta}»`).toBe(true);
    if (i === 1) await menu.superficie.screenshot({ path: `tests/.shots/2782-g1-nome-${schermo}.png` }).catch(() => {});
  }
  return esiti;
}

test('passando sulle icone il nome compare sopra, le icone e la voce sotto restano ferme, i tasti accanto', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await apri(app, openTab, testServer, { errori: ERRORI });
  await page.locator('#ta').click();
  await batti(page, TESTO);
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'parti' });
  await expect(segno).not.toHaveClass(/sn-dubbio/, { timeout: 8000 });
  const menu = await tastoDestroSu(page, segno);
  await expect(menu.primaCorrezione).toContainText('parte');
  const esiti = await controllaNomi(page, menu, { schermo: 'campo' });
  // Almeno un'icona del campo ha la sua combinazione di tasti (Incolla, Copia…): deve esserci da vedere.
  expect(esiti.some((e) => e.nota), JSON.stringify(esiti)).toBe(true);
});

test('vicino al bordo destro il nome lungo non sposta le icone', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:0;font:16px sans-serif">
<textarea id="ta" lang="it" style="position:fixed;right:0;top:40px;width:260px;height:120px;font:22px monospace;text-align:right"></textarea></body>`;
  const page = await apri(app, openTab, testServer, { errori: ERRORI, html });
  await page.locator('#ta').click();
  await batti(page, TESTO);
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'parti' });
  await expect(segno).not.toHaveClass(/sn-dubbio/, { timeout: 8000 });
  const menu = await tastoDestroSu(page, segno);
  await expect(menu.primaCorrezione).toContainText('parte');
  await controllaNomi(page, menu, { schermo: 'bordo' });
});

function nelMenuDellaShell(app, fn) {
  return app.evaluate(({ BrowserWindow }, codice) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    if (!m) return null;
    const b = m.getBounds();
    return m.webContents.executeJavaScript(`(${codice})()`).then((r) => ({ ...r, finestra: [b.x, b.y, b.width, b.height] }));
  }, fn.toString());
}
function freccia(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    for (const type of ['keyDown', 'keyUp']) m.webContents.sendInputEvent({ type, keyCode: 'Right' });
  });
}

test('menu della linguetta: il nome sopra le icone, le icone ferme sullo schermo, il tasto accanto', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  const { tastoDestro, aspettaMenu, apriEAspetta, fotoDelMenu } = await import('../../helpers/menuLinguetta.mjs');
  const id = await apriEAspetta(app, testServer.html('<title>Uno</title><p>uno'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  const misura = () => nelMenuDellaShell(app, () => {
    const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
    const nome = document.querySelector('.nome');
    const celle = [...document.querySelectorAll('.griglia .cella')];
    return {
      celle: celle.map(r),
      nome: nome ? r(nome) : null,
      testo: nome ? nome.textContent : '',
      tagliato: nome ? nome.scrollWidth > nome.clientWidth + 1 : null,
      altezzaPagina: document.documentElement.scrollHeight,
    };
  });
  await new Promise((ok) => setTimeout(ok, 600));
  const prima = await misura();
  const n = prima.celle.length;
  for (let i = 0; i < n; i++) {
    await freccia(app);
    await expect.poll(async () => (await misura()).testo).not.toBe('');
    const ora = await misura();
    expect(ora.nome[1] + ora.nome[3], `nome sopra le icone: ${ora.testo}`).toBeLessThanOrEqual(ora.celle[0][1] + 1);
    const schermo = (m) => m.celle.map((c) => [c[0] + m.finestra[0], c[1] + m.finestra[1]]);
    expect(schermo(ora), `icone ferme: ${ora.testo}`).toEqual(schermo(prima));
    expect(ora.tagliato, `nome intero: ${ora.testo}`).toBe(false);
    if (i === 1) await fotoDelMenu(app, 'tests/.shots/2782-g1-linguetta.png');
  }
});

test('nella home il nome sopra le icone non sposta niente', async ({ openTab }) => {
  test.setTimeout(90_000);
  const home = await openTab('filo://newtab/');
  await home.waitForLoadState('domcontentloaded');
  const campo = home.locator('textarea:visible, [contenteditable="true"]:visible').first();
  await expect(campo).toBeVisible({ timeout: 15_000 });
  await campo.click();
  await batti(home, 'ciao a tutti ');
  const b = await campo.boundingBox();
  await home.mouse.click(b.x + 30, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(home);
  await expect(menu.pannelli.first()).toBeVisible({ timeout: 5000 });
  await controllaNomi(home, menu, { schermo: 'home' });
});
