import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const P = require('../../../src/shared/pavimento.js');
const R = require('../../../src/main/services/correttoreRiservati.js');
const S = P.SEGNAPOSTO;
const alCorrettore = (campo) => R.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;
const via = (testo, ...valori) => {
  for (const [dove, fuori] of [['modello', P.oscura(testo)], ['correttore', alCorrettore(testo)]]) {
    for (const v of valori) expect(fuori, `${dove}: ${testo}`).not.toContain(v);
    expect(fuori, `${dove}: ${testo}`).toContain(S);
  }
};

test('r1 una scheda con la password nella prima riga la copre, qualunque campo venga dopo', () => {
  for (const v of ['gattonero', 'Tulipano', 'Mela Verde 77', '4821']) {
    for (const sotto of ['| Router | TP-Link |', '| Utente | mario |\n| Modello | Archer |', '| Scadenza | 12/03/2027 |', '| Codice cliente | 88123 |']) {
      via(`| Password | ${v} |\n|---|---|\n${sotto}`, v);
    }
  }
  via('Password | gattonero\n---|---\nRouter | TP-Link', 'gattonero');
  via('| Utente | mario | Password | gattonero |\n|---|---|---|---|\n| Rete | Casa | Piano | Pro |', 'gattonero');
});

test('r2 una riga con una cella in più non lascia uscire la sua password né quelle delle righe sotto', () => {
  via('utente,password\nmario,hunter22\nluca,Tuli!pano,88\nanna,Gatto!77', 'hunter22', 'Tuli!pano', 'Gatto!77');
  via('utente;password\nmario;hunter22\nluca;Rosso;Verde99\nanna;Gatto!77', 'hunter22', 'Verde99', 'Gatto!77');
  via('utente,password\nmario,hunter22\nBianchi, Luca,hunter99\nanna,Gatto!77', 'hunter22', 'hunter99', 'Gatto!77');
  via('sito;utente;password\ngmail;mario;hunter22\nnetflix;luca;Tuli;pano!88\nx;anna;Gatto!77', 'pano!88', 'Gatto!77');
});

test('r3 la colonna si riconosce anche col nome fra apici inversi o con un\'emoji davanti', () => {
  via('| `Password` | Utente |\n|---|---|\n| Nyckel!2024 | mario |', 'Nyckel!2024');
  via('Utente | `password`\n---|---\nmario | Nyckel!2024', 'Nyckel!2024');
  via('| 🔑 Password | 👤 Utente |\n|---|---|\n| Nyckel!2024 | mario |', 'Nyckel!2024');
  via('👤 Utente | 🔑 Password\n---|---\nmario | Nyckel!2024', 'Nyckel!2024');
});

test('r4 di un CSV si copre la cella, non la riga intera né il nome della colonna accanto', () => {
  for (const [t, atteso] of [
    ['password,utente,note\nhunter22,mario.rossi,ok', `password,utente,note\n${S},mario.rossi,ok`],
    ['utente;password\nmario;gattonero', `utente;password\nmario;${S}`],
    ['utente;password;\nmario.rossi;hunter22;\nluca.bianchi;gattonero;', `utente;password;\nmario.rossi;${S};\nluca.bianchi;${S};`],
  ]) expect(P.oscura(t)).toBe(atteso);
  for (const [t, atteso] of [
    ['password;utente\nhunter22;mario.rossi', `password;utente\n${S};mario.rossi`],
    ['| Password | Utente |\r\n|---|---|\r\n| Nyckel!2024 | mario |\r\n', `| Password | Utente |\r\n|---|---|\r\n| ${S} | mario |\r\n`],
  ]) expect(alCorrettore(t)).toBe(atteso);
});

test('r5 dopo una riga vuota l\'intestazione di un\'altra tabella e una frase restano', () => {
  const t = 'utente;password\nmario.rossi;hunter22\n\nnome;ruolo\nanna;capo\n';
  expect(P.oscura(t)).toContain('nome;ruolo');
  expect(P.oscura('utente,password\nmario.rossi,hunter22\n\nGrazie, ci vediamo domani\n')).toContain('ci vediamo domani');
});
