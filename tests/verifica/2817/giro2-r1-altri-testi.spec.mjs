// Verifica #2817 giro 2: restano testi fissi che danno il maschile all'utente, fuori dalla regola della sentinella
// (la descrizione della modalità cookie Automatico, la riga della chat mentre Filo legge le impostazioni).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const require = createRequire(import.meta.url);
const AL_MASCHILE = /\b(?:[Ss]ei|[Ee]ri|[Ss]arai|[Rr]esti|essere)\s+(?:[a-zàèéìòù]+(?:at|it|ut)o)\b/;
const senzaCitate = (t) => String(t || '').replace(/«[^»]*»/g, '«»');

test('r1 la descrizione della modalità cookie Automatico non dà il maschile all\'utente', () => {
  require(join(ROOT, 'src', 'shared', 'i18n.js'));
  const t = senzaCitate(globalThis.SN_I18N.STRINGS.options_cookies_mode_default_desc);
  expect(t.length).toBeGreaterThan(50);
  expect(t.match(AL_MASCHILE)?.[0] ?? null).toBeNull();
});

test('r1 la riga della chat mentre Filo legge le impostazioni non dà il maschile all\'utente', () => {
  const home = readFileSync(join(ROOT, 'src', 'pages', 'dashboard', 'dashboard.js'), 'utf8');
  const riga = home.match(/LEGGI_IMPOSTAZIONI:\s*'([^']+)'/);
  expect(riga).not.toBeNull();
  expect(riga[1].match(AL_MASCHILE)?.[0] ?? null).toBeNull();
});
