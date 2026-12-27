// #3452 — la logica pura dei compiti ricorrenti: cadenze, cosa è già stato detto, tetto, certezza e fonti dei bonus.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const m of ['constants', 'numeri', 'urlNav', 'compitiRicorrenti']) require(`../../src/shared/${m}.js`);
const C = globalThis.SN_COMPITI_RICORRENTI;

const compito = (x) => ({ id: 'a', tipo: 'utente', titolo: 'Prezzo del gas', testo: 'cerca', cadenza: 'settimana', stato: 'attivo', creato: '2026-12-01T10:00:00.000Z', ...x });

test('ogni cadenza ha la sua prossima corsa, e la riflessione salta i giorni in cui non tocca', () => {
  assert.equal(C.dopo('2026-12-31', 'giorno'), '2027-01-01');
  assert.equal(C.dopo('2026-12-27', 'settimana'), '2027-01-03');
  assert.equal(C.dopo('2027-01-31', 'mese'), '2027-02-28', 'l’ultimo di febbraio, non marzo');
  assert.equal(C.dopo('2026-12-15', 'mese'), '2027-01-15');
  const c = compito({ corsa: '2026-12-21' });
  assert.equal(C.prossima(c, '2026-12-24'), '2026-12-28');
  assert.deepEqual(C.daFare([c], '2026-12-27'), []);
  assert.deepEqual(C.daFare([c], '2026-12-28').map((x) => x.id), ['a']);
  assert.equal(C.prossima(c, '2027-01-10'), '2027-01-10', 'col computer spento una settimana parte appena può');
  assert.equal(C.prossima(compito(), '2026-12-24'), '2026-12-24', 'mai partito: alla prima occasione');
});

test('un compito sospeso, eliminato o fallito tre volte oggi non parte; chi aspetta da più tempo va prima', () => {
  const oggi = '2026-12-27';
  assert.deepEqual(C.daFare([compito({ stato: 'sospeso' }), compito({ tolto: 1 }), compito({ tentativi: { giorno: oggi, n: 3 } })], oggi), []);
  assert.equal(C.daFare([compito({ tentativi: { giorno: '2026-12-26', n: 3 } })], oggi).length, 1);
  const vecchio = compito({ id: 'v', corsa: '2026-12-01' });
  assert.deepEqual(C.daFare([compito({ id: 'r', corsa: '2026-12-20' }), vecchio, compito({ id: 'n' })], oggi).map((x) => x.id), ['n', 'v', 'r']);
});

test('un compito vuole titolo, testo e una cadenza vera; troppo lungo si rifiuta col numero, non si taglia', () => {
  assert.deepEqual(C.compitoDa({ titolo: ' Gas ', testo: 'cerca\r\nqui' }).compito, { titolo: 'Gas', testo: 'cerca\nqui', cadenza: 'settimana' });
  assert.match(C.compitoDa({ titolo: ' ', testo: 'x' }).errore, /titolo/);
  assert.match(C.compitoDa({ titolo: 'x', testo: 'y'.repeat(4001) }).errore, /4000/);
  assert.match(C.compitoDa({ titolo: 'x', testo: 'y', cadenza: 'ora' }).errore, /giorno, settimana, mese/);
  assert.equal(C.compitoDa({ cadenza: 'mese' }, compito()).compito.testo, 'cerca', 'quello che non si dice resta');
  const due = [compito({ id: '1', titolo: 'Prezzo del gas' }), compito({ id: '2', titolo: 'Prezzo della luce' })];
  assert.equal(C.trova(due, 'gas').id, '1');
  assert.equal(C.trova(due, 'prezzo'), null, 'ne prende due: nessuno');
});

test('una novità vuole una fonte letta adesso, e la stessa pagina non si ripete se non è cambiato qualcosa', () => {
  const lette = new Set([C.chiaveUrl('https://www.esempio.it/gas/')]);
  const x = { titolo: 'Sale il gas', testo: 'del 3%', perche: 'lo segui', fonte: 'https://esempio.it/gas?utm_source=x#in-alto', data: '27 dicembre' };
  assert.match(C.novitaDa({ ...x, fonte: 'https://altro.it/' }, { lette, gia: [] }).errore, /hai letto adesso/);
  assert.match(C.novitaDa({ ...x, fonte: 'javascript:alert(1)' }, { lette, gia: [] }).errore, /hai letto adesso/);
  const { novita } = C.novitaDa(x, { lette, gia: [] });
  assert.equal(novita.data, '27 dicembre');
  assert.match(C.novitaDa(x, { lette, gia: [novita] }).errore, /già detta/);
  const scende = { ...x, titolo: 'Scende il gas', aggiorna: 1 };
  assert.match(C.novitaDa(scende, { lette, gia: [novita] }).errore, /cambiato/, 'chi aggiorna dice cosa è cambiato');
  const dopo = C.novitaDa({ ...scende, cambiato: 'da +3% a -2%' }, { lette, gia: [novita] }).novita;
  assert.equal(dopo.cambiato, 'da +3% a -2%');
  assert.match(C.novitaDa({ ...scende, cambiato: 'da +3% a -2%' }, { lette, gia: [novita, dopo] }).errore, /già detta/);
  assert.match(C.novitaDa({ ...scende, aggiorna: 9, cambiato: 'x' }, { lette, gia: [novita] }).errore, /numero 9/);
  assert.match(C.novitaDa({ ...x, perche: '' }, { lette, gia: [] }).errore, /perche/);
  const codici = { ...x, titolo: 'Citta', fonte: 'https://esempio.it/citt%C3%A0' };
  assert.ok(C.novitaDa(codici, { lette: new Set([C.chiaveUrl('http://www.esempio.it/città/')]), gia: [] }).novita, 'la stessa pagina scritta in due modi è letta');
});

test('una pagina porta tutte le sue novità, e «cosa è cambiato» si legge solo su una già detta', () => {
  const fonte = 'https://esempio.it/concerti';
  const lette = new Set([C.chiaveUrl(fonte)]);
  const x = (titolo, altro) => ({ titolo, perche: 'li segui', fonte, ...altro });
  const gia = [];
  const giro = { lette, gia, prima: 0, avvisate: new Set() };
  for (const t of ['A il 3 marzo', 'B il 4 marzo', 'C il 5 marzo']) {
    const { novita } = C.novitaDa(x(t, { cambiato: 'nuovo concerto' }), giro);
    assert.equal(novita.cambiato, undefined);
    gia.push(novita);
  }
  // Il giro dopo: di quella pagina ha già parlato. Glielo si fa notare una volta, e decide lui.
  const dopo = { lette, gia, prima: 3, avvisate: new Set() };
  assert.match(C.novitaDa(x('D il 6 marzo'), dopo).errore, /1\. «A il 3 marzo».*aggiorna/);
  assert.equal(C.novitaDa(x('D il 6 marzo'), dopo).novita.titolo, 'D il 6 marzo');
});

test('il tetto si guarda prima della chiamata, e la stima di un giro non lo supera mai', () => {
  assert.equal(C.entroIlTetto(0, C.TETTO_GIRO), true);
  assert.equal(C.entroIlTetto(C.TETTO_GIRO - 0.01, 0.02), false);
  assert.equal(C.entroIlTetto(C.TETTO_GIRO, 0), false);
  assert.equal(C.costoGiro(null, 0.001), 0.008);
  assert.equal(C.costoGiro(null, 1), C.TETTO_GIRO);
  assert.equal(C.costoGiro(null, null), null, 'senza prezzo si dice «—»');
  const c = C.conMedia(C.conMedia(compito(), 0.02), 0.04);
  assert.ok(Math.abs(C.costoGiro(c, 1) - 0.03) < 1e-9, 'dopo il primo giro vale la sua media');
});

test('«ti spetta» solo se ogni requisito risulta da un dato del profilo', () => {
  const profilo = { isee: 'fra 10.000 e 15.000 €', famiglia: 'due figli, 3 e 8 anni' };
  const bonus = { requisiti: ['almeno un figlio sotto i 6 anni', 'residenza da due anni'], iseeMax: 20000 };
  const si = { i: 0, esito: 'si', campo: 'famiglia' };
  assert.deepEqual(C.certezza(bonus, [si], profilo), { esito: 'forse', mancano: ['residenza da due anni'] });
  assert.equal(C.certezza({ ...bonus, requisiti: [bonus.requisiti[0]] }, [si], profilo).esito, 'spetta');
  assert.equal(C.certezza(bonus, [si, { i: 1, esito: 'si', campo: 'comune' }], profilo).esito, 'forse', 'un dato che non c’è non prova niente');
  const escluso = C.certezza({ ...bonus, iseeMax: 8000 }, [{ i: 0, esito: 'no', campo: 'famiglia' }], profilo);
  assert.equal(escluso.esito, 'no');
  assert.equal(C.fraseCertezza(escluso, profilo), 'Chiede «almeno un figlio sotto i 6 anni», tu mi hai detto «due figli, 3 e 8 anni». Chiede «ISEE fino a 8.000 €», tu mi hai detto «fra 10.000 e 15.000 €».');
  assert.equal(C.certezza(bonus, [{ i: 0, esito: 'no', campo: 'lavoro' }], profilo).esito, 'forse', 'nemmeno per escludere');
  assert.equal(C.certezza({ requisiti: [] }, [], profilo).esito, 'forse', 'senza requisiti scritti non si promette');
  assert.match(C.fraseCertezza(C.certezza(bonus, [si], profilo)), /^Potrebbe spettarti, manca da verificare: residenza da due anni/);
});

test('la soglia ISEE la confronta il codice, e la cifra diventa una fascia', () => {
  const b = (iseeMax) => C.certezza({ requisiti: [], iseeMax }, [], { isee: C.fasciaIsee('12.340,50 €') }).esito;
  assert.equal(C.fasciaIsee('12.340,50 €'), 'fra 10.000 e 15.000 €');
  assert.equal(C.fasciaIsee('5000'), 'fino a 5.000 €');
  assert.equal(C.fasciaIsee('boh'), '');
  assert.equal(b(15000), 'spetta');
  assert.equal(b(12000), 'forse', 'la soglia cade dentro la fascia');
  assert.equal(b(10000), 'no');
  const { profilo, errori } = C.profiloCon({ comune: 'Milano', lavoro: 'x' }, { isee: '8.000', lavoro: '', codice_fiscale: 'RSSMRA' });
  assert.deepEqual(profilo, { comune: 'Milano', isee: 'fra 5.000 e 10.000 €' }, 'solo i campi in elenco, un campo vuoto toglie');
  assert.deepEqual(errori, []);
});

test('un bonus vuole la pagina di un ente vero', () => {
  const si = ['https://www.inps.it/it/it/dettaglio.html', 'https://www.agenziaentrate.gov.it/x', 'https://www.regione.lombardia.it/x', 'https://bandi.regione.lombardia.it/x', 'https://www.comune.sesto.mi.it/x'];
  for (const u of si) assert.equal(C.ufficiale(u), true, u);
  const no = ['http://www.inps.it/', 'https://inps.it.evil.com/', 'https://finto-inps.it/', 'https://comune.truffa.it/', 'https://regione.truffa.it/', 'https://www.corriere.it/bonus', 'non è un indirizzo'];
  for (const u of no) assert.equal(C.ufficiale(u), false, u);
  assert.equal(C.ufficiale('https://www.comune.milano.it/x', { comune: 'Milano' }), true);
  // Il comune si scrive come viene; il sito resta quello, e una regione o una parola qualunque non ne aprono un altro.
  for (const [comune, h] of [['Torino (TO)', 'torino'], ['Torino, Piemonte', 'torino'], ['Roma Capitale', 'roma'], ['Comune di Torino', 'torino'], ['Bolzano/Bozen', 'bolzano'],
    ['Reggio Emilia', 'reggioemilia'], ['Reggio nell’Emilia', 'reggioemilia'], ['Reggio Calabria (RC)', 'reggio-calabria'], ['L’Aquila', 'laquila']]) {
    assert.equal(C.ufficiale(`https://www.comune.${h}.it/x`, { comune }), true, comune);
  }
  assert.equal(C.ufficiale('https://comune.fi.it/x'), true, 'i capoluoghi stanno sotto la sigla');
  for (const [comune, h] of [['Torino, Piemonte', 'piemonte'], ['Torino (TO)', 'milano'], ['', 'torino']]) assert.equal(C.ufficiale(`https://www.comune.${h}.it/x`, { comune }), false, `${comune} ${h}`);
  const fonte = 'https://www.inps.it/bonus';
  const lette = new Set([C.chiaveUrl(fonte)]);
  const x = { titolo: 'Bonus nido', cosa: 'aiuta con la retta', ente: 'INPS', fonte, requisiti: ['un figlio al nido'], isee_massimo: 40000, scadenza: '31 dicembre', importo: 'fino a 3.000 €' };
  const { bonus } = C.bonusDa(x, { lette, gia: [], profilo: null });
  assert.equal(bonus.iseeMax, 40000);
  assert.deepEqual([bonus.testo, bonus.scadenza, bonus.importo], ['aiuta con la retta', '31 dicembre', 'fino a 3.000 €']);
  assert.match(C.bonusDa({ ...x, fonte: 'https://giornale.example/' }, { lette, gia: [], profilo: null }).errore, /sito ufficiale/);
});

test('un bonus scaduto non è più «ti spetta», e la proroga prende il posto della scheda di prima', () => {
  const fonte = 'https://www.inps.it/bonus';
  const oggi = '2026-12-27';
  const giro = { lette: new Set([C.chiaveUrl(fonte)]), gia: [], profilo: null, oggi };
  const x = { titolo: 'Bonus nido', cosa: 'x', ente: 'INPS', fonte, requisiti: ['un figlio'], isee_massimo: 17468.51 };
  const scade = (altro) => C.bonusDa({ ...x, ...altro }, giro).bonus?.scade;
  assert.equal(scade({ scadenza: 'dal 1° ottobre 2026 al 28 febbraio 2027' }), '2027-02-28');
  assert.equal(scade({ scadenza: '28 febbraio' }), '2027-02-28', 'senza anno è la prossima');
  assert.equal(scade({ scadenza: '28/02/2027' }), '2027-02-28');
  assert.equal(scade({ scadenza: 'entro 120 giorni dalla nascita' }), undefined);
  assert.equal(scade({ scadenza: 'domande dal 1 gennaio 2026', scade_il: '' }), undefined, 'una data d’inizio non è una scadenza');
  for (const [campi, giorno] of [
    [{ scade_il: '31/01/2027' }, '2027-01-31'], [{ scade_il: '2027-01-31T23:59' }, '2027-01-31'], [{ scade_il: 'sempre', scadenza: 'nessuna' }, undefined],
    [{ scade_il: '', scadenza: '31 dicembre 2026' }, '2026-12-31'], [{ scade_il: '', scadenza: 'dal 1/10/26 al 28/2/27' }, '2027-02-28'],
    [{ scadenza: 'entro febbraio 2027' }, '2027-02-28'], [{ scadenza: '31 gen. 2027' }, '2027-01-31'],
  ]) assert.equal(scade(campi), giorno, JSON.stringify(campi));
  assert.match(C.bonusDa({ ...x, scade_il: '2026-11-30' }, giro).errore, /già scaduto/);

  const profilo = { famiglia: 'due figli', isee: 'fra 10.000 e 15.000 €' };
  const si = [{ i: 0, esito: 'si', campo: 'famiglia' }];
  const b = { id: 'b1', ...C.bonusDa({ ...x, scade_il: '2027-02-28' }, giro).bonus, verdetti: si, versione: 'v', detto: true };
  assert.equal(C.certezza(b, si, profilo, '2027-02-28').esito, 'spetta', 'l’ultimo giorno vale ancora');
  assert.equal(C.certezza(b, si, profilo, '2027-03-01').esito, 'scaduto');
  const { su, bonus } = C.bonusDa({ ...x, scade_il: '2027-06-30', aggiorna: 1, cambiato: 'prorogato al 30 giugno' }, { ...giro, gia: [b] });
  assert.equal(su, b);
  const nuovo = C.bonusAggiornato(su, bonus);
  assert.deepEqual([nuovo.id, nuovo.scade, nuovo.cambiato, nuovo.verdetti, nuovo.detto], ['b1', '2027-06-30', 'prorogato al 30 giugno', si, undefined]);
  assert.equal(C.bonusAggiornato(su, { ...bonus, requisiti: ['altro'] }).verdetti, undefined, 'requisiti nuovi, giudizio da rifare');
  // La soglia si scrive uguale fra i requisiti e fra le cose da verificare.
  assert.deepEqual(C.requisitiDi(b), ['un figlio', 'ISEE fino a 17.468,51 €']);
  assert.deepEqual(C.certezza(b, si, {}).mancano, C.requisitiDi(b));
});

test('il modello del cerca bonus vede solo dove vive l’utente, quello di un compito nemmeno', () => {
  const profilo = { comune: 'Milano', regione: 'Lombardia', isee: 'fino a 5.000 €', disabilita: 'invalidità 80%', lavoro: 'disoccupato' };
  const bonus = JSON.stringify(C.messaggi({ tipo: 'bonus', titolo: 'Bonus', testo: C.TESTO_BONUS }, { oggi: '2026-12-27', profilo }));
  assert.match(bonus, /comune: Milano, regione: Lombardia/);
  assert.doesNotMatch(bonus, /5\.000|80%|disoccupato/);
  assert.doesNotMatch(JSON.stringify(C.messaggi(compito(), { oggi: '2026-12-27', profilo })), /Milano/);
  assert.match(C.AVVIO.join(' '), /facoltativo.*più bonus in dubbio/);
});
