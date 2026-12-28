import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

for (const caso of ['r1 un tocco svelto su «Apri» non si perde']) test(caso, () => verde(caso));
