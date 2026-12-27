// Giro 1, rilievi 1 e 3: ciò che un'altra app condivide arriva nella barra com'è, senza niente in più né in meno.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r1 una pagina condivisa dal browser porta il solo link', () => verde('r1 una pagina condivisa dal browser è il solo link, senza la miniatura'));
test('r3 il titolo di una nota arriva insieme al testo', () => verde('r3 il titolo di una nota condivisa arriva insieme al suo testo'));
