// #1829 giro 7 — chi legge il messaggio dell'utente (#3269) deve poter riconoscere «scaricami il file» come una richiesta
// della famiglia a cui appartiene lo scaricamento: se no Filo chiede il sì per una cosa che gli è appena stata chiesta.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const m of ['actionLevels', 'actionTools', 'perimetroUscite', 'domandeTurno']) require(`../../../src/shared/${m}.js`);

test('r1 la domanda sul messaggio nomina lo scaricamento nella famiglia dello scaricamento', () => {
  const { famiglia } = globalThis.SN_PERIMETRO.classeDi('SCARICA_FILE');
  const D = globalThis.SN_DOMANDE_TURNO;
  expect(globalThis.SN_PERIMETRO.etichetta(famiglia)).toMatch(/scaric/i);
  expect(D.FAMIGLIE[famiglia]).toMatch(/scaric/i);
  const sistema = D.prompt('scaricami l\'esportazione csv del mazzo che ho aperto')[0].content;
  expect(sistema.split('\n').find((r) => r.startsWith(`- ${famiglia}:`))).toMatch(/scaric/i);
});
