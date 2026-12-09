// Verifica #3012.1, giro 1, rilievo 1: i nomi composti in -io, -ma e l'inglese in -y non trovano lo spec nell'altro numero
// (messaggio/messaggi, sistema/sistemi, entry/entries). Logica pura, niente Electron.
import { test, expect } from './../../fixtures/electron.mjs';
import { specsForChangedFiles } from '../../../scripts/finish-local.mjs';

const coppie = [
  ['src/shared/azioniMessaggio.js', 'zz-azioni-messaggi-x', 'singolare in -io, spec al plurale'],
  ['src/shared/archiviChat.js', 'zz-archivio-chat-x', 'plurale in -i, spec al singolare in -io'],
  ['src/shared/comandiSistema.js', 'zz-comandi-sistemi-x', 'singolare in -ma, spec al plurale'],
  ['src/shared/clipboardEntry.js', 'zz-clipboard-entries-x', 'inglese in -y, spec in -ies'],
];

test('r1 un modulo dal nome composto trova lo spec che lo nomina nell’altro numero, anche in -io, -ma e -y', () => {
  const elenco = coppie.map(([, spec]) => `tests/${spec}.spec.mjs`);
  const persi = coppie.filter(([f, spec]) => !specsForChangedFiles([f], elenco).includes(`tests/${spec}`))
    .map(([f, spec, forma]) => `${forma}: ${f} non sceglie ${spec}`);
  expect(persi).toEqual([]);
});
