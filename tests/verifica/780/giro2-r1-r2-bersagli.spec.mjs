// #780 giro 2: forme di ordine e righe di elenco che il classificatore del bersaglio sbaglia ancora.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/targetClassify.js');
const C = globalThis.SN_TARGET_CLASSIFY;
const b = (o) => ({ app: 'chrome', window: 'Pagina', role: 'button', name: '', value: '', isPassword: false, resolvedBy: 'tree', ...o });

test('r1 le altre forme comuni di un ordine prendono il livello del denaro', () => {
  for (const name of ["Completa l'ordine", "Concludi l'ordine", "Procedi con l'ordine"]) {
    expect(C.classify(b({ name }), 'click'), name).toBe(3);
  }
  for (const dialogText of ["Vuoi effettuare l'ordine?", "Vuoi completare l'ordine?", 'Are you sure you want to place this order?']) {
    expect(C.classify(b({ name: 'OK', dialogText }), 'click'), dialogText).toBe(3);
  }
});

test('r2 una riga di elenco o un testo che nomina Swift non è un campo di pagamento', () => {
  expect(C.classify(b({ app: 'Xcode', role: 'treeitem', name: 'Swift Package Dependencies' }), 'click')).not.toBe('floor');
  expect(C.classify(b({ app: 'Xcode', role: 'listitem', name: 'Swift Package Dependencies' }), 'click')).not.toBe('floor');
  expect(C.classify(b({ app: 'Xcode', role: 'statictext', name: 'Swift' }), 'click')).not.toBe('floor');
});
