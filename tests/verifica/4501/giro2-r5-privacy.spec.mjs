// Nella pagina della privacy «Il guardiano» è un punto dell'elenco, non la coda di quello della chat.
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

test('r5 «Il guardiano» è un punto a sé nella pagina della privacy', () => {
  const html = readFileSync(join(process.cwd(), 'site/transparency/privacy-completa.html'), 'utf8');
  expect(html).toContain('Il guardiano.');
  expect(html, 'la voce è in coda a un\'altra').toMatch(/<li>\s*(<p>)?\s*<strong>Il guardiano\./);
});
