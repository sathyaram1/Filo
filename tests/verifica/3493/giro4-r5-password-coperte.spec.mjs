// I puntini coprono la password del Wi-Fi e lasciano leggere il codice che una password la nomina soltanto.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const { trova } = createRequire(import.meta.url)('../../../src/shared/segretiFile.js');
const coperti = (t) => trova(t).map((s) => t.slice(s.da, s.a));

test('r5 la password del Wi-Fi di un file di rete è coperta', () => {
  expect(coperti('network={\n  ssid="CasaMia"\n  psk="zqx99abcdef"\n}\n').join(' ')).toContain('zqx99abcdef');
});

test('r5 il codice che legge una password non è coperto', () => {
  expect(coperti('<?php\n$password = $_POST[\'password\'];\n')).toEqual([]);
  expect(coperti('<form>\n<input type="password" name="pw">\n</form>\n')).toEqual([]);
});
