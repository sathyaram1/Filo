// Giro 3: i PDF protetti che si aprono senza password. Quello vecchio è già verde: è il confronto.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r6 protetto alla maniera vecchia', () => verde('r6 un PDF protetto alla maniera vecchia si tiene ridisegnato'));
test('r6 protetto alla maniera moderna', () => verde('r6 un PDF protetto alla maniera moderna si tiene ridisegnato'));
