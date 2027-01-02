// #4472 — le schede si riconoscono dalla sola icona: due pagine o due tipi di file non hanno mai lo stesso disegno, il
// logo è solo della home, e il fondo di un sito cambia quanto basta perché la sua icona si stacchi.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
createRequire(import.meta.url)(join(ROOT, 'src/shared/aspettoSchede.js'));
const A = globalThis.SN_ASPETTO_SCHEDE;
const TC = globalThis.SN_TAB_COLOR;

test('ogni pagina di Filo ha la sua icona, diversa da tutte le altre e dal logo della home', () => {
  // Il menu e i riquadri sono finestre a comparsa, mai una scheda.
  const pagine = readdirSync(join(ROOT, 'src/pages'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    .filter((n) => !['menu', 'riquadri'].includes(n));
  assert.deepEqual(pagine.filter((p) => !A.PAGINE[p]), [], 'pagina senza voce in PAGINE (aspettoSchede.js): avrebbe l’icona generica');
  const disegni = new Map();
  const conta = (nome, url) => {
    const s = A.segno({ url, title: '' });
    const chi = s.tipo === 'home' ? 'logo' : s.icona;
    assert.ok(s.tipo === 'home' || typeof globalThis.SN_ICONS[chi] === 'function', `${nome}: l’icona «${chi}» non esiste`);
    disegni.set(chi, [...(disegni.get(chi) || []), nome]);
  };
  // Le porte di una stessa pagina (la home, le Memorie) non contano due volte.
  for (const [k, p] of Object.entries(A.PAGINE)) if (!p.file && !p.come && k !== 'dashboard') conta(k, `filo://${k}`);
  for (const n of ['a.md', 'a.csv', 'a.jpg', 'a.mp3', 'a.py', 'a.pdf', 'a.mp4', 'a.zip', 'a.boh']) conta(n, `file:///x/${n}`);
  assert.deepEqual([...disegni].filter(([, chi]) => chi.length > 1), []);
});

test('l’icona di un sito si stacca sempre dal fondo, che tiene la tinta e resta fermo se già si vede', () => {
  const verde = [{ c: [37, 211, 102], peso: 0.8 }, { c: [255, 255, 255], peso: 0.2 }];
  const casi = [[[37, 211, 102], verde], [[20, 17, 14], [{ c: [0, 0, 0], peso: 1 }]], [[255, 255, 255], [{ c: [250, 250, 250], peso: 1 }]]];
  for (const [fondo, icona] of casi) {
    const poi = TC.fondoCheStacca(fondo, [icona]);
    assert.ok(TC.contrastRatio(poi, icona[0].c) >= 1.95, `${fondo} → ${poi}`);
  }
  const [h] = TC.rgbToHsl(...TC.fondoCheStacca([37, 211, 102], [verde]));
  assert.ok(Math.abs(h - TC.rgbToHsl(37, 211, 102)[0]) < 0.02, 'la tinta del sito è cambiata');
  assert.deepEqual(TC.fondoCheStacca([255, 255, 255], [[{ c: [200, 0, 0], peso: 1 }]]), [255, 255, 255]);
  // Il crema della barra, scurito per un'icona bianca, resta neutro: ocra è il colore dei documenti di Filo.
  const acceso = (c) => Math.max(...c) - Math.min(...c);
  for (const crema of [[239, 227, 203], [251, 246, 236]]) {
    const poi = TC.fondoCheStacca(crema, [[{ c: [255, 255, 255], peso: 1 }]]);
    assert.ok(TC.contrastRatio(poi, [255, 255, 255]) >= 1.95, `${crema} → ${poi}`);
    assert.ok(acceso(poi) <= acceso(crema) + 2, `${crema} → ${poi}: più acceso di prima`);
  }
});

test('l’iniziale è sempre la stessa per lo stesso sito, e due porte dello stesso computer hanno colori diversi', () => {
  const di = (u) => A.iniziale(u);
  assert.deepEqual(di('https://www.ferramenta.it/a'), di('https://ferramenta.it/b?c=1'));
  assert.equal(di('https://www.ferramenta.it/a').lettera, 'F');
  assert.notDeepEqual(di('http://localhost:3000/').colore, di('http://localhost:3001/').colore);
  for (const u of ['https://a.it', 'https://münchen.de', 'http://localhost:8080', 'http://[::1]:3000/']) {
    assert.ok(TC.contrastRatio(di(u).colore, [255, 255, 255]) >= 4.5, u);
  }
  assert.equal(di('about:blank'), null);
});
