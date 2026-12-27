import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

for (const caso of ['r1 tornando in casa l\'avviso di una risposta non ancora letta resta']) test(caso, () => verde(caso));
