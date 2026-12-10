// Verifica #3069, giro 1: «Aiuto» è diventato «Chiedi a Filo» con la f del logo, ma la stessa azione col suo tasto si
// chiama ancora «Aiuto» altrove (elenco delle scorciatoie, riquadro del doppio Ctrl) e Filo descrive di sé la voce e
// l'icona di prima.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;

test('r6 quello che Filo dice di sé non descrive più l\'icona col punto di domanda né la voce «Aiuto» del tasto destro', () => {
  require('../../../src/shared/capabilities.js');
  const testo = JSON.stringify(globalThis.SN_CAPABILITIES || {});
  expect(testo.length).toBeGreaterThan(1000);
  const frase = (/[^.]*punto di domanda ad Aiuto chiuso[^.]*/.exec(testo) || [''])[0];
  expect(frase, 'la descrizione della barra laterale dice ancora il punto di domanda').toBe('');
  const voce = (/[^.]*voce «Aiuto» del tasto destro[^.]*/.exec(testo) || [''])[0];
  expect(voce, 'dice ancora di cercare la voce «Aiuto» nel tasto destro').toBe('');
});

test('r6 la combinazione di tasti e il doppio Ctrl chiamano l\'azione «Chiedi a Filo», come il tasto destro e la barra', () => {
  require('../../../src/shared/tasti.js');
  require('../../../src/shared/doppioCtrl.js');
  const tasto = globalThis.SN_TASTI.AZIONI_FILO.find((a) => a.id === 'open-help-sidebar');
  expect(tasto.nome, 'nell\'elenco delle scorciatoie').toBe('Chiedi a Filo');
  const doppio = globalThis.SN_DOPPIO_CTRL.AZIONI.find((a) => a.id === 'aiuto');
  expect(doppio.titolo, 'nel riquadro del doppio Ctrl').toBe('Chiedi a Filo');
});
