// Giro 2: quanto pesano davvero i testi lunghi.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r2 una chat esportata sta nel modello', () => verde('r2 una chat esportata di molti anni sta davvero nel modello'));
test('r2 il primo pezzo di una chat più lunga sta nel modello', () => verde('r2 di una chat più lunga anche il primo pezzo sta davvero nel modello'));
test('r2 una tabella di numeri sta nel modello', () => verde('r2 una tabella di numeri sta davvero nel modello'));
