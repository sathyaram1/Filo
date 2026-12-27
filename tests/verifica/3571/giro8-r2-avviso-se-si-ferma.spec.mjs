import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

for (const caso of [
  'r2 chi è uscito sa che la risposta non è arrivata',
  'r2 chi è uscito sa che la risposta si è fermata a metà',
]) test(caso, () => verde(caso));
