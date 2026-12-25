// Verifica #2542.1, giro 2: cosa legge l'agente che gestisce le parole dell'owner, quando con loro c'è un'opzione.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const RUOLO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'routines', 'roles', 'risposta.md');

test('r2 un’opzione che affida il caso a un agente non ha fatto ripartire niente: il ruolo lo dice, e quel caso resta suo', () => {
  const testo = fs.readFileSync(RUOLO, 'utf8').replace(/\s+/g, ' ');
  const punto = /Con `proposta`.*?- `assorbite`:/.exec(testo);
  expect(punto, 'il punto del ruolo che parla della proposta').not.toBeNull();
  expect(punto[0], 'distingue l’opzione che riprende un lavoro da quella che affida il caso a lui').toMatch(/`compito`|affida[^.;]{0,40}\b(a te|agente)\b/);
});
