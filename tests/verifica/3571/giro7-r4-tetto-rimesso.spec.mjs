import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

for (const caso of ['r4 rimettendo i dati vale il tetto più basso']) test(caso, () => verde(caso));
