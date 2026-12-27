// Giro 1, rilievo 10: annullare una parola aggiunta di notte da Filo non toglie la stessa parola insegnata dall'utente.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r10 la parola dell\'utente resta', () => verde('r10 annullare la parola del modello lascia quella insegnata dall\'utente'));
