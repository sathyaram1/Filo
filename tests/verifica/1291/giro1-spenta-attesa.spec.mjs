// Verifica #1291, giro 1: l'anteprima spenta dalle Preferenze mentre una scheda dietro è seguita, una scheda dietro
// che cambia pagina da sola con l'anteprima spenta, e l'attesa lunga che arriva comunque.

import { test, expect } from '../../fixtures/electron.mjs';

const pagina = (colore, titolo, corpo = '') => `<!doctype html><title>${titolo}</title>
<style>html,body{margin:0;height:100%;background:${colore}}a{display:block;font:30px sans-serif;padding:20px}</style>
<h1 style="margin:0;padding:40px;font:40px sans-serif">${titolo}</h1>${corpo}`;

async function stato(app) {
  return app.evaluate(async ({ BrowserWindow }) => {
    const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    const out = [];
    for (const x of t.tabs) {
      let spia = null;
      try { spia = await Promise.race([x.view.webContents.executeJavaScriptInIsolatedWorld(1430, [{ code: '!!window.__filoAnteprima' }]), new Promise((r) => setTimeout(() => r('?'), 1500))]); } catch (_) { spia = 'err'; }
      let visibile = null;
      try { visibile = typeof x.view.getVisible === 'function' ? x.view.getVisible() : null; } catch (_) {}
      out.push({ id: x.id, url: x.url, loading: x.loading, foto: !!t.anteprime.get(x.id), sveglia: t.anteprime.tieneSveglia(x), seguita: !!x._anteprimaSegui, spia, visibile });
    }
    return { attiva: t.activeId, foto: t.anteprime.tutte().length, chiuse: t.anteprime.chiuse ? t.anteprime.chiuse.size : 0, sotto: t.anteprime.sotto, giro: !!t.anteprime._giro, tabs: out };
  });
}

async function caricata(app, url) {
  let id = null;
  await expect.poll(async () => {
    const s = await stato(app);
    const t = s.tabs.find((x) => x.url === url);
    id = t && !t.loading ? t.id : null;
    return !!id;
  }, { timeout: 15_000 }).toBe(true);
  return id;
}

async function apri(app, shell, url) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  const id = await caricata(app, url);
  await expect.poll(async () => (await stato(app)).attiva, { timeout: 5000 }).toBe(id);
  return id;
}

async function cartaVisibile(app) {
  return app.evaluate(async ({ BrowserWindow }) => {
    const c = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL() === 'filo://shell/anteprima.html');
    if (!c || !c.isVisible()) return false;
    return c.webContents.executeJavaScript('!document.getElementById("carta").hidden');
  });
}

test('spenta dalla casella delle Preferenze mentre una scheda dietro si aggiorna: niente spia, niente foto, non tenuta sveglia', async ({ app, shell, testServer }) => {
  // Una pagina dietro che cambia di continuo: la spia la segue e la rifotografa.
  const vivaUrl = testServer.html(pagina('#10a020', 'Viva', `<div id="n">0</div><script>let i=0;setInterval(()=>{document.getElementById('n').textContent=++i},150)</script>`));
  const altraUrl = testServer.html(pagina('#1030e0', 'Altra'));
  const davantiUrl = testServer.html(pagina('#e01010', 'Davanti', `<a id="vai" href="${vivaUrl}">link</a>`));
  await apri(app, shell, davantiUrl);
  const page = app.windows().find((w) => w.url() === davantiUrl);
  await page.click('#vai', { modifiers: ['Control'] });
  const viva = await caricata(app, vivaUrl);
  await expect.poll(async () => (await stato(app)).tabs.find((x) => x.id === viva)?.foto, { timeout: 10_000 }).toBe(true);
  await expect.poll(async () => (await stato(app)).tabs.find((x) => x.id === viva)?.spia, { timeout: 10_000 }).toBe(true);

  // Dalla pagina delle Preferenze, come l'utente: la casella.
  await shell.evaluate(() => window.filoShell.tabs.open('filo://preferences/preferences.html'));
  let pref = null;
  await expect.poll(() => { pref = app.windows().find((w) => w.url().startsWith('filo://preferences/')); return !!pref; }, { timeout: 10_000 }).toBe(true);
  await pref.waitForSelector('#tabPreviewEnabled', { timeout: 8000 });
  await expect(pref.locator('#tabPreviewEnabled')).toBeChecked({ timeout: 5000 });
  await pref.locator('#tabPreviewEnabled').uncheck();
  await expect.poll(() => shell.evaluate(async () => (await window.filoShell.message({ type: 'get_settings' }))?.settings?.tabPreview?.enabled), { timeout: 5000 }).toBe(false);

  await expect.poll(async () => { const s = await stato(app); return { foto: s.foto, chiuse: s.chiuse }; }, { timeout: 5000 }).toEqual({ foto: 0, chiuse: 0 });
  // Più di due giri della spia e di una ripresa: la pagina continua a cambiare.
  await new Promise((r) => setTimeout(r, 5000));
  let s = await stato(app);
  let t = s.tabs.find((x) => x.id === viva);
  expect({ foto: s.foto, spia: t.spia, sveglia: t.sveglia, seguita: t.seguita, visibile: t.visibile, sotto: s.sotto, giro: s.giro })
    .toEqual({ foto: 0, spia: false, sveglia: false, seguita: false, visibile: false, sotto: null, giro: false });

  // La scheda dietro passa da sola a un'altra pagina, con l'anteprima spenta: resta addormentata e senza foto.
  await app.evaluate(({ BrowserWindow }, [id, url]) => {
    const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    t.tabs.find((x) => x.id === id).view.webContents.executeJavaScript(`location.href=${JSON.stringify(url)}`);
  }, [viva, altraUrl]);
  await expect.poll(async () => { const x = (await stato(app)).tabs.find((y) => y.id === viva); return x && x.url === altraUrl && !x.loading; }, { timeout: 10_000 }).toBe(true);
  // Anche un cambio di pagina senza ricaricare.
  await app.evaluate(({ BrowserWindow }, id) => {
    const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    t.tabs.find((x) => x.id === id).view.webContents.executeJavaScript(`history.pushState({}, '', '#dopo'); document.body.append('x')`);
  }, viva);
  await new Promise((r) => setTimeout(r, 5000));
  s = await stato(app);
  t = s.tabs.find((x) => x.id === viva);
  expect({ foto: s.foto, spia: t.spia, sveglia: t.sveglia, seguita: t.seguita, visibile: t.visibile, giro: s.giro })
    .toEqual({ foto: 0, spia: false, sveglia: false, seguita: false, visibile: false, giro: false });

  // Riaccesa dalla stessa casella: la scheda che si lascia da adesso ha di nuovo la sua foto.
  await pref.locator('#tabPreviewEnabled').check();
  await expect.poll(() => shell.evaluate(async () => (await window.filoShell.message({ type: 'get_settings' }))?.settings?.tabPreview?.enabled), { timeout: 5000 }).toBe(true);
  const altra = await apri(app, shell, testServer.html(pagina('#e0c010', 'Gialla')));
  const prefId = (await stato(app)).tabs.find((x) => x.url.startsWith('filo://preferences/')).id;
  expect(altra).not.toBe(prefId);
  await expect.poll(async () => (await stato(app)).tabs.find((x) => x.id === prefId)?.foto, { timeout: 10_000 }).toBe(true);
});

// Un'attesa salvata fuori dai limiti (un backup scritto a mano, un file vecchio): le Preferenze dicono 3.000 ms,
// e la barra deve aspettare quello che le Preferenze dicono.
test('r1 un\'attesa salvata fuori dai limiti vale quanto dicono le Preferenze, non di più', async ({ app, shell, testServer, openTab }) => {
  const rossa = await apri(app, shell, testServer.html(pagina('#e01010', 'Rossa')));
  await new Promise((r) => setTimeout(r, 400));
  await apri(app, shell, testServer.html(pagina('#1030e0', 'Blu')));
  await expect.poll(async () => (await stato(app)).tabs.find((x) => x.id === rossa)?.foto, { timeout: 10_000 }).toBe(true);
  await shell.evaluate((ms) => window.filoShell.message({ type: 'update_settings', settings: { tabPreview: { ritardoMs: ms } } }), Number(process.env.SONDA_RITARDO || 60000));
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.waitForSelector('#tabPreviewRitardo', { timeout: 8000 });
  await expect(pref.locator('#tabPreviewRitardo')).toHaveValue('3000');
  await shell.locator(`.tab[data-id="${rossa}"]`).click();
  await expect.poll(async () => (await stato(app)).attiva, { timeout: 5000 }).toBe(rossa);
  await new Promise((r) => setTimeout(r, 400));
  const blu = (await stato(app)).tabs.find((x) => /^http/.test(x.url) && x.id !== rossa).id;
  await shell.locator('#tab-new').hover();
  await new Promise((r) => setTimeout(r, 800));
  await shell.locator(`.tab[data-id="${blu}"]`).hover();
  await expect.poll(async () => cartaVisibile(app), { timeout: 4500, intervals: [100] }).toBe(true);
});

test('con un\'attesa lunga la prima carta arriva lo stesso, passato il tempo scelto', async ({ app, shell, testServer }) => {
  const rossa = await apri(app, shell, testServer.html(pagina('#e01010', 'Rossa')));
  await new Promise((r) => setTimeout(r, 400));
  await apri(app, shell, testServer.html(pagina('#1030e0', 'Blu')));
  await expect.poll(async () => (await stato(app)).tabs.find((x) => x.id === rossa)?.foto, { timeout: 10_000 }).toBe(true);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { tabPreview: { ritardoMs: 1500 } } }));
  await new Promise((r) => setTimeout(r, 300));
  await shell.locator('#tab-new').hover();
  const t0 = Date.now();
  await shell.locator(`.tab[data-id="${rossa}"]`).hover();
  await new Promise((r) => setTimeout(r, 900));
  expect(await cartaVisibile(app)).toBe(false);
  await expect.poll(async () => cartaVisibile(app), { timeout: 3000, intervals: [50] }).toBe(true);
  const attesa = Date.now() - t0;
  console.log(`[verifica 1291] attesa 1500: carta dopo ${attesa} ms`);
  expect(attesa).toBeGreaterThanOrEqual(1400);
});
