// Verifica #1696, giro 1, rilievo 2: nel manifesto delle capacità l'installazione in silenzio alla chiusura (Windows)
// resta una voce delle Preferenze, non la coda della frase da dire a Filo per annullare.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

test('r2 manifesto: «non installare l’aggiornamento» non si porta dietro l’opzione di Windows delle Preferenze', () => {
  const testo = readFileSync(resolve(process.cwd(), 'src/shared/capabilities.js'), 'utf8');
  const riga = testo.split('\n').find((r) => r.includes('Preferenze → Impostazioni avanzate → Aggiornamenti'));
  expect(riga).toBeTruthy();
  expect(riga).toContain('non installare l’aggiornamento');
  expect(riga).not.toMatch(/non installare l’aggiornamento»\s*e, su Windows/);
  expect(riga).toMatch(/con conferma\)[^.]*e, su Windows, l’installazione in silenzio/);
});
