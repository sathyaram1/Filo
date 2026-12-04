// Verifica #2373 giro 1, rilievo 1: chiesto a Filo, il doppio Ctrl deve sapere che R registra lo schermo.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/doppioCtrl.js');
require('../../../src/shared/capabilities.js');

test('r1 il manifesto del doppio Ctrl elenca R fra le lettere di serie e non dice che manca', () => {
  const r = globalThis.SN_DOPPIO_CTRL.AZIONI.find((a) => a.id === 'registra');
  expect(r && r.lettera).toBe('r');
  const voce = globalThis.SN_CAPABILITIES.get('doppio-ctrl');
  const testo = `${voce.desc} ${voce.doesNot}`;
  expect(testo).not.toMatch(/non c.è ancora una lettera per registrare/i);
  expect(voce.desc).toMatch(/\bR (registra|la registrazione)/i);
});
