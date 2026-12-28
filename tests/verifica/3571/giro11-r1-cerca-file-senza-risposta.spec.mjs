import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

for (const caso of ['r1 una ricerca di file capita senza modello lascia nel filo cosa ha trovato']) test(caso, () => verde(caso));
