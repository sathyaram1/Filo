// Le icone di assets/icons/ sono i due SVG del logo (#2966): ogni misura c'è, l'.ico le ha tutte, e rigenerarle non cambia
// un pixel. Rosso qui = disegno cambiato senza rilanciare `node scripts/rigenera-icone.mjs`, o una misura persa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DISEGNI, PNG, ICO, disegnoPer, fileDelleIcone, leggiPng, leggiIco, leggiSvg } from '../../scripts/lib/icone-logo.mjs';

const CARTELLA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'icons');
const leggi = (nome) => readFileSync(join(CARTELLA, nome));
const generati = fileDelleIcone((d) => leggi(DISEGNI[d]).toString('utf8'));

test('ogni PNG ha la sua misura e l’angolo trasparente', () => {
  for (const { lato } of PNG) {
    const { w, h, pixel } = leggiPng(leggi(`icon-${lato}.png`));
    assert.deepEqual([w, h], [lato, lato], `icon-${lato}.png`);
    assert.equal(pixel[3], 0, `icon-${lato}.png: niente piastra quadrata dietro al bottone`);
  }
});

test('icon.ico contiene ogni misura da 16 a 256', () => {
  const voci = leggiIco(leggi('icon.ico'));
  assert.deepEqual(voci.map((v) => v.lato), ICO);
  assert.deepEqual(ICO, [16, 24, 32, 48, 64, 128, 256]);
  for (const v of voci) {
    const { w, h } = leggiPng(v.png);
    assert.deepEqual([v.alto, w, h], [v.lato, v.lato, v.lato], `voce da ${v.lato}`);
  }
});

test('fino a 32 px il disegno piccolo, dopo il grande', () => {
  assert.deepEqual([16, 24, 32, 48, 64].map(disegnoPer), ['piccolo', 'piccolo', 'piccolo', 'grande', 'grande']);
});

test('rigenerare le icone dai due SVG non cambia niente', () => {
  for (const { nome, misure } of generati) {
    const sul = nome.endsWith('.ico') ? leggiIco(leggi(nome)).map((v) => leggiPng(v.png).pixel) : [leggiPng(leggi(nome)).pixel];
    assert.equal(sul.length, misure.length, nome);
    misure.forEach((m, i) => assert.ok(sul[i].equals(m.pixel), `${nome} a ${m.lato} px non è il disegno dei due SVG: node scripts/rigenera-icone.mjs`));
  }
});

test('il 1024 lascia intorno il margine delle icone di macOS', () => {
  const { pixel } = leggiPng(leggi('icon-1024.png'));
  let x0 = 1024, x1 = -1;
  for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) if (pixel[(y * 1024 + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  assert.ok(x0 >= 100 && x1 <= 923, `disegno fra ${x0} e ${x1}`);
});

test('un SVG con cose che lo strumento non sa disegnare si rifiuta col nome', () => {
  const svg = (dentro) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">${dentro}</svg>`;
  assert.throws(() => leggiSvg(svg('<rect width="10" height="10"/>')), /<rect>/);
  assert.throws(() => leggiSvg(svg('<circle cx="1" cy="1" r="1" opacity="0.5"/>')), /opacity/);
  assert.throws(() => leggiSvg(svg('<path d="M 0 0 A 1 1 0 0 0 5 5" fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round"/>')), /«A»/);
  assert.throws(() => leggiSvg(svg('<path d="M 0 0 L 5 5" fill="none" stroke="#000"/>')), /tondi/);
  assert.equal(leggiSvg(svg('<g transform="rotate(90 48 48)"><circle cx="48" cy="8" r="2" fill="#fff"/></g>')).forme[0].cx, 88);
});
