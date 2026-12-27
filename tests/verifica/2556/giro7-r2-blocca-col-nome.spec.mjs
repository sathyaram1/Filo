// #2556 giro 7: «blocca Condividi» chiesto a Filo. L'icona c'è nel tasto destro: si blocca, o Filo riceve l'elenco di
// quelle fra cui scegliere, come per «Copia». Non che «non sta nel tasto destro».
import { test, expect } from '../../fixtures/electron.mjs';

test('r2 bloccare a parole un\'icona che sta sia nella barra sia nel tasto destro', async ({ app }) => {
  for (const [icona, id] of [['Condividi', 'link:share'], ['Traduci', 'testo:translate'], ['Trascrivi', 'immagine:transcribe']]) {
    const r = await app.evaluate((_e, a) => globalThis.__filoHandlers.executeFiloAction(a, { confirmed: true }), { type: 'SPOSTA_ICONA', icona, dove: 'blocca' });
    const elenco = String(r.output?.icone || '');
    expect.soft(r.executed || elenco.includes(id), `${icona}: ${r.output?.motivo || ''}`).toBe(true);
  }
});
