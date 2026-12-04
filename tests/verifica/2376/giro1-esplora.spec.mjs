// Verifica #2376 giro 1: Ctrl+Tab per uso recente e riaperture in blocco, dai passi dell'utente.

import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';
import { barraPage, statoBarra, pannelloFermo, premi as premiB } from '../../helpers/barra.mjs';

const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs;
  return { ids: tm.tabs.map((t) => t.id), urls: tm.tabs.map((t) => t.url), attiva: tm.activeId, rinviate: tm.tabs.map((t) => !!t._rinviata) };
});
const attiva = async (app) => (await stato(app)).attiva;

// Un evento di tastiera alla vista che ha il fuoco (come lo riceve l'utente), o a quella chiesta.
function evento(app, type, keyCode, modifiers = [], dove = 'fuoco') {
  return app.evaluate(({ BrowserWindow }, a) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const tm = w._filoTabs;
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    let wc = a.dove === 'shell' ? w.webContents : t.view.webContents;
    if (a.dove === 'fuoco') {
      const cand = [w.webContents, ...tm.tabs.map((x) => x.view && x.view.webContents).filter(Boolean)];
      wc = cand.find((c) => !c.isDestroyed() && c.isFocused()) || t.view.webContents;
    }
    wc.sendInputEvent({ type: a.type, keyCode: a.keyCode, modifiers: a.modifiers });
  }, { type, keyCode, modifiers, dove });
}
const giu = (app, k, m, d) => evento(app, 'keyDown', k, m, d);
const su = (app, k, m, d) => evento(app, 'keyUp', k, m, d);

// Un colpo intero: Ctrl giù, Tab, Tab su, Ctrl su.
async function colpo(app, shift = false) {
  const m = shift ? ['control', 'shift'] : ['control'];
  await giu(app, 'Control', ['control'], 'tab');
  await giu(app, 'Tab', m);
  await su(app, 'Tab', m);
  await su(app, 'Control', []);
}

const elenco = (app) => app.windows().find((w) => { try { return w.url().includes('recenti.html'); } catch (_) { return false; } });
const elencoVisibile = (app) => app.evaluate(({ BrowserWindow }) =>
  BrowserWindow.getAllWindows().some((w) => !w.isDestroyed() && w.webContents.getURL().includes('recenti.html') && w.isVisible()));

const apri = (app, url) => app.evaluate(async ({ BrowserWindow }, url) => {
  const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
  const id = tm.openTab(url);
  const t0 = Date.now();
  while (Date.now() - t0 < 10_000) {
    const tab = tm.tabs.find((t) => t.id === id);
    if (tab && tab.url === url && !tab.loading) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  return id;
}, url);
const davanti = (app, id) => app.evaluate(({ BrowserWindow }, id) =>
  BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activate(id), id);

async function abc(app, testServer) {
  const [a, b, c] = ['A', 'B', 'C'].map((n) => testServer.html(`<!doctype html><title>${n}</title><h1>${n}</h1><input id="q">`));
  const ia = await apri(app, a);
  const ib = await apri(app, b);
  const ic = await apri(app, c);
  await davanti(app, ia);
  await expect.poll(() => attiva(app)).toBe(ia);
  await davanti(app, ic);
  await expect.poll(() => attiva(app)).toBe(ic);
  return { ia, ib, ic };
}

test('Ctrl+Tab alterna fra le ultime due, senza elenco', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const { ia, ic } = await abc(app, testServer);
  await colpo(app);
  await expect.poll(() => attiva(app)).toBe(ia);
  expect(await elencoVisibile(app)).toBe(false);
  await colpo(app);
  await expect.poll(() => attiva(app)).toBe(ic);
  await colpo(app);
  await expect.poll(() => attiva(app)).toBe(ia);
  await new Promise((r) => setTimeout(r, 500));
  expect(await elencoVisibile(app)).toBe(false);
});

test('due Ctrl+Tab di fila non aprono il box delle lettere del doppio Ctrl', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const { ia, ic } = await abc(app, testServer);
  await colpo(app);
  await colpo(app);
  await colpo(app);
  await expect.poll(() => attiva(app)).toBe(ia);
  await new Promise((r) => setTimeout(r, 1200));
  const box = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .filter((w) => !w.isDestroyed() && w.isVisible()).map((w) => w.getTitle()));
  console.log('finestre visibili', box);
  expect(box).not.toContain('Lettere di Filo');
  void ic;
});

test('Ctrl tenuto e due Tab: elenco visibile, al rilascio B', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const { ib } = await abc(app, testServer);
  await giu(app, 'Control', ['control'], 'tab');
  await giu(app, 'Tab', ['control']);
  await su(app, 'Tab', ['control']);
  await giu(app, 'Tab', ['control']);
  await su(app, 'Tab', ['control']);
  await expect.poll(() => elencoVisibile(app)).toBe(true);
  const e = elenco(app);
  await expect(e.locator('.riga')).toHaveCount(4);
  await expect(e.locator('.riga.scelta .titolo')).toHaveText('B');
  await e.screenshot({ path: 'tests/.shots/verifica-2376-elenco-abc.png' }).catch(() => {});
  await su(app, 'Control', []);
  await expect.poll(() => attiva(app)).toBe(ib);
  await expect.poll(() => elencoVisibile(app)).toBe(false);
});

test('elenco aperto: Esc resta dov eri, un clic su una riga porta lì', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const { ib, ic } = await abc(app, testServer);
  await giu(app, 'Control', ['control'], 'tab');
  await giu(app, 'Tab', ['control']);
  await su(app, 'Tab', ['control']);
  await giu(app, 'Tab', ['control']);
  await expect.poll(() => elencoVisibile(app)).toBe(true);
  await giu(app, 'Escape', ['control']);
  await su(app, 'Control', []);
  await expect.poll(() => elencoVisibile(app)).toBe(false);
  expect(await attiva(app)).toBe(ic);
  // Di nuovo, e stavolta un clic sulla riga di B.
  await giu(app, 'Control', ['control'], 'tab');
  await giu(app, 'Tab', ['control']);
  await su(app, 'Tab', ['control']);
  await giu(app, 'Tab', ['control']);
  await expect.poll(() => elencoVisibile(app)).toBe(true);
  const e = elenco(app);
  await e.locator('.riga', { hasText: 'B' }).first().click();
  await expect.poll(() => attiva(app)).toBe(ib);
  await expect.poll(() => elencoVisibile(app)).toBe(false);
  await su(app, 'Control', []);
});

test('Ctrl+Shift+Tab tenuto scorre al contrario', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const { ib } = await abc(app, testServer);
  // Ordine per uso: C, A, B (e la home dell'avvio). All'indietro il primo passo va all'ultima del giro.
  const prima = await stato(app);
  await giu(app, 'Control', ['control'], 'tab');
  await giu(app, 'Tab', ['control', 'shift']);
  await su(app, 'Tab', ['control', 'shift']);
  await expect.poll(() => elencoVisibile(app)).toBe(true);
  const e = elenco(app);
  const titoli = await e.locator('.riga .titolo').allTextContents();
  const scelta = await e.locator('.riga.scelta .titolo').textContent();
  console.log('giro all indietro', titoli, 'scelta', scelta, 'schede', prima.urls);
  expect(scelta).toBe(titoli[titoli.length - 1]);
  await su(app, 'Control', []);
  await expect.poll(() => attiva(app)).not.toBe(prima.attiva);
  void ib;
});

test('Ctrl+PagGiù segue la barra', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const { ia, ib } = await abc(app, testServer);
  await davanti(app, ia);
  await expect.poll(() => attiva(app)).toBe(ia);
  await giu(app, 'PageDown', ['control'], 'tab');
  await su(app, 'PageDown', ['control'], 'tab');
  await expect.poll(() => attiva(app)).toBe(ib);
  await giu(app, 'PageUp', ['control'], 'tab');
  await expect.poll(() => attiva(app)).toBe(ia);
});

test('preferenza «ordine della barra»: Ctrl+Tab segue la barra; «spento»: resta', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const { ia, ib } = await abc(app, testServer);
  const pref = await apri(app, 'filo://preferences/preferences.html');
  const p = await paginaDellaScheda(app, pref);
  await p.evaluate(() => chrome.runtime.sendMessage({ type: 'update_settings', settings: { ctrlTab: { modo: 'barra' } } }));
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs._modoCtrlTab().modo)).toBe('barra');
  await davanti(app, ia);
  await expect.poll(() => attiva(app)).toBe(ia);
  await colpo(app);
  await expect.poll(() => attiva(app)).toBe(ib);
  await p.evaluate(() => chrome.runtime.sendMessage({ type: 'update_settings', settings: { ctrlTab: { modo: 'spento' } } }));
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs._modoCtrlTab().modo)).toBe('spento');
  await colpo(app);
  await new Promise((r) => setTimeout(r, 500));
  expect(await attiva(app)).toBe(ib);
});

test('dalla barra laterale aperta da tastiera Ctrl+Tab porta alla scheda di prima', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const { ia } = await abc(app, testServer);
  const barra = await barraPage(app);
  await premiB(app, 'tab', 'B', ['control', 'shift']);
  await expect.poll(async () => (await statoBarra(app)).aperta).toBe(true);
  await pannelloFermo(barra);
  const wcBarra = (a) => app.evaluate(({ BrowserWindow }, a) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w._filoTabs.barra.vista.webContents.sendInputEvent(a);
  }, a);
  await wcBarra({ type: 'keyDown', keyCode: 'Control', modifiers: ['control'] });
  await wcBarra({ type: 'keyDown', keyCode: 'Tab', modifiers: ['control'] });
  // Il rilascio va a chi ha il fuoco adesso.
  const chi = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const tm = w._filoTabs;
    if (w.webContents.isFocused()) return 'shell';
    if (tm.barra.vista.webContents.isFocused()) return 'barra';
    return 'altro';
  });
  console.log('fuoco dopo Ctrl+Tab dalla barra:', chi);
  if (chi === 'barra') {
    await wcBarra({ type: 'keyUp', keyCode: 'Tab', modifiers: ['control'] });
    await wcBarra({ type: 'keyUp', keyCode: 'Control', modifiers: [] });
  } else {
    await su(app, 'Tab', ['control']);
    await su(app, 'Control', []);
  }
  await expect.poll(() => attiva(app)).toBe(ia);
});

test('preferenze: la voce di Ctrl+Tab, chiaro e scuro', async ({ app, shell }) => {
  await shell.waitForLoadState('domcontentloaded');
  const id = await apri(app, 'filo://preferences/preferences.html');
  const p = await paginaDellaScheda(app, id);
  const sez = p.locator('#sec-ctrl-tab');
  await sez.scrollIntoViewIfNeeded();
  await expect(p.locator('#ctrlTabTitolo')).not.toHaveText('');
  console.log('titolo', await p.locator('#ctrlTabTitolo').textContent(), 'opzioni', await p.locator('#ctrlTabModo option').allTextContents(), 'valore', await p.locator('#ctrlTabModo').inputValue());
  await p.screenshot({ path: 'tests/.shots/verifica-2376-pref-chiaro.png' });
  await p.evaluate(() => chrome.runtime.sendMessage({ type: 'update_settings', settings: { theme: 'dark' } }));
  await new Promise((r) => setTimeout(r, 800));
  await sez.scrollIntoViewIfNeeded();
  await p.screenshot({ path: 'tests/.shots/verifica-2376-pref-scuro.png' });
  // Scegliere «ordine della barra» dalla pagina arriva al tasto.
  await p.locator('#ctrlTabModo').selectOption('barra');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs._modoCtrlTab().modo)).toBe('barra');
  const att = p.locator('#sec-ctrl-tab-attesa');
  if (await att.count()) {
    await att.scrollIntoViewIfNeeded().catch(() => {});
    await p.screenshot({ path: 'tests/.shots/verifica-2376-pref-attesa.png' });
    console.log('attesa visibile', await att.isVisible());
  }
});

test('la scheda chiusa non entra nel giro', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const { ia, ic } = await abc(app, testServer);
  await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.closeTab(id), ia);
  await expect.poll(async () => (await stato(app)).ids.includes(ia)).toBe(false);
  await davanti(app, ic);
  await colpo(app);
  await expect.poll(() => attiva(app)).not.toBe(ic);
  expect(await attiva(app)).not.toBe(ia);
});

test('titolo con HTML nell elenco resta testo', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const brutto = '<img src=x onerror="document.title=1">' + 'x'.repeat(300) + ' 🎉';
  await apri(app, testServer.html(`<!doctype html><title>${brutto.replace(/</g, '&lt;')}</title><h1>1</h1>`));
  await apri(app, testServer.html('<!doctype html><title>Due</title><h1>2</h1>'));
  await giu(app, 'Control', ['control'], 'tab');
  await giu(app, 'Tab', ['control']);
  await su(app, 'Tab', ['control']);
  await giu(app, 'Tab', ['control']);
  await expect.poll(() => elencoVisibile(app)).toBe(true);
  const e = elenco(app);
  await expect(e.locator('img:not(.icona)')).toHaveCount(0);
  await expect(e.locator('.riga').first()).toBeVisible();
  await e.screenshot({ path: 'tests/.shots/verifica-2376-elenco.png' }).catch(() => {});
  await su(app, 'Control', []);
});

async function chiudiTutteDallaHome(app, testServer) {
  const [x, y, z] = ['X', 'Y', 'Z'].map((n) => testServer.html(`<title>${n}</title><h1>${n}</h1><script>window.__carica = (window.__carica||0)+1</script>`));
  for (const u of [x, y, z]) await apri(app, u);
  const home = await apri(app, 'filo://newtab/');
  let pagina = null;
  await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, home)), { timeout: 10_000 }).toBe(true);
  pagina.evaluate(() => { chrome.runtime.sendMessage({ type: 'close_all_tabs' }); }).catch(() => {});
  await expect.poll(async () => (await stato(app)).urls.some((u) => [x, y, z].includes(u)), { timeout: 10_000 }).toBe(false);
  return [x, y, z];
}

for (const strada of [
  { nome: 'col tasto', fai: (app) => giu(app, 'T', ['control', 'shift'], 'tab') },
  { nome: 'dalla Z del doppio Ctrl', fai: (app) => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return w._filoTabs.riapriChiusa();
  }) },
]) {
  test(`chiudi tutte, una pressione ${strada.nome}: tornano X Y Z, solo la davanti carica`, async ({ app, shell, testServer }) => {
    await shell.waitForLoadState('domcontentloaded');
    const attese = await chiudiTutteDallaHome(app, testServer);
    const prima = (await stato(app)).urls.length;
    await strada.fai(app);
    await expect.poll(async () => (await stato(app)).urls.filter((u) => attese.includes(u)), { timeout: 10_000 }).toEqual(attese);
    const s = await stato(app);
    console.log('dopo', s.urls.length, 'prima', prima, s);
    const davantiUrl = s.urls[s.ids.indexOf(s.attiva)];
    const rinviate = s.urls.map((u, i) => attese.includes(u) && s.rinviate[i]).filter(Boolean).length;
    expect(attese).toContain(davantiUrl);
    expect(rinviate).toBe(2);
    // Una seconda pressione non ridà le stesse.
    await giu(app, 'T', ['control', 'shift'], 'tab');
    await new Promise((r) => setTimeout(r, 1500));
    const fine = await stato(app);
    for (const u of attese) expect(fine.urls.filter((v) => v === u)).toHaveLength(1);
  });
}

test('archiviate insieme dal riordino, una pressione le ridà tutte e due al loro posto', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const [x, y, z] = ['X', 'Y', 'Z'].map((n) => testServer.html(`<title>${n}</title><h1>${n}</h1>`));
  const ix = await apri(app, x);
  const iy = await apri(app, y);
  await apri(app, z);
  const prima = (await stato(app)).urls.filter((u) => [x, y, z].includes(u));
  await app.evaluate(({ BrowserWindow }, ids) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const cands = ids.map((id) => tm.tabs.find((t) => t.id === id));
    tm.applyTriageDecisions(cands, [{ i: 0, action: 'archive' }, { i: 1, action: 'archive' }], { riordina: false });
  }, [ix, iy]);
  await expect.poll(async () => (await stato(app)).urls.some((u) => u === x || u === y), { timeout: 10_000 }).toBe(false);
  await giu(app, 'T', ['control', 'shift'], 'tab');
  await expect.poll(async () => (await stato(app)).urls.filter((u) => [x, y, z].includes(u)), { timeout: 10_000 }).toEqual(prima);
});

test('chiuse una alla volta, ogni pressione ne riapre una', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const [x, y] = ['X', 'Y'].map((n) => testServer.html(`<title>${n}</title><h1>${n}</h1>`));
  const ix = await apri(app, x);
  const iy = await apri(app, y);
  for (const id of [ix, iy]) await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.closeTab(id, { via: 'tasto' }), id);
  await expect.poll(async () => (await stato(app)).urls.some((u) => u === x || u === y)).toBe(false);
  await giu(app, 'T', ['control', 'shift'], 'tab');
  await expect.poll(async () => (await stato(app)).urls.includes(y)).toBe(true);
  expect((await stato(app)).urls.includes(x)).toBe(false);
});

test('riaperta in blocco, la scheda rinviata carica quando la si guarda', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const attese = await chiudiTutteDallaHome(app, testServer);
  await giu(app, 'T', ['control', 'shift'], 'tab');
  await expect.poll(async () => (await stato(app)).urls.filter((u) => attese.includes(u)), { timeout: 10_000 }).toEqual(attese);
  const s = await stato(app);
  const iRinv = s.urls.findIndex((u, i) => attese.includes(u) && s.rinviate[i]);
  expect(iRinv).toBeGreaterThanOrEqual(0);
  // Con Ctrl+Tab ci si arriva come con un clic.
  await davanti(app, s.ids[iRinv]);
  const pagina = await (async () => { let p = null; await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, s.ids[iRinv], (w) => w.url() === attese[attese.indexOf(s.urls[iRinv])])), { timeout: 10_000 }).toBe(true); return p; })();
  await expect(pagina.locator('h1')).toHaveText(/[XYZ]/, { timeout: 10_000 });
});
