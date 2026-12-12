// #1261 giro 1, rilievo 1: la sentinella dei numeri scritti a mano non vede un toFixed mostrato all'utente quando la
// riga contiene anche un parseFloat, un setAttribute (titolo, aria-label) o uno stile.
import { test, expect } from '@playwright/test';
import { scrittiAMano } from '../../unit/numeriAMano.test.mjs';

const VISTI = [
  'el.textContent = `${parseFloat((b / 1048576).toFixed(1))} MB`;',
  "el.setAttribute('title', `Costo ${c.toFixed(4)} €`);",
  "el.setAttribute('aria-label', `${(b / 1048576).toFixed(1)} MB`);",
  'box.innerHTML = `<i style="width:${p.toFixed(1)}%"></i> ${eur.toFixed(2)} €`;',
];

for (const riga of VISTI) {
  test(`r1 la sentinella segnala: ${riga.slice(0, 60)}`, () => {
    expect(scrittiAMano(riga).length).toBeGreaterThan(0);
  });
}
