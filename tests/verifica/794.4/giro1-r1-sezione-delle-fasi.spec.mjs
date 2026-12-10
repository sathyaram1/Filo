// Giro 1, rilievo 1: la sezione delle fasi di un cambio di codice dice ancora, con altre parole, quello che la
// segnalazione chiedeva di togliere dal documento a cui rimanda il testo di chi verifica. Non apre Filo.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const sezione = (titolo) => {
  const t = readFileSync(join(ROOT, 'SPEC-DOMANDE.md'), 'utf8').replace(/\r\n/g, '\n');
  const i = t.indexOf(titolo);
  if (i < 0) throw new Error(`sezione assente: ${titolo}`);
  const resto = t.slice(i + titolo.length);
  const fine = resto.search(/\n#{2,3} /);
  return fine < 0 ? resto : resto.slice(0, fine);
};

test('r1 la sezione delle fasi non lega una correzione interrotta al rifacimento della verifica', () => {
  expect(sezione('### 6.2').replace(/\s+/g, ' ')).not.toMatch(/correzion[^.]*rifare la verifica/i);
});
