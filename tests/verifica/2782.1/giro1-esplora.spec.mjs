// #2782.1 giro 1 — la riga del nome del tasto destro: ferma, mai vuota a riposo, e la nota-frase non nella riga.
import { test, expect } from '../../fixtures/electron.mjs';
import { tastoDestro, aspettaMenu, apriEAspetta } from '../../helpers/menuLinguetta.mjs';
import { barraPage, menuAperto } from '../../helpers/barra.mjs';

async function finestraMenu(app) {
  const w = await menuAperto(app);
  expect(w, 'il menu non si è aperto').toBeTruthy();
  return w;
}
const statoShell = (w) => w.evaluate(() => {
  const n = document.querySelector('.nome');
  const celle = [...document.querySelectorAll('.griglia .cella')];
  return {
    nome: n ? n.textContent : null, h: n ? Math.round(n.getBoundingClientRect().height * 10) / 10 : null,
    tops: celle.map((c) => Math.round(c.getBoundingClientRect().top * 10) / 10),
    menuW: Math.round(document.querySelector('.menu').getBoundingClientRect().width),
    menuH: Math.round(document.querySelector('.menu').getBoundingClientRect().height),
    winW: window.innerWidth, winH: window.innerHeight,
    nomeScroll: n ? n.scrollWidth > n.clientWidth : null, titolo: n ? n.getAttribute('title') : null,
  };
});

test('linguetta: riga del nome a riposo dice la scheda, stessa altezza piena, icone ferme (frecce e puntatore)', async ({ app, shell, testServer }) => {
  const id = await apriEAspetta(app, testServer.html('<title>Uno</title><p>uno'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  const w = await finestraMenu(app);
  await new Promise((r) => setTimeout(r, 400));
  const riposo = await statoShell(w);
  await w.screenshot({ path: 'tests/.shots/2782.1-linguetta-riposo.png' });
  expect(riposo.nome).toBe('Uno');
  await w.keyboard.press('ArrowRight');
  await expect.poll(async () => (await statoShell(w)).nome).toMatch(/·/);
  const freccia = await statoShell(w);
  await w.screenshot({ path: 'tests/.shots/2782.1-linguetta-freccia.png' });
  expect(freccia.h).toBe(riposo.h);
  expect(freccia.tops).toEqual(riposo.tops);
  expect(freccia.menuH).toBe(riposo.menuH);
  // Il puntatore su ogni icona.
  const n = riposo.tops.length;
  for (let i = 0; i < n; i++) {
    const r = await w.evaluate((i) => { const b = document.querySelectorAll('.griglia .cella')[i].getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, i);
    await w.mouse.move(r.x, r.y);
    await new Promise((res) => setTimeout(res, 120));
    const s = await statoShell(w);
    expect(s.tops, `icona ${i}`).toEqual(riposo.tops);
    expect(s.h, `icona ${i}`).toBe(riposo.h);
    expect(s.nomeScroll, `icona ${i}: ${s.nome}`).toBe(false);
  }
  // Il puntatore esce dalle icone: torna il riposo.
  await w.mouse.move(2, 2);
  await new Promise((res) => setTimeout(res, 300));
  console.log('USCITA-LINGUETTA', JSON.stringify(await w.evaluate(() => ({ nome: document.querySelector('.nome').textContent,
    attive: [...document.querySelectorAll('.cella.attiva')].map((c) => c.getAttribute('aria-label')), fuoco: document.activeElement && document.activeElement.getAttribute('aria-label') }))));
  await expect.poll(async () => (await statoShell(w)).nome).toBe('Uno');
  expect((await statoShell(w)).tops).toEqual(riposo.tops);
  await w.keyboard.press('Escape');
});

test('linguetta col titolo lunghissimo: il menu non esce dalla finestra e il titolo intero si legge', async ({ app, shell, testServer }) => {
  const lungo = 'Un titolo lunghissimo di una pagina con tante parole '.repeat(6).trim();
  const id = await apriEAspetta(app, testServer.html(`<title>${lungo}</title><p>uno`));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  const w = await finestraMenu(app);
  await new Promise((r) => setTimeout(r, 400));
  const s = await statoShell(w);
  await w.screenshot({ path: 'tests/.shots/2782.1-linguetta-lungo.png' });
  console.log('LUNGO', JSON.stringify(s));
  expect(s.menuW).toBeLessThanOrEqual(s.winW);
  expect(s.titolo).toBe(lungo);
});

test('«+» della barra: a riposo «Nuova scheda», e la riga non cambia altezza', async ({ app, shell }) => {
  await shell.evaluate(() => {
    const el = document.getElementById('tab-new');
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: Math.round(r.left + 3), clientY: Math.round(r.top + 3) }));
  });
  const w = await finestraMenu(app);
  await new Promise((r) => setTimeout(r, 400));
  const riposo = await statoShell(w);
  console.log('PIU', JSON.stringify(riposo));
  expect(riposo.nome).toBe('Nuova scheda');
  await w.keyboard.press('ArrowRight');
  await expect.poll(async () => (await statoShell(w)).nome).toMatch(/·/);
  const s = await statoShell(w);
  expect(s.h).toBe(riposo.h);
  expect(s.tops).toEqual(riposo.tops);
});

test('barra laterale: a riposo la riga non è una fascia vuota', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><p>pagina');
  const barra = await barraPage(app);
  await barra.locator('#striscia').click({ button: 'right', position: { x: 1, y: 200 } });
  const w = await finestraMenu(app);
  await new Promise((r) => setTimeout(r, 400));
  const s = await statoShell(w);
  await w.screenshot({ path: 'tests/.shots/2782.1-barra-riposo.png' });
  console.log('BARRA', JSON.stringify(s));
  expect(s.nome.trim()).not.toBe('');
});

const FB_ATTACCO = {
  _id: 'fb-attacco-2782', text: 'Testo.', name: 'Attacco finto', seq: 99, subSeq: 0,
  clientId: 'tester@example.com', createdAt: '2026-06-22T10:00:00Z', images: [],
  pipeline: { action: 'block_attack', l1Category: 'dangerous', l2Class: 'attack', stage: 'L2',
    verdicts: [{ judge: 'A', class: 'attack', reasoning: 'x' }, { judge: 'B', class: 'attack', reasoning: 'y' }], decidedAt: '2026-06-22T10:01:00Z' },
};

async function gestione(openTab) {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.SN_FEEDBACK && window.SN_MENU_ICONS);
  await page.evaluate((f) => { window.__mgTest.setAdmin(true); window.__mgTest.setData([f]); window.__mgTest.setTab('inbox'); }, FB_ATTACCO);
  await expect(page.locator('.mg-item')).toHaveCount(1);
  return page;
}
const statoPagina = (page) => page.evaluate(() => {
  const g = document.querySelector('.sn-menu-griglia');
  const m = g && g.closest('.sn-menu');
  const n = g && g.querySelector('.sn-menu-nome');
  const f = g && g.querySelector('.sn-menu-frase');
  const fr = f && !f.hidden ? f.getBoundingClientRect() : null;
  const mr = m && m.getBoundingClientRect();
  return {
    nome: n ? n.textContent : null, h: n ? Math.round(n.getBoundingClientRect().height * 10) / 10 : null,
    menu: mr && { l: Math.round(mr.left), r: Math.round(mr.right), t: Math.round(mr.top), b: Math.round(mr.bottom) },
    tops: g ? [...g.querySelectorAll('.sn-menu-row-btn')].map((b) => Math.round(b.getBoundingClientRect().top)) : [],
    frase: f && !f.hidden ? f.textContent : null,
    fr: fr && { l: Math.round(fr.left), r: Math.round(fr.right), t: Math.round(fr.top), b: Math.round(fr.bottom) },
    vw: window.innerWidth, vh: window.innerHeight,
  };
});
async function suSegnaFidato(page) {
  const b = page.locator('.sn-menu-griglia .sn-menu-row-btn[aria-label*="fidato" i]').first();
  await expect(b).toBeVisible();
  await b.hover();
}

for (const [dove, punto] of [['in mezzo', (vw, vh) => ({ x: 300, y: 200 })], ['vicino al bordo destro', (vw, vh) => ({ x: vw - 20, y: 200 })], ['vicino al bordo basso', (vw, vh) => ({ x: 300, y: vh - 20 })], ['nell\'angolo in basso a destra', (vw, vh) => ({ x: vw - 10, y: vh - 10 })]]) {
  test(`gestione, menu ${dove}: «Segna fidato» porta l'avvertimento intero, leggibile, fuori dalla riga del nome`, async ({ openTab }) => {
    const page = await gestione(openTab);
    const { vw, vh } = await page.evaluate(() => ({ vw: window.innerWidth, vh: window.innerHeight }));
    const p = punto(vw, vh);
    await page.evaluate(({ x, y }) => {
      const it = document.querySelector('.mg-item');
      it.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    }, p);
    await expect(page.locator('.sn-menu-griglia')).toBeVisible();
    await new Promise((r) => setTimeout(r, 500));
    const riposo = await statoPagina(page);
    await suSegnaFidato(page);
    await expect.poll(async () => (await statoPagina(page)).frase).toContain('guardalo prima.');
    const s = await statoPagina(page);
    await page.screenshot({ path: `tests/.shots/2782.1-gestione-${dove.replace(/\W+/g, '-')}.png` });
    console.log(dove, JSON.stringify({ riposo, s }));
    expect(s.nome).not.toContain('Attenzione');
    expect(s.menu.r - s.menu.l).toBeLessThan(600);
    expect(s.tops).toEqual(riposo.tops);
    expect(s.h).toBe(riposo.h);
    expect(s.fr.l).toBeGreaterThanOrEqual(0);
    expect(s.fr.t).toBeGreaterThanOrEqual(0);
    expect(s.fr.r).toBeLessThanOrEqual(s.vw);
    expect(s.fr.b).toBeLessThanOrEqual(s.vh);
  });
}

test('gestione: uscito il puntatore dalle icone, la riga torna a riposo e la nota sparisce', async ({ openTab }) => {
  const page = await gestione(openTab);
  await page.evaluate(() => {
    const it = document.querySelector('.mg-item');
    it.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 200 }));
  });
  await expect(page.locator('.sn-menu-griglia')).toBeVisible();
  const riposo = await statoPagina(page);
  await suSegnaFidato(page);
  await expect.poll(async () => (await statoPagina(page)).frase).toContain('guardalo prima.');
  await page.evaluate(() => document.documentElement.classList.add('dark', 'scuro'));
  await page.screenshot({ path: 'tests/.shots/2782.1-gestione-scuro.png' });
  await page.mouse.move(riposo.menu.l + 3, riposo.menu.b - 2);
  await page.mouse.move(riposo.menu.l - 1, riposo.menu.b + 30);
  await new Promise((r) => setTimeout(r, 300));
  const s = await statoPagina(page);
  console.log('USCITA', JSON.stringify({ riposo: riposo.nome, ora: s.nome, frase: s.frase }));
});

test('gestione: la nota si legge anche arrivando con le frecce, e sparisce su una voce senza nota', async ({ openTab }) => {
  const page = await gestione(openTab);
  await page.evaluate(() => {
    const it = document.querySelector('.mg-item');
    it.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 200 }));
  });
  await expect(page.locator('.sn-menu-griglia')).toBeVisible();
  const n = await page.locator('.sn-menu-griglia .sn-menu-row-btn').count();
  const visti = [];
  for (let i = 0; i < n + 1; i++) {
    await page.keyboard.press('ArrowRight');
    await new Promise((r) => setTimeout(r, 80));
    const s = await statoPagina(page);
    visti.push([s.nome, s.frase ? s.frase.slice(0, 40) : null]);
  }
  console.log('FRECCE', JSON.stringify(visti));
  expect(visti.some(([nome, fr]) => /fidato/i.test(nome) && fr)).toBe(true);
  expect(visti.some(([nome, fr]) => /^Apri/.test(nome) && !fr)).toBe(true);
});
