// #2806 giro 1: una critica non registrata perché GitHub non ha risposto. Il server dice «il tuo commit non c'entra,
// rilancia la stessa consegna»: chi verifica deve leggere UNA cosa da fare, non «rilancia» e «fermati» insieme
// (col «fermati» la critica si perde e il verificatore dopo rifà tutto, come in #2805).

import { test, expect } from '@playwright/test';
import { testoGuasto, serverDownText } from '../../../scripts/dispatch.mjs';

const DAL_SERVER = {
  reason: 'github_unreachable',
  detail: 'GitHub non ha risposto alla lettura dei commit fra la punta 02708a0c3bfb e 485ab9cbe07b (github_403: rate limit): '
    + 'il verdetto non è registrato, e il tuo commit non c\'entra. Rilancia la stessa consegna fra qualche minuto',
};

test('r1 GitHub che non risponde: il testo della critica non registrata dice solo di rilanciare, non di fermarsi', () => {
  const testo = serverDownText(testoGuasto('critica non registrata', DAL_SERVER));
  expect(testo).toMatch(/Rilancia la stessa consegna/);
  expect(testo, 'lo stesso testo dice anche di fermarsi e di non ritentare').not.toMatch(/fermati|non ritentare/i);
  expect(testo, 'un guasto di GitHub detto come canale non raggiungibile').not.toMatch(/CANALE NON RAGGIUNGIBILE/);
});
