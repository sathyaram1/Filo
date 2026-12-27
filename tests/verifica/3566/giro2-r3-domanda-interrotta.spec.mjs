// Giro 2, rilievo 3: una domanda di Android interrotta e finita con un no non lascia acceso il componente.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r3 girato lo schermo durante la domanda, dopo un no l\'ascolto è spento', () => verde('r3 girato lo schermo durante la domanda, dopo un no il componente è spento'));
