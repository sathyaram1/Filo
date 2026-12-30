// #3931, giro 2: cosa arriva al modello di una tabella di password. Logica pura: si leggono i due cancelli senza aprire Filo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');
const R = require('../../../src/main/services/correttoreRiservati.js');
const cancelli = (t) => [P.oscura(t), R.richiestaSenzaRiservati({ prima: '', nuovo: t, dopo: '', campo: t, campoDa: 0 }).nuovo];

function via(testo, segreti) {
  for (const fuori of cancelli(testo)) for (const s of segreti) expect.soft(fuori, testo).not.toContain(s);
}
function resta(testo, pezzi) {
  for (const fuori of cancelli(testo)) for (const s of pezzi) expect.soft(fuori, testo).toContain(s);
}

test('r1 dopo una riga vuota, una password col separatore non fa uscire sé stessa e quelle sotto', () => {
  via('utente;password\nmario;hunter22\n\nluca;Tuli!pano;88\nanna;Gatto!77\npaolo;Mela!99', ['hunter22', 'Tuli!pano', 'Gatto!77', 'Mela!99']);
  via('sito;utente;password\na.it;mario;hunter22\n\nb.it;luca\nc.it;anna;Gatto!77', ['hunter22', 'Gatto!77']);
});

test('r1 un titolo o una nota fra le righe non fa uscire le password sotto', () => {
  via('utente,password\nmario,sunflower\n## Ufficio\nluca,bluebird\nanna,tulipano', ['sunflower', 'bluebird', 'tulipano']);
  via('sito;utente;password\na.it;mario;hunter22\n\nCasa\nb.it;luca;sunflower', ['hunter22', 'sunflower']);
  via('utente;password\nmario;hunter22\nCasa\n\nluca;Gatto!77', ['hunter22', 'Gatto!77']);
  via('utente;password\nmario;hunter22\nCasa\nluca;Tuli!pano;88', ['hunter22', 'Tuli!pano']);
});

test('r2 tabella senza barra iniziale: la riga con la prima cella vuota tiene coperta la password', () => {
  via('Utente | Password\n---|---\nmario | hunter22\n | Gatto!77', ['hunter22', 'Gatto!77']);
  via('Utente | Password | Sito\n---|---|---\n | Gatto!77 | b.it\nmario | hunter22 | a.it', ['hunter22', 'Gatto!77']);
});

test('r3 una frase sotto il CSV, o dopo un elenco che finisce con «password», arriva intera', () => {
  resta('utente,password\nmario,hunter22\nanna,gattonero\n\nFammi sapere, grazie.', ['Fammi sapere, grazie.']);
  resta('utente,password\nmario,hunter22\nanna,gattonero\n\nMettili in ordine, poi dimmi quanti sono.', ['poi dimmi quanti sono']);
  resta('Mi servono email, password\ne magari, se ce l\'hai, il codice cliente', ['se ce l\'hai']);
  resta('Cose da fare: banca, password\nChiamare il dentista, comprare il pane, pagare la luce', ['comprare il pane', 'pagare la luce']);
});

test('r4 scheda senza barra iniziale con la password in testa: i nomi degli altri campi restano', () => {
  const t = 'Password | gattonero\n---|---\nUtente | mario\nServer | imap.x.it';
  via(t, ['gattonero']);
  resta(t, ['Utente', 'mario', 'Server']);
});
