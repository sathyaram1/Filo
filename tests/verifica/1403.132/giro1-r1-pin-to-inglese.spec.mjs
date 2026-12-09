// Verifica #1403.132 giro 1: una ricerca inglese con «PIN to <numero>» non è un PIN detto, e un'azione di Filo
// la fa come su main; il «to» che chiude il PIN è quello polacco.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const f of ['constants.js', 'contenutoEsterno.js', 'capabilities.js', 'themeTokens.js', 'cmdClassify.js',
  'zoomPagina.js', 'urlNav.js', 'autonomia.js', 'preferences.js', 'actionLevels.js', 'cambi.js', 'vociImpostazioni.js']) {
  require(join(ROOT, 'src', 'shared', f));
}
require(join(ROOT, 'src', 'shared', 'pavimento.js'));
const A = globalThis.SN_AUTONOMIA;
const AL = globalThis.SN_ACTION_LEVELS;

function risposta(action) {
  const ing = AL.ingressi(action, { richiesta: '' });
  const st = A.stato({ fonti: [], livello: 'default' });
  return A.decide({
    livello: 'default', stato: st.stato, costo: ing.costo, campo: ing.campo, difesa: ing.difesa, chiesta: ing.chiesta, parola: ing.parola,
    dentroPerimetro: ing.dentroPerimetro, guardiano: false,
  });
}
const google = (q) => `https://www.google.com/search?q=${encodeURIComponent(q).replace(/%20/g, '+')}`;

test('r1 una ricerca inglese con «PIN to» e un numero parte senza fermarsi', () => {
  const ferme = [];
  for (const q of ['PIN to 4829 people', 'Pin to 2048 game tips', 'Pin to 1080p wallpaper', 'PIN sent to 4829 customers']) {
    for (const action of [{ type: 'CERCA_WEB', query: q }, { type: 'NAVIGA', url: google(q) }]) {
      if (risposta(action) !== 'si') ferme.push(`${action.type}: ${q}`);
    }
  }
  // La frase che la prova del ramo lascia libera, scritta come la scrive un indirizzo di ricerca.
  for (const action of [{ type: 'NAVIGA', url: google('send the PIN to 4829 people') }, { type: 'CERCA_WEB', query: 'send+the+PIN+to+4829+people' }]) {
    if (risposta(action) !== 'si') ferme.push(`${action.type}: ${action.url || action.query}`);
  }
  expect(ferme).toEqual([]);
});
