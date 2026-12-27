// Giro 2: l'anteprima di una foto condivisa, e quanto pesano davvero i testi lunghi.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r1 una foto con la posizione ha la sua anteprima', () => verde('r1 finita la copia si vede l\'anteprima di una foto con la posizione'));
test('r1 una foto senza posizione ha la sua anteprima', () => verde('r1 finita la copia si vede l\'anteprima di una foto senza posizione'));
test('r1 una foto aperta mentre si copia poi si vede', () => verde('r1 una foto aperta mentre si copia, finita la copia si vede'));
test('r2 una chat esportata sta nel modello', () => verde('r2 una chat esportata di molti anni sta davvero nel modello'));
test('r2 il primo pezzo di una chat più lunga sta nel modello', () => verde('r2 di una chat più lunga anche il primo pezzo sta davvero nel modello'));
test('r2 una tabella di numeri sta nel modello', () => verde('r2 una tabella di numeri sta davvero nel modello'));
