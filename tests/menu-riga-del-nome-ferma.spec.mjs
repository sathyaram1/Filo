// #2782.1 — la riga del nome dei menu a icone resta ferma: nel menu della linguetta a riposo dice la scheda ed è alta
// quanto col nome, così le icone non scendono al primo nome; accanto al nome solo la combinazione di tasti, e una nota
// che è una frase si legge intera, a capo, in un riquadro attaccato al menu, senza allargarlo né spostare le icone.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { tastoDestro, aspettaMenu, apriEAspetta, fotoDelMenu } from './helpers/menuLinguetta.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });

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

test('menu della linguetta: a riposo la riga dice la scheda, e al primo nome le icone non si muovono', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  const id = await apriEAspetta(app, testServer.html('<title>Uno</title><p>uno'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  const misura = () => nelMenuDellaShell(app, () => {
    const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
    const nome = document.querySelector('.nome');
    return {
      celle: [...document.querySelectorAll('.griglia .cella')].map(r),
      nome: nome ? r(nome) : null,
      testo: nome ? nome.textContent : '',
      riposo: nome ? nome.classList.contains('riposo') : null,
      tagliato: nome ? nome.scrollWidth > nome.clientWidth + 1 : null,
    };
  });
  // Il menu entra con un passaggio breve: si misura a passaggio finito.
  await new Promise((ok) => setTimeout(ok, 600));
  const prima = await misura();
  // A riposo dice la scheda cliccata, per titolo (#3069.2).
  expect(prima.testo, 'a riposo dice di quale scheda parla il menu').toBe('Uno');
  expect(prima.riposo).toBe(true);
  await fotoDelMenu(app, resolve(SHOTS, '2782.1-linguetta-riposo.png'));
  const schermo = (m) => m.celle.map((c) => [c[0] + m.finestra[0], c[1] + m.finestra[1]]);
  for (let i = 0; i < prima.celle.length; i++) {
    await freccia(app);
    await expect.poll(async () => (await misura()).riposo).toBe(false);
    const ora = await misura();
    if (i === 0) await fotoDelMenu(app, resolve(SHOTS, '2782.1-linguetta-nome.png'));
    expect(ora.testo, 'il nome dell\'icona col fuoco').not.toBe('la scheda');
    expect(ora.nome[3], `riga alta come a riposo: ${ora.testo}`).toBe(prima.nome[3]);
    expect(ora.nome[1] + ora.nome[3], `nome sopra le icone: ${ora.testo}`).toBeLessThanOrEqual(ora.celle[0][1] + 1);
    expect(schermo(ora), `icone ferme: ${ora.testo}`).toEqual(schermo(prima));
    expect(ora.tagliato, `nome intero: ${ora.testo}`).toBe(false);
  }
});

const AVVERTIMENTO = 'L’hai letto e ti fidi: i giudici non servono più, il lavoro passa davanti a pari priorità, e un lavoro '
  + 'scritto solo da sessioni pulite si fonde senza chiederti il via libera. Attenzione: il ramo è stato scritto da una '
  + 'sessione segnalata, guardalo prima.';

async function apriVoci(pagina, y) {
  await pagina.evaluate(({ y, avvertimento }) => {
    window.SN_MENU_ICONS.apriVoci({ x: 200, y, voci: [
      { label: 'Apri', onClick: () => {}, tasti: 'Ctrl+O' },
      { label: 'Discutiamone', onClick: () => {} },
      { label: 'Riapri', onClick: () => {}, nota: avvertimento },
    ] });
  }, { y, avvertimento: AVVERTIMENTO });
  const menu = menuDi(pagina);
  await expect(menu.locator('.sn-menu-griglia .sn-menu-row-btn[data-sn-verbo="reopen"]')).toBeVisible();
  await pagina.waitForTimeout(300);
  return menu;
}

const pose = (menu) => menu.valuta(() => {
  const r = (e) => { const b = e.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
  const menu = document.querySelector('.sn-menu');
  const frase = menu.querySelector('.sn-menu-frase');
  const nome = menu.querySelector('.sn-menu-nome');
  return {
    menu: r(menu),
    icone: [...menu.querySelectorAll('.sn-menu-row-btn')].filter((b) => b.getClientRects().length).map(r),
    nome: nome.textContent,
    frase: frase && !frase.hidden ? { ...r(frase), testo: frase.textContent, riga: parseFloat(getComputedStyle(frase).lineHeight) } : null,
    vista: { w: innerWidth, h: innerHeight },
  };
});

test('un avvertimento di una voce si legge intero, a capo, fuori dalla riga del nome; le icone restano ferme', async ({ openTab }) => {
  const pagina = await openTab('filo://downloads/downloads.html');
  await pagina.waitForLoadState('domcontentloaded');
  const menu = await apriVoci(pagina, 120);
  const riposo = await pose(menu);
  expect(riposo.frase, 'a riposo nessun riquadro').toBeNull();

  await menu.locator('.sn-menu-griglia .sn-menu-row-btn[data-sn-verbo="reopen"]').hover();
  await expect.poll(async () => (await pose(menu)).frase?.testo).toBe(AVVERTIMENTO);
  const sopra = await pose(menu);
  await pagina.screenshot({ path: resolve(SHOTS, '2782.1-avvertimento-sotto.png') });
  expect(sopra.nome, 'nella riga del nome solo il nome').not.toContain('Attenzione');
  expect(sopra.menu, 'il menu non cresce e non si allarga').toEqual(riposo.menu);
  expect(sopra.icone, 'le icone restano ferme').toEqual(riposo.icone);
  expect(sopra.menu.w, 'il menu resta stretto').toBeLessThan(400);
  const f = sopra.frase;
  expect(f.h, 'va a capo').toBeGreaterThan(f.riga * 2);
  expect(f.y, 'attaccato sotto il menu').toBeGreaterThanOrEqual(sopra.menu.y + sopra.menu.h);
  expect(f.x >= 0 && f.y >= 0 && f.x + f.w <= sopra.vista.w && f.y + f.h <= sopra.vista.h, 'tutto dentro la finestra').toBe(true);

  // La combinazione resta accanto al nome, sulla stessa riga.
  await menu.locator('.sn-menu-griglia .sn-menu-row-btn[data-sn-verbo="openTab"]').hover();
  await expect(menu.locator('.sn-menu-nome .sn-menu-nome-nota')).toHaveText('Ctrl+O');
  const conTasti = await pose(menu);
  expect(conTasti.frase, 'una voce senza avvertimento non ne mostra').toBeNull();
  expect(conTasti.icone).toEqual(riposo.icone);
  await pagina.keyboard.press('Escape');
});

// #3127: la misura dei nomi non ripete i nomi come testo, e il nome più lungo continua a dare la larghezza.
test('ogni nome del menu a icone si trova una volta sola come testo, e il più lungo si legge intero', async ({ openTab }) => {
  const pagina = await openTab('filo://downloads/downloads.html');
  await pagina.waitForLoadState('domcontentloaded');
  const lungo = 'Raccogli tutte le schede simili';
  await pagina.evaluate((lungo) => {
    window.SN_MENU_ICONS.apriVoci({ x: 200, y: 120, voci: [
      { label: 'Apri', onClick: () => {}, tasti: 'Ctrl+O' },
      { label: lungo, onClick: () => {} },
    ] });
  }, lungo);
  const menu = menuDi(pagina);
  await expect(menu.voce(lungo).first()).toBeVisible();
  await pagina.waitForTimeout(300);
  for (const nome of [lungo, 'Apri', 'Ctrl+O']) {
    await expect(menu.locator('.sn-menu').getByText(nome, { exact: true }), `«${nome}» una volta sola`).toHaveCount(nome === 'Ctrl+O' ? 0 : 1);
  }
  await menu.voce(lungo).first().hover();
  await expect(menu.nome).toHaveText(lungo);
  expect(await menu.nome.evaluate((n) => n.scrollWidth <= n.clientWidth + 0.5), 'il nome più lungo non è accorciato').toBe(true);
  await pagina.keyboard.press('Escape');
});

test('vicino al fondo della finestra l\'avvertimento sta sopra il menu, intero', async ({ openTab }) => {
  const pagina = await openTab('filo://downloads/downloads.html');
  await pagina.waitForLoadState('domcontentloaded');
  const alta = await pagina.evaluate(() => innerHeight);
  const menu = await apriVoci(pagina, alta - 20);
  const riposo = await pose(menu);
  await menu.locator('.sn-menu-griglia .sn-menu-row-btn[data-sn-verbo="reopen"]').hover();
  await expect.poll(async () => (await pose(menu)).frase?.testo).toBe(AVVERTIMENTO);
  const sopra = await pose(menu);
  await pagina.screenshot({ path: resolve(SHOTS, '2782.1-avvertimento-sopra.png') });
  expect(sopra.menu).toEqual(riposo.menu);
  expect(sopra.icone).toEqual(riposo.icone);
  const f = sopra.frase;
  expect(f.y + f.h, 'sopra il menu').toBeLessThanOrEqual(sopra.menu.y);
  expect(f.y, 'dentro la finestra').toBeGreaterThanOrEqual(0);
  await pagina.keyboard.press('Escape');
});

// #2782.4 — il caso della segnalazione: tasto destro su una pratica in Gestione vicino al bordo destro, puntatore su
// «Segna fidato». Il riquadro (almeno 300 punti) sporgerebbe: si allinea al bordo destro del menu e resta intero.
test('vicino al bordo destro l\'avvertimento di «Segna fidato» si allinea a destra e si legge fino in fondo', async ({ openTab }) => {
  const pagina = await openTab('filo://manage/manage.html');
  await pagina.waitForLoadState('domcontentloaded');
  await pagina.waitForFunction(() => window.__mgTest && window.SN_FEEDBACK && window.SN_MENU_ICONS);
  const fb = {
    _id: 'fb-bordo-destro', text: 'Feedback in coda.', name: 'In coda', seq: 12, subSeq: 0, status: 'todo',
    reviewDecision: 'accepted', clientId: 'tester@example.com', createdAt: '2026-06-22T10:00:00Z', images: [],
  };
  await pagina.evaluate((f) => {
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData([f]);
    window.__mgTest.setTab('queue');
  }, fb);
  const riga = pagina.locator(`.mg-item[data-id="${fb._id}"]`);
  await expect(riga).toBeVisible();
  // La colonna della lista qui è stretta e a sinistra: il tasto destro arriva sulla riga col punto vicino al bordo,
  // come in una finestra stretta, e il menu lo apre il gestore vero della pagina con le voci vere.
  await riga.evaluate((el) => {
    const b = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: innerWidth - 6, clientY: b.top + b.height / 2 }));
  });

  const menu = menuDi(pagina);
  const fidato = menu.locator('.sn-menu-griglia .sn-menu-row-btn[aria-label="🤝 Segna fidato"], .sn-menu-griglia .sn-menu-row-btn[aria-label="Segna fidato"]').first();
  await expect(fidato).toBeVisible();
  await pagina.waitForTimeout(300);
  const riposo = await pose(menu);
  await fidato.hover();
  await expect.poll(async () => (await pose(menu)).frase?.testo || '').toContain('ti fidi');
  const ora = await pose(menu);
  await pagina.screenshot({ path: resolve(SHOTS, '2782.4-avvertimento-bordo-destro.png') });
  expect(ora.menu, 'il menu non si sposta').toEqual(riposo.menu);
  expect(ora.icone, 'le icone restano ferme').toEqual(riposo.icone);
  const f = ora.frase;
  expect(f.w, 'il riquadro è più largo del menu').toBeGreaterThan(ora.menu.w);
  expect(ora.menu.x + f.w, 'allineato a sinistra sporgerebbe').toBeGreaterThan(ora.vista.w - 4);
  expect(Math.abs((f.x + f.w) - (ora.menu.x + ora.menu.w)), 'allineato al bordo destro del menu').toBeLessThanOrEqual(2);
  expect(f.x >= 0 && f.x + f.w <= ora.vista.w && f.y >= 0 && f.y + f.h <= ora.vista.h, 'tutto dentro la finestra').toBe(true);
  expect(f.testo.trim().endsWith('via libera.'), 'la fine della frase si legge').toBe(true);
  await pagina.keyboard.press('Escape');
});
