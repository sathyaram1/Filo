import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

for (const caso of ['r2 dopo una ricerca di file la conferma non parla di un testo scritto da altri']) test(caso, () => verde(caso));
