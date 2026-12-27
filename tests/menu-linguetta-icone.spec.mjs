// #2555 — il tasto destro su una linguetta è a icone come il resto del tasto destro di Filo: il nome sta nella riga
// fissa («nome · oggetto · tasto»), il tasto singolo esegue l'icona, le righe di stato restano testo. #2555.2: icone e
// tasti dall'elenco unico, grandezza e icone per riga dalle Preferenze.
import { test, expect } from './fixtures/electron.mjs';
import { tastoDestro, aspettaMenu, schede, apriEAspetta, fotoDelMenu } from './helpers/menuLinguetta.mjs';

function nelMenu(app, fn, arg) {
  return app.evaluate(({ BrowserWindow }, { codice, arg }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('filo://shell/menu.html'));
    return m ? m.webContents.executeJavaScript(`(${codice})(${JSON.stringify(arg)})`) : null;
  }, { codice: fn.toString(), arg });
}
function tasto(app, keyCode) {
  return app.evaluate(({ BrowserWindow }, k) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('filo://shell/menu.html'));
    m.webContents.sendInputEvent({ type: 'keyDown', keyCode: k });
    m.webContents.sendInputEvent({ type: 'char', keyCode: k });
    m.webContents.sendInputEvent({ type: 'keyUp', keyCode: k });
  }, keyCode);
}

test('griglia di icone senza nomi disegnati; la riga del nome, le frecce e il tasto singolo', async ({ app, shell, testServer }) => {
  const uno = testServer.html('<title>Uno</title><p>uno');
  const id = await apriEAspetta(app, uno);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  const stato = await nelMenu(app, () => ({
    celle: [...document.querySelectorAll('.griglia .cella')].map((c) => ({ nome: c.getAttribute('aria-label'), svg: !!c.querySelector('svg'),
      testo: c.innerText.trim(), w: Math.round(c.getBoundingClientRect().width) })),
    nome: document.querySelector('.nome')?.textContent || '',
  }));
  expect(stato.celle.map((c) => c.nome)).toEqual(expect.arrayContaining(['Blocca', 'Duplica', 'Chiudi']));
  for (const c of stato.celle) {
    expect(c.svg, c.nome).toBe(true);
    expect(c.testo, c.nome).toBe('');
    expect(c.w).toBeGreaterThanOrEqual(32);
  }
  // Le frecce accendono un'icona e il suo nome compare nella riga, con l'oggetto e il tasto dell'elenco unico: lo
  // stesso di Duplica nel menu del titolo dell'Editor (U), non la prima lettera libera.
  // Blocca (da #2087) è la prima, col suo tasto; Duplica viene dopo.
  await tasto(app, 'Right');
  await expect.poll(() => nelMenu(app, () => document.querySelector('.nome').textContent)).toMatch(/^Blocca · la scheda · K$/);
  await tasto(app, 'Right');
  await expect.poll(() => nelMenu(app, () => document.querySelector('.nome').textContent)).toMatch(/^Duplica · la scheda · U$/);
  await fotoDelMenu(app, 'tests/.shots/menu-linguetta-icone.png');
  // Il tasto singolo esegue l'icona: U duplica.
  const prima = (await schede(app)).ids.length;
  await tasto(app, 'U');
  await expect.poll(() => schede(app).then((s) => s.ids.length), { timeout: 8_000 }).toBe(prima + 1);
});

test('#2555.2 il menu della linguetta segue le Preferenze del tasto destro: icone da 28 pixel, tre per riga', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { icona: 28, colonne: 3 } }));
  const id = await apriEAspetta(app, testServer.html('<title>Uno</title><p>uno'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  const m = await nelMenu(app, () => {
    const g = document.querySelector('.griglia');
    const svg = g.querySelector('.cella svg');
    const celle = [...g.querySelectorAll('.cella')];
    return {
      icona: Math.round(svg.getBoundingClientRect().width),
      colonne: getComputedStyle(g).gridTemplateColumns.split(' ').length,
      // Ogni cella sta dentro il menu: la finestra si misura sulla cella più grande.
      dentro: celle.every((c) => c.getBoundingClientRect().right <= document.querySelector('.menu').getBoundingClientRect().right),
      disegni: new Set(celle.map((c) => c.querySelector('svg').innerHTML)).size === celle.length,
    };
  });
  expect(m).toEqual({ icona: 28, colonne: 3, dentro: true, disegni: true });
  await fotoDelMenu(app, 'tests/.shots/menu-linguetta-preferenze.png');
});
