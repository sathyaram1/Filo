// #2514: le priorità 3 aperte nello stato del manutentore. Restavano ferme giorni senza che nessuno le portasse avanti.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/senzaSessione.mjs';
import * as M from '../../scripts/manutentore.mjs';

// La forma che dà il server (treFerme.elenco in filo-security).
const voce = (numero, campi) => ({ numero, daOre: 240, senzaSessioneDaOre: 100, inLavorazione: false, aspettaOwner: false, ferma: false, ...campi });

test('lo stato elenca le 3 aperte con l’età e dice quali sono ferme; un elenco non letto si dice, mai «nessuna»', () => {
  const t = M.righeStato({ priorita3: { sogliaOre: 6, voci: [
    voce('1918', { ferma: true }), voce('2300', { aspettaOwner: true }), voce('2269', { inLavorazione: true, senzaSessioneDaOre: 0 }),
  ] } }).join('\n');
  assert.match(t, /^Priorità 3 aperte: 3, ferme da più di 6 ore 1\.$/m);
  assert.match(t, /^- #1918, a 3 da 10 giorni: senza una sessione da 4 giorni, FERMA$/m);
  assert.match(t, /^- #2300, .* aspetta già l'owner$/m);
  assert.match(t, /^- #2269, a 3 da 10 giorni: in lavorazione$/m);
  assert.match(M.righeStato({ priorita3: { sogliaOre: 6, voci: [] } }).join('\n'), /^Priorità 3 aperte: nessuna\.$/m);
  assert.match(M.righeStato({ priorita3: { errore: 'coda_non_letta' } }).join('\n'), /^Priorità 3 aperte: – \(non lette: coda_non_letta\)\.$/m);
});
