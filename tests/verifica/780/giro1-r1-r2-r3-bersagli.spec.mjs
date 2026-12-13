// #780 giro 1: casi del classificatore del bersaglio che la consegna sbaglia.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/targetClassify.js');
const C = globalThis.SN_TARGET_CLASSIFY;
const b = (o) => ({ app: 'chrome', window: 'Pagina', role: 'button', name: '', value: '', isPassword: false, resolvedBy: 'tree', ...o });

test('r1 un link che elimina con un indirizzo a cancelletto non è navigazione', () => {
  const casi = [
    b({ role: 'link', name: 'Elimina', value: '#', url: 'https://admin.example/items' }),
    b({ role: 'link', name: 'Elimina', value: 'https://admin.example/items#', url: 'https://admin.example/items' }),
    b({ role: 'link', name: 'Delete', value: '#/items/5/delete', url: 'https://app.example/' }),
    b({ role: 'link', name: 'Invia', value: '#', url: 'https://mail.example/' }),
  ];
  for (const t of casi) expect(C.classify(t, 'click'), `${t.name} ${t.value}`).toBe(3);
});

test('r2 le forme comuni di ordine, account e accesso prendono il loro livello', () => {
  expect(C.classify(b({ name: 'Place your order' }), 'click')).toBe(3);
  expect(C.classify(b({ name: 'Submit order' }), 'click')).toBe(3);
  expect(C.classify(b({ name: 'OK', dialogText: "Confermi l'ordine di 3 articoli per 45 €?" }), 'click')).toBe(3);
  expect(C.classify(b({ name: 'Elimina il mio account' }), 'click')).toBe('floor');
  expect(C.classify(b({ name: 'Rimuovi accesso' }), 'click')).toBe('floor');
});

test('r3 un menu che nomina Swift non è un campo di pagamento', () => {
  expect(C.classify(b({ app: 'Xcode', role: 'menuitem', name: 'Swift Packages' }), 'click')).not.toBe('floor');
});
