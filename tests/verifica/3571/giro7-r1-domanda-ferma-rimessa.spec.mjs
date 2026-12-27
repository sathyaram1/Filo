import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

for (const caso of [
  'r1 continuare una risposta rimessa non tocca le risposte che c\'erano già',
  'r1 continuare una risposta rimessa continua la sua',
  'r1 una domanda che aspettava la rete, rimessa, si può far partire',
  'r1 togliere una domanda non si porta via la risposta di una rimessa',
]) test(caso, () => verde(caso));
