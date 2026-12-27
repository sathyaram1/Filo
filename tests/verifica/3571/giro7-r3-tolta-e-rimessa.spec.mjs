import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

for (const caso of [
  'r3 una domanda in attesa, tolta e rimessa a rete tornata, parte',
  'r3 una domanda in corso, tolta e rimessa, non resta ad aspettare una rete che c\'è',
  'r4 il tetto di spesa rientra solo se abbassa quello di qui',
  'r4 rimettendo i dati vale il tetto più basso',
  'r5 una risposta rimessa resta della sua domanda',
]) test(caso, () => verde(caso));
