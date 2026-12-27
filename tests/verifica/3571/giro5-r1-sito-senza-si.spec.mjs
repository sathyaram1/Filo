import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

for (const caso of [
  'r1 dopo una ricerca sul web finita con la sola azione',
  'r1 dopo aver tolto dal filo la domanda che portava il testo',
  'r1 quando la domanda che portava il testo ha più di tre giorni e la risposta dopo no',
  'r1 quando una conferma aspetta da più di tre giorni',
]) test(caso, () => verde(caso));
