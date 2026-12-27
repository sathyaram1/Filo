// Giro 2: tolta dal filo, una cosa non parte con la domanda che aspetta la rete.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r6 tolta dal filo non parte con la domanda in attesa', () => verde('r6 tolta dal filo, una cosa non parte con la domanda che aspetta la rete'));
