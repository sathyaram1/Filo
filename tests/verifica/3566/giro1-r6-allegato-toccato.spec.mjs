// Giro 1, rilievo 6: un testo tagliato si tocca per leggerlo intero (pagina di disegno, punto 6); nella barra il tocco
// toglie l'allegato.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r6 toccare un testo allegato e tagliato non lo toglie', () => verde('r6 toccare un testo allegato e tagliato non lo toglie'));
