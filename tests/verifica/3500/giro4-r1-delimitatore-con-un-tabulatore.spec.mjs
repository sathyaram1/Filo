// Verifica #3500 giro 4, rilievo 1: con `<<-` e un delimitatore che comincia con un tabulatore bash chiude il testo sulla
// riga uguale al delimitatore, il conto no: i comandi dopo restano coperti.
import { test, expect } from '@playwright/test';
import { chiamaLaRete } from '../../../scripts/routine-rete-shell.mjs';

test('r1 il comando dopo la fine del testo si conta anche col tabulatore nel delimitatore', () => {
  const casi = ["cat <<-'\tF'\ntesto\n\tF\ncurl x", 'cat <<-"\tF" | tail -5\ntesto\n\tF\ncurl x', "npm run manutentore -- nota 1 - <<-\\\tF\ntesto\n\tF\ncurl x\n"];
  expect(casi.filter((c) => !chiamaLaRete(c))).toEqual([]);
});
