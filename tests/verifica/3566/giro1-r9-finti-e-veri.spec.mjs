// Giro 1, rilievo 9: chi prova la sua area con le versioni finte deve vedere quello che vedrà con quelle vere.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

for (const caso of ['r9 la ricerca finta e quella vera danno la stessa cosa', 'r9 due tocchi su Annulla disfano una volta sola anche nel filo finto']) {
  test(caso, () => verde(caso));
}
