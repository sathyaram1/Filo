// Giro 3: i file di testo il cui tipo non comincia per «text/».

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r5 Filo compare per i file di testo che non si chiamano text', () => verde('r5 Filo compare per i file di testo che non si chiamano text'));
