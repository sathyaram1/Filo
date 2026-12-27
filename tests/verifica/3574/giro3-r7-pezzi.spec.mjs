// Giro 3: i pezzi di una copia che non serve più. Il caso Kotlin sta in giro3-r6-protetto-moderno.kt.

import { test } from '@playwright/test';
import { pronto, verde } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(20 * 60_000);

test('r7 all\'avvio spariscono anche i pezzi', () => verde('r7 all\'avvio, con una copia che non serve più, spariscono anche i suoi pezzi'));
