import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

for (const caso of ['r2 una ricerca chiesta insieme a un\'azione si fa, e la risposta arriva']) test(caso, () => verde(caso));
