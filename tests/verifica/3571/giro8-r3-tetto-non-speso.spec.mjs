import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

for (const caso of [
  'r3 il tetto non si dice speso finché non lo è',
  'r3 la casa non dice speso il tetto mentre le altre domande hanno risposta',
]) test(caso, () => verde(caso));
