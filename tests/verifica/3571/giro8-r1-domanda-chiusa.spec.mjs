import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

for (const caso of [
  'r1 una domanda fermata prima delle parole non torna come richiesta da fare',
  'r1 tolta la risposta in arrivo la domanda non torna come richiesta da fare',
  'r1 tolta la riga di un\'azione fatta la domanda non torna come richiesta da fare',
  'r1 tolta una risposta finita la domanda non torna come richiesta da fare',
]) test(caso, () => verde(caso));
