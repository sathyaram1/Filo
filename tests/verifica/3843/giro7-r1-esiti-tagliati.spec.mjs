// Verifica #3843, giro 7: negli ultimi esiti delle fusioni ferme ciò che il server ha contato e non nominato si vede.
import { test, expect } from '@playwright/test';
import { righeFusioni } from '../../../scripts/lib/manutentore-fusioni.mjs';

/** Lo stato delle fusioni ferme come lo manda il server, con un esito solo. → la riga di quell'esito */
function rigaDi(esito) {
  const righe = righeFusioni({
    ferme: true,
    app: { ferma: true, pronti: 3, ultimaFusione: null, daMinuti: 70, causa: { codice: 'prove_rosse', riga: 'x' } },
    server: { ferma: false, pronti: 0, ultimaFusione: null },
    testa: null, verdiInFila: 0, aspettanoMainVerde: 0,
    esiti: [{ num: '#3701', minuti: 5, ...esito }],
  });
  return righe.find((r) => r.includes('#3701'));
}

test('r1 ventiquattro file di prova rossi: la riga ne nomina dieci e dice che ce ne sono altri 14', () => {
  const prove = Array.from({ length: 10 }, (_, i) => `tests/unit/p${i}.test.mjs`);
  const riga = rigaDi({ che: 'prove_rosse', prove, altri: 14 });
  expect(riga).toContain('p9.test.mjs');
  expect(riga).toContain('14');
});

test('r1 un conflitto coi soli nomi che il server non dice: la riga dice quanti sono, non tace', () => {
  expect(rigaDi({ che: 'conflitto', altri: 3 })).toMatch(/\b3\b/);
});
