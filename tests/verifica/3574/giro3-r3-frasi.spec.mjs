// Giro 3: ciò che si legge sotto una cosa che non si può mandare.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r3 un PDF troppo pesante da solo', () => verde('r3 un PDF troppo pesante da solo dice quanto, e non dà la colpa ad altro'));
test('r3 due PDF che insieme sono troppi', () => verde('r3 due PDF che insieme sono troppi dicono quanto ne prende'));
test('r3 una nota vuota', () => verde('r3 una nota vuota non dà la colpa all\'altra app'));
