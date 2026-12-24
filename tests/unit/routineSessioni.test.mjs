// Unit test di src/shared/routineSessioni.js (SN_ROUTINE_SESSIONI): le regole
// su quante sessioni delle routine partono insieme, da quale account e quali
// account sono esclusi. Le applicano sia la pagina di gestione sia il main.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/feedbackTransitions.js');
require('../../src/shared/routineSessioni.js');
const RS = globalThis.SN_ROUTINE_SESSIONI;
const A = globalThis.SN_CONST.AUTOMATION;
// La fila alla partenza (#3033): spenta, 200, gli esclusi di SPEC-FILA § 2.4, 12 ore; il giro di lettura (#3042).
const FILA = {
  filaAccesa: false, filaTetto: 200,
  filaEsclusi: ['src/shared/patchNotes.js', 'src/shared/capabilities.js', 'src/shared/constants.js', 'src/shared/messages.js', 'PATTERNS.md', 'tests/verifica/'],
  filaSogliaIncagliatoOre: 12,
  filaMinimo: 150, giroQuanti: 50, giroMaxFila: 20, giroControlloDopoGiorni: 30,
};

test('l\'intervallo delle sessioni è suo, non quello dei bilanci', () => {
  assert.equal(A.MAX_SESSIONS_MIN, 1, 'zero sarebbe un interruttore master di nascosto');
  assert.equal(A.MAX_SESSIONS_MAX, 40);
  assert.equal(A.MAX_SESSIONS_DEFAULT, 20, 'lo stesso del server (policy.MAX_SESSIONS_DEFAULT): il freno, non il lavoro');
  assert.notEqual(A.MAX_SESSIONS_MIN, A.CAP_MIN, 'i bilanci partono da 0, le sessioni no');
  assert.notEqual(A.MAX_SESSIONS_MAX, A.CAP_MAX);
});

test('un documento senza i campi vale come il comportamento di oggi', () => {
  assert.deepEqual(RS.leggiDoc({}), {
    maxSessions: 20, priorityAccount: '', accountAOff: false, accountBOff: false, manutentoreAcceso: false, riservatiOff: false, riservatiTetto: 20,
    unitWindows: 'toccati', ...FILA,
  });
  assert.deepEqual(RS.leggiDoc(null), RS.leggiDoc({}));
  assert.deepEqual(RS.leggiDoc(undefined), RS.leggiDoc({}));
});

test('il documento si legge com\'è, e un valore storto non fa esplodere la pagina', () => {
  assert.deepEqual(RS.leggiDoc({
    maxSessions: 7, priorityAccount: 'B', accountAOff: true, accountBOff: false, riservatiOff: true, riservatiTetto: 3,
  }), { maxSessions: 7, priorityAccount: 'B', accountAOff: true, accountBOff: false, manutentoreAcceso: false, riservatiOff: true, riservatiTetto: 3, unitWindows: 'toccati', ...FILA });
  assert.equal(RS.leggiDoc({ manutentoreAcceso: true }).manutentoreAcceso, true);
  assert.equal(RS.leggiDoc({ manutentoreAcceso: 'sì' }).manutentoreAcceso, false, 'solo un vero booleano lo accende');
  assert.deepEqual(RS.valida({ manutentoreAcceso: true }), { ok: true, valori: { manutentoreAcceso: true } });
  assert.equal(RS.valida({ manutentoreAcceso: 'sì' }).ok, false);
  // Firestore rende gli interi come stringhe: «5» è cinque, non un guasto.
  assert.equal(RS.leggiDoc({ maxSessions: '5' }).maxSessions, 5);
  assert.equal(RS.leggiDoc({ maxSessions: 99 }).maxSessions, 40, 'in lettura si riporta nell\'intervallo');
  assert.equal(RS.leggiDoc({ maxSessions: 0 }).maxSessions, 1);
  assert.equal(RS.leggiDoc({ maxSessions: 'tante' }).maxSessions, 20, 'come il server: un valore storto vale il predefinito');
  assert.equal(RS.leggiDoc({ priorityAccount: 'C' }).priorityAccount, '');
  assert.equal(RS.leggiDoc({ accountAOff: 'sì' }).accountAOff, false, 'solo un vero booleano esclude');
});

test('si scrivono SOLO i campi ricevuti', () => {
  assert.deepEqual(RS.valida({}), { ok: true, valori: {} });
  assert.deepEqual(RS.valida({ accountBOff: true }), { ok: true, valori: { accountBOff: true } });
  assert.deepEqual(RS.valida({ maxSessions: 4 }), { ok: true, valori: { maxSessions: 4 } });
  const tutti = RS.valida({ maxSessions: 3, priorityAccount: 'A', accountAOff: false, accountBOff: true });
  assert.deepEqual(tutti.valori, { maxSessions: 3, priorityAccount: 'A', accountAOff: false, accountBOff: true });
});

test('le sessioni fuori intervallo si rifiutano dicendo l\'intervallo, senza correggere', () => {
  for (const storto of [0, -3, 41, 100,1.5, '', '   ', 'tre', '1e400', NaN, true]) {
    const esito = RS.valida({ maxSessions: storto });
    assert.equal(esito.ok, false, `${String(storto)} non deve passare`);
    assert.match(esito.testo, /da 1 a 40\./, 'il rifiuto dice qual è l\'intervallo');
    assert.equal(esito.valori, undefined, 'niente valore = niente scrittura');
  }
  // Gli estremi sono validi, e la virgola all'italiana si legge.
  assert.equal(RS.valida({ maxSessions: 1 }).valori.maxSessions, 1);
  assert.equal(RS.valida({ maxSessions: '40' }).valori.maxSessions, 40);
  assert.equal(RS.valida({ maxSessions: ' 6 ' }).valori.maxSessions, 6);
  assert.equal(RS.valida({ maxSessions: '2,0' }).valori.maxSessions, 2);
});

test('l\'account prioritario è A, B o nessuno dei due', () => {
  for (const buono of ['', 'A', 'B']) {
    assert.equal(RS.valida({ priorityAccount: buono }).valori.priorityAccount, buono);
  }
  for (const storto of ['a', 'C', 'AB', 1, true, ' ']) {
    const esito = RS.valida({ priorityAccount: storto });
    assert.equal(esito.ok, false, `${String(storto)} non è un account`);
    assert.match(esito.testo, /Non salvato/);
  }
});

test('un interruttore vuole un booleano vero, non «true» scritto a mano', () => {
  assert.deepEqual(RS.valida({ accountAOff: false }).valori, { accountAOff: false });
  for (const storto of ['true', 1, 0, 'off']) {
    assert.equal(RS.valida({ accountAOff: storto }).ok, false);
    assert.equal(RS.valida({ accountBOff: storto }).ok, false);
  }
});

test('esclusi tutti e due: nessuna sessione parte, e si può sapere', () => {
  assert.equal(RS.nessunAccount({ accountAOff: true, accountBOff: true }), true);
  assert.equal(RS.nessunAccount({ accountAOff: true, accountBOff: false }), false);
  assert.equal(RS.nessunAccount(RS.leggiDoc({})), false);
  // Escludere il prioritario non è un caso da segnalare: il server passa all'altro.
  assert.equal(RS.nessunAccount(RS.leggiDoc({ priorityAccount: 'A', accountAOff: true })), false);
});

test('escluso il prioritario, si sa quale account resta (verifica giro 1)', () => {
  // Due controlli che dicono il contrario vanno spiegati: la pillola «Prima A»
  // accesa e l'interruttore di A spento non si leggono insieme.
  assert.equal(RS.prioritarioIgnorato({ priorityAccount: 'A', accountAOff: true }), 'B');
  assert.equal(RS.prioritarioIgnorato({ priorityAccount: 'B', accountBOff: true }), 'A');
  // La priorità vale ancora: niente da dire.
  assert.equal(RS.prioritarioIgnorato({ priorityAccount: 'A', accountBOff: true }), '');
  assert.equal(RS.prioritarioIgnorato({ priorityAccount: 'A' }), '');
  assert.equal(RS.prioritarioIgnorato({ accountAOff: true }), '', 'senza priorità non c\'è niente da ignorare');
  assert.equal(RS.prioritarioIgnorato({}), '');
  // Esclusi tutti e due non «resta» nessuno: lo dice l'altro avviso.
  assert.equal(RS.prioritarioIgnorato({ priorityAccount: 'A', accountAOff: true, accountBOff: true }), '');
});

// ── Le pause in corso, a parole (#996) ─────────────────────────────────────
const ORA = new Date(2026, 9, 17, 10, 0).getTime();
const ORE = 60 * 60 * 1000;

test('una pausa per un rifiuto dice fino a quando e perché, col messaggio di claude.ai', () => {
  const p = RS.pausaInParole('Account B', { finoMs: ORA + 3 * ORE, perche: 'http_429', dettaglio: 'Daily routine run limit reached', strikes: 1, oggi: 16 }, ORA);
  assert.equal(p.testo, 'Account B in pausa fino alle 13:00: troppe accensioni per claude.ai (HTTP 429). «Daily routine run limit reached»');
  assert.match(p.dettaglio, /raddoppia a ogni rifiuto di fila, fino a un giorno/);
  assert.match(p.dettaglio, /Accensioni di oggi su quell'account: 16\./);
});

test('il motivo per ogni esito: crediti, token, rete, giro nato morto, codici sconosciuti', () => {
  assert.equal(RS.motivoPausa('http_402'), 'crediti finiti (HTTP 402)');
  assert.equal(RS.motivoPausa('http_401'), 'claude.ai rifiuta il token di accensione (HTTP 401)');
  assert.equal(RS.motivoPausa('network'), 'claude.ai non raggiungibile');
  assert.equal(RS.motivoPausa('dead_round'), 'accesa, ma la sessione non è partita');
  assert.equal(RS.motivoPausa('http_418'), 'claude.ai ha rifiutato l\'accensione (HTTP 418)');
  assert.equal(RS.motivoPausa('http_503'), 'claude.ai in errore (HTTP 503)');
  assert.equal(RS.motivoPausa(undefined), 'accensione non riuscita');
  assert.equal(RS.motivoPausa('<b>x</b>'), 'accensione non riuscita', 'un esito sconosciuto non arriva sullo schermo');
});

test('la pausa presa da un\'altra voce dello stesso account a settimana finita dice quale e perché (#2807)', () => {
  const p = RS.pausaInParole('Account B', { finoMs: ORA + ORE, perche: 'quota_account', da: 'riservatiB', strikes: 1, oggi: 2 }, ORA);
  assert.match(p.testo, /^Account B in pausa fino alle .*: settimana dell'account finita\.$/);
  assert.match(p.dettaglio, /^Si è accesa la routine riservati dello stesso account/);
  assert.doesNotMatch(p.dettaglio, /raddoppia/);
  assert.match(RS.pausaInParole('La routine server B', { finoMs: ORA + ORE, perche: 'quota_account', da: 'B' }, ORA).dettaglio, /la routine normale/);
});

test('pause lunghe: domani, o la data; scadute o sporche non diventano una riga', () => {
  const sera = new Date(2026, 9, 17, 22, 0).getTime();
  assert.match(RS.pausaInParole('Account A', { finoMs: sera + 12 * ORE, perche: 'dead_round', strikes: 3 }, sera).testo,
    /^Account A in pausa fino a domani alle 10:00: accesa, ma la sessione non è partita\.$/);
  assert.match(RS.pausaInParole('Account A', { finoMs: ORA + 50 * ORE, perche: 'network' }, ORA).testo, /fino al 19 ottobre alle 12:00/);
  // Giri nati morti: claude.ai non ha rifiutato niente, e l'hover non lo dice.
  const morti = RS.pausaInParole('Account A', { finoMs: ORA + ORE, perche: 'dead_round', strikes: 3 }, ORA).dettaglio;
  assert.match(morti, /^3 accensioni di fila senza sessione/);
  assert.doesNotMatch(morti, /rifiut/i);
  assert.doesNotMatch(RS.pausaInParole('Account A', { finoMs: ORA + ORE, perche: 'dead_round', strikes: 1 }, ORA).dettaglio, /rifiut/i);
  assert.match(RS.pausaInParole('Account A', { finoMs: ORA + ORE, perche: 'http_429', strikes: 3 }, ORA).dettaglio, /^3 rifiuti di fila/);
  assert.equal(RS.pausaInParole('Account A', { finoMs: ORA - 1, perche: 'http_429' }, ORA), null);
  assert.equal(RS.pausaInParole('Account A', null, ORA), null);
  assert.equal(RS.pausaInParole('Account A', { finoMs: 'domani' }, ORA), null);
  // La routine server senza account noto non inventa un conto del giorno.
  assert.doesNotMatch(RS.pausaInParole('La routine server', { finoMs: ORA + ORE, perche: 'http_429', account: '', oggi: 0 }, ORA).dettaglio, /Accensioni di oggi/);
  assert.match(RS.pausaInParole('La routine server (account B)', { finoMs: ORA + ORE, perche: 'http_429', account: 'B', oggi: 4 }, ORA).dettaglio, /oggi su quell'account: 4/);
});

test('un errore di rete da solo dice che riprova al giro dopo; dal terzo di fila la pausa cresce (#2560)', () => {
  const rete = (strikes) => RS.pausaInParole('Account A', { finoMs: ORA + 5 * 60000, perche: 'network', strikes, oggi: 1 }, ORA).dettaglio;
  for (const n of [1, 2]) {
    assert.match(rete(n), /^Riprova da sola al prossimo giro, entro dieci minuti\. La pausa si allunga dal 3º errore di rete di fila\./);
    assert.doesNotMatch(rete(n), /raddoppia|rifiut/);
  }
  assert.match(rete(3), /^3 errori di rete di fila: la pausa raddoppia a ogni errore, fino a un giorno\./);
  // La prima pausa di una routine server è corta: l'hover non promette il raddoppio di una pausa di ore.
  const server = (strikes) => RS.pausaInParole('La routine server', { finoMs: ORA + 15 * 60000, perche: 'dead_round', strikes }, ORA, { primaCorta: true }).dettaglio;
  assert.match(server(1), /^La prima pausa è corta: dal secondo fallimento di fila dura ore/);
  assert.match(server(2), /^2 accensioni di fila senza sessione: la pausa raddoppia/);
});

test('i lavori del server che aspettano con le sue routine tutte in pausa, in una riga (#2560)', () => {
  assert.equal(RS.fermoInParole({ ripresaMs: ORA + 2 * ORE, pronti: 3, urgenti: 1 }, ORA), '3 lavori del server pronti, 1 a priorità 3, aspettano: si riparte alle 12:00.');
  assert.equal(RS.fermoInParole({ ripresaMs: ORA + 2 * ORE, pronti: 2, urgenti: 0 }, ORA), '2 lavori del server pronti aspettano: si riparte alle 12:00.');
  assert.equal(RS.fermoInParole({ ripresaMs: ORA + 24 * ORE, pronti: 1, urgenti: 1 }, ORA), 'Un lavoro del server pronto, a priorità 3, aspetta: si riparte domani alle 10:00.');
  for (const vuoto of [null, undefined, {}, { ripresaMs: ORA - 1, pronti: 3 }, { ripresaMs: ORA + ORE, pronti: 0 }, { ripresaMs: 'x', pronti: 2 }]) {
    assert.equal(RS.fermoInParole(vuoto, ORA), '');
  }
});

test('gli unit su Windows al cancello (#2225): tre scelte, i toccati senza il campo, e il workflow le capisce tutte', async () => {
  assert.ok(RS.CHIAVI.includes('unitWindows'), 'il main la inoltra e la rilegge');
  assert.deepEqual([...RS.UNIT_WINDOWS], ['toccati', 'tutti', 'spento']);
  for (const m of RS.UNIT_WINDOWS) {
    assert.equal(RS.leggiDoc({ unitWindows: m }).unitWindows, m);
    assert.deepEqual(RS.valida({ unitWindows: m }), { ok: true, valori: { unitWindows: m } });
  }
  for (const storto of ['', 'TUTTI', 'tutti ', 1, true, '<b>spento</b>']) {
    assert.equal(RS.leggiDoc({ unitWindows: storto }).unitWindows, 'toccati', String(storto));
    const r = RS.valida({ unitWindows: storto });
    assert.equal(r.ok, false, String(storto));
    assert.match(r.testo, /^Unit su Windows: vale «toccati», «tutti», «spento»\. Non salvato\.$/);
  }
  const { readFileSync } = await import('node:fs');
  const wf = readFileSync(new URL('../../.github/workflows/unit-fusione.yml', import.meta.url), 'utf8');
  assert.match(wf, /if: github\.event\.client_payload\.windows != 'spento'/, '«spento» toglie la parte Windows');
  const { modoUnit } = await import('../../scripts/unit-fusione-azione.mjs');
  assert.equal(modoUnit('tutti'), 'tutti');
  assert.equal(modoUnit('toccati'), 'toccati');
});

test('la routine riservati (#2069): spenta solo con un vero booleano, e un tetto intero da 1 al massimo', () => {
  assert.ok(RS.CHIAVI.includes('riservatiOff') && RS.CHIAVI.includes('riservatiTetto'), 'il main li inoltra e li rilegge');
  assert.ok(!RS.CHIAVI.some((k) => /reteAperta/.test(k)), 'la rete aperta non ha più posto in Gestione');
  assert.equal(RS.leggiDoc({ riservatiOff: 'sì' }).riservatiOff, false);
  assert.equal(RS.leggiDoc({ riservatiTetto: '4' }).riservatiTetto, 4);
  assert.equal(RS.leggiDoc({ riservatiTetto: 0 }).riservatiTetto, 20, 'senza un tetto scritto vale il predefinito, non il massimo');
  assert.equal(RS.leggiDoc({ maxSessions: 40 }).riservatiTetto, 20, 'alzare il freno non alza il suo');
  assert.equal(RS.leggiDoc({ riservatiTetto: 99 }).riservatiTetto, 40);
  assert.equal(RS.valida({ riservatiTetto: '40' }).valori.riservatiTetto, 40);
  assert.deepEqual(RS.valida({ riservatiOff: true, riservatiTetto: '2' }), { ok: true, valori: { riservatiOff: true, riservatiTetto: 2 } });
  for (const storto of [0, 41, 1.5, '', '   ', 'due', '<b>3</b>']) {
    const r = RS.valida({ riservatiTetto: storto });
    assert.equal(r.ok, false, String(storto));
    assert.match(r.testo, /riservati: ci vuole un numero intero da 1 a 40\. Non salvato\./);
  }
  assert.equal(RS.valida({ riservatiOff: 'true' }).ok, false);
});

test('lo stato della routine riservati in una riga: cosa ha deciso il pacemaker e quante volte l’ha accesa oggi', () => {
  assert.equal(RS.statoRiservati(undefined), '', 'il pacemaker non ne ha ancora scritto niente');
  assert.equal(RS.statoRiservati({ perche: 'riservati_work', oggi: 1 }), 'Accesa una volta oggi.');
  assert.equal(RS.statoRiservati({ perche: 'riservati_work', oggi: 3 }), 'Accesa 3 volte oggi.');
  assert.equal(RS.statoRiservati({ perche: 'riservati_no_routine_id', oggi: 0 }), 'Ferma: manca l’id della routine su claude.ai; mai accesa oggi.');
  assert.equal(RS.statoRiservati({ perche: 'riservati_off', oggi: 0 }), 'Spenta: si usa la routine normale; mai accesa oggi.');
  assert.equal(RS.statoRiservati({ perche: 'no_riservati_work', oggi: 2 }), 'Nessun compito per lei; accesa 2 volte oggi.');
  assert.equal(RS.statoRiservati({ perche: 'motivo_nuovo' }), 'Ferma: stato non leggibile; mai accesa oggi.');
  // #2774: il perché che il pacemaker scrive quando lascia il posto ai lavori dell'ordine (pacemaker.POSTI_ALLA_SEQUENZA).
  assert.equal(RS.statoRiservati({ perche: 'posti_alla_sequenza', oggi: 0 }), 'Ferma: i posti liberi vanno ai lavori che vengono prima nell’ordine; mai accesa oggi.');
  // La sua pausa conta le accensioni sue, non quelle dell'account.
  const ora = Date.parse('2026-11-01T10:00:00Z');
  const p = RS.pausaInParole('La routine riservati dell’account A', { finoMs: ora + 3600000, perche: 'http_402', strikes: 1, account: 'A', oggi: 2 }, ora, { contoDi: 'routine' });
  assert.match(p.testo, /^La routine riservati dell’account A in pausa fino alle .*crediti finiti/);
  assert.match(p.dettaglio, /Accensioni di oggi di questa routine: 2\./);
  assert.doesNotMatch(p.dettaglio, /quell'account/);
});

test('la fila (#3033): la configurazione esiste, si legge e si scrive con un rifiuto che dice il numero', () => {
  for (const k of ['filaAccesa', 'filaTetto', 'filaEsclusi', 'filaSogliaIncagliatoOre']) assert.ok(RS.CHIAVI.includes(k), `il main inoltra e rilegge ${k}`);
  assert.deepEqual(RS.valida({ filaAccesa: true, filaTetto: '150', filaSogliaIncagliatoOre: '6,5', filaEsclusi: ' .\\a\\b.js\nPATTERNS.md, tests/verifica/ ' }),
    { ok: true, valori: { filaTetto: 150, filaSogliaIncagliatoOre: 6.5, filaEsclusi: ['a/b.js', 'PATTERNS.md', 'tests/verifica/'], filaAccesa: true } });
  assert.deepEqual(RS.valida({ filaEsclusi: [] }), { ok: true, valori: { filaEsclusi: [] } }, 'si può non escludere niente');
  assert.match(RS.valida({ filaTetto: 0 }).testo, /Tetto della fila: .*da 1 a 100000/);
  assert.match(RS.valida({ filaTetto: 2.5 }).testo, /intero/);
  assert.match(RS.valida({ filaSogliaIncagliatoOre: 0 }).testo, /Soglia/);
  assert.match(RS.valida({ filaEsclusi: ['../fuori.js'] }).testo, /non è un percorso del repo/);
  assert.match(RS.valida({ filaEsclusi: ['/etc/passwd'] }).testo, /non è un percorso del repo/);
  assert.match(RS.valida({ filaEsclusi: Array.from({ length: 501 }, (_, i) => `f${i}.js`) }).testo, /501 voci, ne stanno 500/);
  assert.equal(RS.valida({ filaAccesa: 'sì' }).ok, false, 'l’interruttore è un vero booleano');
  assert.equal(RS.leggiDoc({ filaAccesa: true, filaTetto: 3, filaEsclusi: ['x.js'] }).filaEsclusi[0], 'x.js');
  assert.equal(RS.leggiDoc({ filaTetto: -4 }).filaTetto, 200, 'storto vale la partenza');
});
