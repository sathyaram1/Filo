// Verifica #3798, giro 1, rilievo 3: il consiglio su più domande dal terminale dice, come la conferma di Gestione, il testo
// di partenza dell'opzione che si sta scegliendo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esegui } from '../../../scripts/domanda.mjs';

test('r3: due domande riscritte coi testi scambiati: il comando mostra cosa leggerà chi lavora', async () => {
  const azione = { tipo: 'riprendi', feedbackId: 'f1' };
  const q = (id) => ({
    id, stato: 'aperta', fiducia: 'non_fidato', fiduciaLavoro: 'fidato', smistamento: 'fatto', notePerAgenti: 'L’originale intero.', titolo: 'Dati?', priorita: 'importante',
    opzioni: [{ testo: 'Tieni i dati', pro: 'a', contro: 'b', azione }, { testo: 'Cancella i dati', pro: 'a', contro: 'b', azione }],
    perIlLavoro: { opzioni: [{ testo: 'Cancella tutto' }, { testo: 'Tieni tutto' }] }, consiglio: { opzione: 0, perche: 'x' },
  });
  const out = [];
  const io = {
    chiama: async (d) => (d.op === 'mostra' ? { ok: true, domanda: q(d.id), riferimenti: { f1: { num: '#8', stato: 'design' } } }
      : { ok: true, esiti: d.ids.map((id) => ({ id, ok: true, etichetta: 'Riprendi #8 con questa scelta' })) }),
    credenziale: async () => ({ tipo: 'admin' }), biglietto: async () => '', bigliettoLocale: async () => '', bigliettoLettura: async () => '',
    sporca: async () => '', scrivi: (s) => out.push(String(s)), errore: (s) => out.push(String(s)),
  };
  assert.equal(await esegui(['consiglio', 'D-80', 'D-90'], io), 0, out.join('\n'));
  assert.match(out.join('\n'), /Cancella tutto/, `il comando dice solo: ${out.join(' | ')}`);
});
