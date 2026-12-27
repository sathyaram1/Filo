// Giro 3: quanto dura la lettura di un PDF rovinato. L'ultimo caso è già verde: è il confronto.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r4 molti flussi senza fine', () => verde('r4 un PDF rovinato con molti flussi senza fine si legge presto'));
test('r4 molte stringhe aperte', () => verde('r4 un PDF rovinato con molte stringhe aperte non riempie la memoria'));
test('r4 oggetti giusti', () => verde('r4 un PDF con l\'indice rovinato e gli oggetti giusti si legge presto'));
