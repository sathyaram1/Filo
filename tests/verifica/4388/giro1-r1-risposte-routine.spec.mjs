// #4388 giro 1, r1: una sessione sul PC che legge le risposte di fine sessione di una routine legge anche ciò che quella
// ha scritto dopo un feedback di un utente. Il server deve saperlo, o ciò che la sessione apre dopo nasce fidato.

import { test, expect } from '@playwright/test';
import { leggiRisposte } from '../../../scripts/routine-domanda.mjs';

test('r1: le risposte scritte lavorando il feedback di un utente dicono al server di quale feedback', async () => {
  const dichiarate = [];
  await leggiRisposte(5, {
    chiama: async () => ({
      orchestrator: [],
      workers: [{ slug: 'r1', role: 'new-work', num: '#9', feedbackId: 'u1', branch: '', createdAtMs: 1, releasedAtMs: 2, closing: { question: 'x', answer: 'y', answered: true, askedAtMs: 1, answeredAtMs: 2 } }],
    }),
    sporca: async (cosa, motivi, opts = {}) => { dichiarate.push(opts); return ''; },
    riserva: async () => '',
    errore: () => {},
  });
  const nominati = dichiarate.flatMap((o) => (o.letti || []).map((x) => x.id).concat((o.radici || []).map((r) => String(r).replace(/^feedback:/, ''))));
  expect(nominati).toContain('u1');
});
