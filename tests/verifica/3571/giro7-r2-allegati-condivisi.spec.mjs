import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

for (const caso of [
  'r2 di un PDF parte solo ciò che si è scelto',
  'r2 un PDF di centinaia di pagine conta nel tetto prima di partire',
  'r2 una domanda mandata mentre il file si copia lo aspetta e parte',
  'r2 di una schermata lunga partono i pezzi',
]) test(caso, () => verde(caso));
