// Link e immagini comuni in un file di istruzioni si leggono e portano dove dicono.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const { render } = createRequire(import.meta.url)('../../../src/shared/markdownFile.js');
const html = (t) => { const h = render(t); return typeof h === 'string' ? h : h.html; };

test('r4 un indirizzo con le parentesi resta intero', () => {
  expect(html('[Roma](https://it.wikipedia.org/wiki/Roma_(film)) fine')).toContain('Roma_(film)');
  expect(html('[Roma](https://it.wikipedia.org/wiki/Roma_(film)) fine')).not.toMatch(/<\/a>\)/);
});

test('r4 un link a un file con gli spazi nel nome è un link', () => {
  expect(html('[misure](<le mie misure.csv>)')).toMatch(/<a [^>]*>misure<\/a>/);
});

test('r4 un link per riferimento è un link', () => {
  expect(html('Leggi la [guida][1].\n\n[1]: https://example.com/guida\n')).toMatch(/<a [^>]*>guida<\/a>/);
});
