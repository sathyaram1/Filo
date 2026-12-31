// Il ramo di un worker si legge per intero anche quando il codice del feedback ha i trattini (quelli mandati dall'app).
import { test, expect } from '@playwright/test';
import { rigaErrore } from '../../../scripts/lib/righe-rapporto.mjs';

test('r3 un push respinto dice il ramo anche quando il feedback ha il codice coi trattini', () => {
  const ramo = 'worker/645c0442-933d-4bed-ab19-a2e26ffbf2a6-20261217T212623Z';
  expect(rigaErrore(`Exit code 1\nTo https://github.com/x/y\n ! [rejected]        ${ramo} (fetch first)`)).toContain(ramo);
});
