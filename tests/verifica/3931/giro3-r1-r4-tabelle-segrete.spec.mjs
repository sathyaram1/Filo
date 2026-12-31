// #3931, giro 3: cosa arriva al modello di una tabella di password. Logica pura: si leggono i due cancelli senza aprire Filo.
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

test('r1 dopo una riga vuota o un titolo, una riga con una cella in più non fa uscire le password sotto', () => {
  via('utente;password\nmario;hunter22\n\nluca;tulipano;vecchia\nanna;Gatto!77\npaolo;Mela!99', ['hunter22', 'tulipano', 'Gatto!77', 'Mela!99']);
  via('sito,utente,password\na.it,mario,sunflower\n## Ufficio\nb.it,luca,tulipano,vecchia\nc.it,anna,Gatto!77', ['sunflower', 'tulipano', 'Gatto!77']);
  via('utente;password\nmario;hunter22\n\nRossi; Luca;tulipano\nanna;Gatto!77', ['hunter22', 'tulipano', 'Gatto!77']);
  via('| Utente | Password |\n|---|---|\n| mario | sunflower |\n\n| luca | tulipano | vecchia |\n| anna | Gatto!77 |', ['sunflower', 'tulipano', 'Gatto!77']);
});

test('r2 una password che contiene le virgolette, scritte doppie nel CSV, non esce', () => {
  via('name,url,username,password\nGmail,https://mail.google.com,mario@x.it,"kP7""xQ!2vR9"\nGitHub,https://github.com,mrossi,Zt5$wLm8', ['kP7', 'xQ!2vR9', 'Zt5$wLm8']);
  via('utente;password\nmario;"kP7""xQ!2vR9"\nanna;"Zt5""$wLm8"', ['kP7', 'xQ!2vR9', 'Zt5', '$wLm8']);
});

test('r3 un elenco con le virgole che nomina la password, e la richiesta sotto il CSV, arrivano interi', () => {
  resta('Cosa non va:\n- credenziali: password, PIN, chiavi;\n- documento: numeri di documenti, codice fiscale, carte di pagamento, IBAN;', ['documento: numeri di documenti, codice fiscale, carte di pagamento, IBAN']);
  resta('Cambia queste cose: nome, password, foto.\nLa riunione è alle 15,30 in sala 2, porta il portatile, grazie.', ['porta il portatile, grazie']);
  resta('utente,password\nmario,hunter22\nanna,Gatto!77\nCiao Filo, mi riordini queste righe per nome?', ['mi riordini queste righe per nome?']);
});

test('r4 sotto «Le mie credenziali» la prima riga del CSV perde solo la password', () => {
  const t = 'Le mie credenziali:\n\nsito;utente;password\na.it;mario;hunter22\nb.it;anna;Gatto!77';
  via(t, ['hunter22', 'Gatto!77']);
  resta(t, ['a.it;mario;', 'b.it;anna;']);
});
