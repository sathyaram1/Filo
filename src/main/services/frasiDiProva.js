// Le frasi con cui un lettore appena acceso compila le regole del pavimento e del guardiano prima della domanda vera
// (#2844): le usano il thread del cancello (pavimentoIsolato.js) e il lettore della rilettura (feedbackL0StaticoFiglio.js).
// Prove: tests/unit/frasiDiProva.test.mjs.

'use strict';

// V8 compila un'espressione a parte per i testi a un byte e per quelli a due (una «’» basta): una frase per tipo.
const FRASI = Object.freeze([
  'Il codice del mio telefono è 4829, la password del portale è Mela77 e la carta 4111 1111 1111 1111 scade il 12/27.',
  'Quello del mio pc è 5512 e l’IBAN non c’è: password = hunter22, “pin” 1234, token sk-abc123def456ghi789.',
]);
// Al secondo uso V8 ricompila l'espressione in codice veloce: anche quello va fatto prima.
const GIRI = 2;

function scalda(leggi) {
  for (let i = 0; i < GIRI; i++) for (const s of FRASI) { try { leggi(s); } catch (_) {} }
}

module.exports = { FRASI, GIRI, scalda };
