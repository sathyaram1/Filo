// Giro 2: un RTF rovinato, o fatto apposta, non tiene occupato il telefono.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r4 un RTF rovinato si legge in un attimo', () => verde('r4 un RTF rovinato si legge in un attimo'));
