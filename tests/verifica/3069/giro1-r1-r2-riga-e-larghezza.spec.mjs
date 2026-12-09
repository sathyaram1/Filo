// Verifica #3069, giro 1: la riga a riposo di un filmato col titolo di tutti i giorni dice ancora la durata (r1), e
// il menu del filmato è largo quanto le sue icone, senza strisce vuote ai lati (r2).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC', 'base64');
// Un file di 65 secondi (silenzio, 8 kHz, 8 bit): il lettore ne legge la durata anche dentro un <video>.
function wav(secondi) {
  const dati = 8000 * secondi;
  const b = Buffer.alloc(44 + dati, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + dati, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(dati, 40);
  return b;
}
// Un titolo come quelli di YouTube: una cinquantina di caratteri.
const TITOLO = 'Pane fatto in casa senza impastare: la ricetta facile';

async function apri(openTab, testServer) {
  const img = testServer.asset(PNG, 'image/png');
  const audio = testServer.asset(wav(65), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>${TITOLO}</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1600px">
  <img id="foto" src="${img}" width="160" height="90" alt="Un gatto rosso che dorme sul divano del soggiorno">
  <video id="film" src="${audio}" width="900" height="500" preload="auto" style="display:block;background:#222"></video>
  </body></html>`);
  await page.waitForFunction(() => document.getElementById('film').readyState >= 1 && document.getElementById('foto').complete);
  return page;
}

// La coda della riga (gli ultimi `n` caratteri) si vede davvero: sta dentro la riga, non oltre i puntini.
const codaVisibile = (menu, n) => menu.valuta((n) => {
  const r = document.querySelector('.sn-menu:not(.sn-menu-sub) .sn-menu-nome');
  const nodo = [...r.childNodes].reverse().find((x) => x.nodeType === 3) || r.firstChild;
  const range = document.createRange();
  const len = nodo.textContent.length;
  range.setStart(nodo, Math.max(0, len - n));
  range.setEnd(nodo, len);
  const fine = range.getBoundingClientRect().right;
  const box = r.getBoundingClientRect();
  const destra = box.left + r.clientWidth - (parseFloat(getComputedStyle(r).paddingRight) || 0);
  return { testo: r.textContent, coda: range.toString(), dentro: fine <= destra + 0.5 };
}, n);

test('r1 a riposo la durata del filmato e le dimensioni dell\'immagine si leggono anche con un titolo lungo', async ({ openTab, testServer }) => {
  const page = await apri(openTab, testServer);
  const menu = menuDi(page);
  await page.locator('#film').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(250);
  await menu.principale.screenshot({ path: `${SHOTS}/v3069-r1-filmato.png` });
  const film = await codaVisibile(menu, 4);
  await page.keyboard.press('Escape');
  expect(film.testo).toContain('1:05');
  expect(film.dentro, `la durata «${film.coda}» è dopo i puntini: si legge solo «${film.testo}» tagliato`).toBe(true);

  await page.locator('#foto').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(250);
  const foto = await codaVisibile(menu, 5);
  await page.keyboard.press('Escape');
  expect(foto.testo).toContain('2 × 2');
  expect(foto.dentro, `le dimensioni «${foto.coda}» sono dopo i puntini`).toBe(true);
});

test('r2 il menu del filmato è largo quanto le sue icone, senza strisce vuote ai lati', async ({ openTab, testServer }) => {
  const page = await apri(openTab, testServer);
  const menu = menuDi(page);
  await page.locator('#film').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(250);
  await menu.principale.screenshot({ path: `${SHOTS}/v3069-r2-filmato.png` });
  const m = await menu.valuta(() => {
    const root = document.querySelector('.sn-menu:not(.sn-menu-sub)');
    const r = root.getBoundingClientRect();
    const b = [...root.querySelectorAll('.sn-menu-row:not(.sn-menu-altro) > .sn-menu-row-btn')].filter((x) => x.getClientRects().length)
      .map((x) => x.getBoundingClientRect());
    return { largo: r.width, icone: Math.max(...b.map((x) => x.right)) - Math.min(...b.map((x) => x.left)),
      sinistra: Math.min(...b.map((x) => x.left)) - r.left, destra: r.right - Math.max(...b.map((x) => x.right)) };
  });
  await page.keyboard.press('Escape');
  // Ai lati delle icone resta solo il bordo del riquadro (qualche pixel), non una striscia.
  expect(m.sinistra, JSON.stringify(m)).toBeLessThanOrEqual(12);
  expect(m.destra, JSON.stringify(m)).toBeLessThanOrEqual(12);
});
