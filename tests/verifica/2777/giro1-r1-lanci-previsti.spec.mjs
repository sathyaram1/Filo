// Verifica #2777 giro 1, rilievo 1: la stima stampata prima di partire dice quanti lanci servono al più, e deve
// bastare anche al caso della segnalazione (334 spec, mezzo minuto l'uno, unit al loro tetto di 8 minuti).
import { test, expect } from '@playwright/test';
import { apriTetto, SPEC_PER_LOTTO, SECONDI_PER_SPEC, MINUTI_UNIT } from '../../../scripts/lib/tetto-controlli.mjs';
import { stimaDurataControlli } from '../../../scripts/finish-local.mjs';

function lanciAlCasoPeggiore(nSpec, tettoMin) {
  let resto = nSpec;
  let lanci = 0;
  while (resto > 0 && lanci < 50) {
    lanci += 1;
    let min = MINUTI_UNIT[1];
    const tetto = apriTetto(tettoMin, { inizio: 0, ora: () => min * 60000 });
    let corsi = 0;
    while (corsi < resto) {
      const n = Math.min(SPEC_PER_LOTTO, resto - corsi);
      if (!tetto.cePosto(n)) break;
      tetto.lottoCorso();
      min += (n * SECONDI_PER_SPEC[1]) / 60;
      corsi += n;
    }
    resto -= corsi;
  }
  return lanci;
}

test('r1 con 334 spec la stima promette almeno i lanci che servono davvero', () => {
  const stima = stimaDurataControlli(334, 100);
  const veri = lanciAlCasoPeggiore(334, 100);
  expect(stima.testo).toContain(`fino a ${veri} lanci`);
  expect(stima.lanci).toBeGreaterThanOrEqual(veri);
});

test('r1 per ogni ramo da 1 a 600 spec la stima non promette meno lanci di quelli che servono', () => {
  const sbagliati = [];
  for (let n = 1; n <= 600; n += 1) {
    const veri = lanciAlCasoPeggiore(n, 100);
    if (stimaDurataControlli(n, 100).lanci < veri) sbagliati.push(`${n} spec: stimati ${stimaDurataControlli(n, 100).lanci}, servono ${veri}`);
  }
  expect(sbagliati.slice(0, 5)).toEqual([]);
});
