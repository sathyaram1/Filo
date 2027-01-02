// Il menu a comparsa della barra delle schede, come lo usa la persona: tasto destro su un elemento della shell, poi
// le voci lette e scelte nella finestra del menu in vista (è riusata, #1090: una nascosta ha le voci di prima).
import { expect } from '../fixtures/electron.mjs';

export async function tastoDestro(shell, selettore) {
  await shell.evaluate((sel) => {
    const el = document.querySelector(sel);
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true,
      clientX: Math.round(r.left + r.width / 2), clientY: Math.round(r.top + r.height / 2),
    }));
  }, selettore);
}

function nelMenu(app, js) {
  return app.evaluate(({ BrowserWindow }, js) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    return m ? m.webContents.executeJavaScript(js) : null;
  }, js);
}

// [{ testo, spenta, icona, hover }] del menu in vista, o null se nessun menu è aperto. `hover`: le parole che la riga
// mostra al passaggio (le righe dei permessi, #2087), fuori dal testo.
export async function vociDelMenu(app) {
  const s = await nelMenu(app, `JSON.stringify([...document.querySelectorAll('.item')]
    .map((e) => ({ testo: (e.querySelector('.lbl') || e).textContent.trim(), spenta: e.classList.contains('disabled'),
      icona: !!e.querySelector('svg'), ...(e.querySelector('.hint') ? { hover: e.querySelector('.hint').textContent.trim() } : {}) })))`);
  return s ? JSON.parse(s) : null;
}

// Aspetta il menu in vista che soddisfa `vale(voci)` e torna le sue voci.
export async function aspettaMenu(app, vale, message = 'il menu non si è aperto') {
  let voci = null;
  await expect.poll(async () => { voci = await vociDelMenu(app); return !!voci && vale(voci); }, { timeout: 8_000, message }).toBe(true);
  return voci;
}

// Il menu in vista è a icone (#2555.4): ogni voce è una cella con il disegno e senza testo disegnato, e passandoci
// sopra la riga del nome dice «nome · oggetto · tasto». Torna le celle in ordine: [{ nome, detto, icona }].
export async function aspettaGriglia(app, nomi) {
  let g = null;
  await expect.poll(async () => {
    const s = await nelMenu(app, `JSON.stringify({
      celle: [...document.querySelectorAll('.griglia .cella')].map((c) => ({ nome: c.getAttribute('aria-label'),
        detto: c.dataset.nome || '', icona: (c.querySelector('svg') || {}).innerHTML || '', testo: c.innerText.trim() })),
      scritte: [...document.querySelectorAll('.item:not(.cella)')].map((e) => e.textContent.trim()),
      riga: !!document.querySelector('.nome'),
    })`);
    g = s ? JSON.parse(s) : null;
    return !!g && nomi.every((n) => g.celle.some((c) => c.nome === n));
  }, { timeout: 8_000, message: `menu a icone con ${nomi.join(', ')}` }).toBe(true);
  expect(g.riga, 'la riga del nome').toBe(true);
  expect(g.scritte, 'voci scritte rimaste fuori dalla griglia').toEqual([]);
  for (const c of g.celle) {
    expect(c.icona, `${c.nome}: senza disegno`).not.toBe('');
    expect(c.testo, `${c.nome}: il nome è disegnato nella cella`).toBe('');
  }
  expect(new Set(g.celle.map((c) => c.icona)).size, 'due voci con lo stesso disegno').toBe(g.celle.length);
  return g.celle.map(({ nome, detto, icona }) => ({ nome, detto, icona }));
}

// La riga del nome del menu a icone in vista: { testo, riposo } (a riposo dice di cosa parla il menu, #2555.7).
// `passa`: prima ci si passa sopra con il puntatore (l'etichetta di una cella, o '' per la riga stessa).
export async function rigaDelNome(app, passa = null) {
  const s = await nelMenu(app, `(() => {
    const riga = document.querySelector('.nome');
    if (!riga) return null;
    const passa = ${JSON.stringify(passa)};
    if (passa !== null) {
      const c = passa ? document.querySelector('.cella[aria-label=' + JSON.stringify(passa) + ']') : riga;
      if (c) c.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    }
    return JSON.stringify({ testo: riga.textContent, riposo: riga.classList.contains('riposo') });
  })()`);
  return s ? JSON.parse(s) : null;
}

// Il menu compare un attimo dopo il tasto destro: come una persona, si aspetta la voce e la si preme una volta sola.
export async function scegli(app, testo) {
  await expect.poll(() => nelMenu(app, `(() => {
    const b = [...document.querySelectorAll('button.item')].find((x) => (x.querySelector('.lbl') || x).textContent.trim() === ${JSON.stringify(testo)});
    if (!b) return false;
    b.click();
    return true;
  })()`), { timeout: 8_000, message: `voce «${testo}» non cliccabile nel menu` }).toBe(true);
}

export async function fotoDelMenu(app, percorso) {
  await new Promise((r) => setTimeout(r, 500)); // la comparsa in dissolvenza
  const png = await app.evaluate(async ({ BrowserWindow }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    return m ? (await m.webContents.capturePage()).toPNG().toString('base64') : null;
  });
  if (png) {
    const { writeFileSync, mkdirSync } = await import('node:fs');
    const { dirname } = await import('node:path');
    mkdirSync(dirname(percorso), { recursive: true });
    writeFileSync(percorso, Buffer.from(png, 'base64'));
  }
}

export function schede(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const t = w._filoTabs;
    return { ids: t.tabs.map((x) => x.id), urls: t.tabs.map((x) => x.url), activeId: t.activeId,
      activeUrl: (t.tabs.find((x) => x.id === t.activeId) || {}).url || null };
  });
}

export function apriEAspetta(app, url) {
  return app.evaluate(async ({ BrowserWindow }, url) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
    // Prima che la home abbia finito di nascere una scheda aperta da qui può trovare a metà i moduli del main.
    const t0 = Date.now();
    while (Date.now() - t0 < 10_000 && !tm.tabs.some((t) => !t.loading)) await new Promise((r) => setTimeout(r, 100));
    const id = tm.openTab(url);
    const t1 = Date.now();
    while (Date.now() - t1 < 10_000) {
      const tab = tm.tabs.find((t) => t.id === id);
      if (tab && tab.url === url && !tab.loading) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    return id;
  }, url);
}
