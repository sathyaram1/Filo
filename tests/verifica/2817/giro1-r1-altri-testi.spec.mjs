// Verifica #2817 giro 1: fuori dalla famiglia dell'accesso ai siti restano testi fissi che danno il maschile
// all'utente (la pagina della privacy, le descrizioni di cosa sa fare Filo).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const require = createRequire(import.meta.url);
const AL_MASCHILE = /\b(?:[Ss]ei|[Ee]ri|[Ss]arai|[Rr]esti)\s+(?:[a-zàèéìòù]+(?:at|it|ut)o|libero|solo|sicuro|pronto)\b|\bda (?:loggat|sloggat)o\b/;
const senzaCitate = (t) => String(t || '').replace(/«[^»]*»/g, '«»');

test('r1 le descrizioni di cosa sa fare Filo non danno il maschile all\'utente', () => {
  require(join(ROOT, 'src', 'shared', 'capabilities.js'));
  const sbagliati = [];
  for (const c of globalThis.SN_CAPABILITIES.all()) {
    for (const p of ['title', 'desc', 'invoke', 'doesNot']) {
      const m = senzaCitate(c[p]).match(AL_MASCHILE);
      if (m) sbagliati.push(`${c.id}.${p}: «${m[0]}»`);
    }
  }
  expect(sbagliati).toEqual([]);
});

test('r1 la pagina della privacy non dà il maschile all\'utente', () => {
  const righe = readFileSync(join(ROOT, 'transparency', 'privacy-completa.md'), 'utf8').split('\n');
  const sbagliate = righe.map((r) => senzaCitate(r).match(AL_MASCHILE)).filter(Boolean).map((m) => m[0]);
  expect(sbagliate).toEqual([]);
});
