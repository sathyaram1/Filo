// #2508 giro 3, rilievo 1: il riquadro del controllo di sicurezza non richiesto (o da fare) ripete sotto le righe
// Esito e Perché la stessa frase, quando non ci sono file da elencare: un testo che non dice niente di nuovo.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const m of ['feedbackStatus.js', 'domande.js', 'manageReview.js']) createRequire(import.meta.url)(join(ROOT, 'src', 'shared', m));
const MR = globalThis.SN_MANAGE_REVIEW;

// I livelli come li scrive il server senza file di zone: il testo è la frase del perché (controlloSicurezza.testoDi).
const CASI = [
  { nome: 'non richiesto', l4: { esito: 'non_richiesto', by: 'regola', perche: 'fidato_fuori_zone', sha: 'a1b2c3d4'.repeat(5), at: '2026-11-14T19:00:00Z', testo: 'Controllo di sicurezza non richiesto: lavoro fidato che non tocca zone delicate.' } },
  { nome: 'da fare', l4: { esito: '', by: 'regola', perche: 'fiducia_persa', at: '2026-12-17T10:00:00Z', testo: 'Controllo di sicurezza richiesto: il lavoro ha perso la fiducia dopo la verifica.' } },
  { nome: 'da fare, non fidato', l4: { esito: '', by: 'regola', perche: 'non_fidato', at: '2026-12-17T10:00:00Z', testo: 'Controllo di sicurezza richiesto: il feedback non è fidato.' } },
];

for (const c of CASI) {
  test(`r1 ${c.nome}: il testo sotto le righe non ripete il perché`, () => {
    const p = MR.livelloL4({ livelli: { l4: c.l4 } }).pannello;
    const perche = (p.righe.find((r) => r.etichetta === 'Perché') || {}).valore;
    expect(perche, 'la riga Perché c’è').toBeTruthy();
    expect(String(p.testo || '').toLowerCase()).not.toContain(perche.toLowerCase());
  });
}
