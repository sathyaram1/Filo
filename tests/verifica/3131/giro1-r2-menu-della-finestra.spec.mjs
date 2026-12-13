// #3131 giro 1 — il secondo giro della prova alla cieca guarda anche i menu della finestra: nel menu Impostazioni
// «Altro» e «Preferenze» hanno tutte e due l'ingranaggio, e la prova deve poterlo dire (punto 3 della richiesta).
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { menuDaProvare } from '../../../scripts/lib/iconeAllaCieca.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
globalThis.self = globalThis;
for (const m of ['i18n', 'icons', 'disposizioneIcone']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const D = globalThis.SN_DISPOSIZIONE_ICONE;

test('r2 il giro dei menu comprende il menu Impostazioni della finestra, con le sue due icone uguali', () => {
  const menu = menuDaProvare({ contesti: D.CONTESTI, verbi: D.VERBI, iconeBarra: D.ICONE, predefinita: D.DEFAULT });
  const impostazioni = menu.find((m) => /impostazioni/i.test(`${m.id} ${m.titolo}`));
  expect(impostazioni, 'il menu Impostazioni fra quelli provati').toBeTruthy();
  expect(impostazioni.icone.filter((k) => k === 'options').length, 'Altro e Preferenze, tutte e due').toBe(2);
});
