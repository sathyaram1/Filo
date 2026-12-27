// Giro 2: l'anteprima di una foto condivisa. Il primo caso, con la posizione, è già verde: è il confronto.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r1 una foto con la posizione ha la sua anteprima', () => verde('r1 finita la copia si vede l\'anteprima di una foto con la posizione'));
test('r1 una foto senza posizione ha la sua anteprima', () => verde('r1 finita la copia si vede l\'anteprima di una foto senza posizione'));
