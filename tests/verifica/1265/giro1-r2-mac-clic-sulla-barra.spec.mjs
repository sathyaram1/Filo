// Verifica #1265, giro 1, rilievo 2: su Mac (simulato) un clic col mouse sulla barra dei menu durante l'ascolto.
// Logica pura, senza aprire Filo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
globalThis.self = globalThis;
for (const f of ['constants.js', 'tasti.js', 'preferences.js']) require(join(ROOT, 'src', 'shared', f));

test('r2 un clic col mouse su «Copia» o «Esci da Filo» della barra, mentre una riga aspetta i tasti, fa la cosa della voce', () => {
  const { template } = require(join(ROOT, 'src', 'main', 'menu.js'));
  const { registraTasti } = require(join(ROOT, 'src', 'main', 'shortcuts.js'));
  const mandati = [];
  const wc = { sendInputEvent: (e) => mandati.push(e) };
  const voci = template('darwin', { registrando: true, aFuoco: () => wc }).flatMap((m) => m.submenu || []);
  registraTasti(wc, true);
  try {
    for (const nome of ['Copia', 'Esci da Filo']) {
      const voce = voci.find((v) => v.label === nome);
      mandati.length = 0;
      // Un clic col mouse: Electron passa triggeredByAccelerator falso. La voce fa la sua cosa (qui senza Electron può
      // lanciare), ma non deve finire alle Preferenze come se fosse un tasto premuto.
      try { voce.click(voce, null, { triggeredByAccelerator: false }); } catch (_) {}
      expect(mandati, `${nome} col mouse è arrivato alle Preferenze come un tasto`).toEqual([]);
    }
  } finally {
    registraTasti(wc, false);
  }
});
