// Il controllo sulle promesse del redattore: un punto vero passa, una promessa detta nell'ordine più comune no.
import { test, expect } from '@playwright/test';
import '../../../src/shared/capabilities.js';
import { controllaNovita } from '../../../scripts/redattore.mjs';

const blocco = { version: '0.4.9', features: ['Allegare documenti Word in chat'], fixes: [] };
const esito = (testo) => controllaNovita({ versione: '0.4.9', punti: [{ testo, da: [1], capacita: 'chat-archive-recall' }] }, { blocco });

for (const testo of [
  'Puoi confrontare due versioni dopo una modifica.',
  'Filo installa gli aggiornamenti dopo la chiusura.',
  'Puoi tornare alla versione successiva di un documento.',
]) {
  test(`r1 un punto vero si consegna: ${testo}`, () => {
    expect(esito(testo)).toMatchObject({ ok: true });
  });
}

for (const testo of [
  'Word in chat. E il supporto per i PDF arriva la settimana prossima.',
  'Word in chat. E il supporto per i PDF arriva il mese prossimo.',
]) {
  test(`r1 una promessa si rifiuta: ${testo}`, () => {
    expect(esito(testo).ok).toBe(false);
  });
}
