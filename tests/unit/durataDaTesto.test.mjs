// #949.5 — una durata detta a parole o in più pezzi si legge giusta o si rifiuta, in un posto solo
// (SN_CONST.durataDaTesto) per tutte le voci delle impostazioni che ne hanno una; le percentuali si leggono come tali.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/shared/constants.js';
import '../../src/shared/preferences.js';

const C = globalThis.SN_CONST;
const P = globalThis.SN_PREF;

test('la lettura unica: parole, più pezzi, mezzi e quarti nell\'unità chiesta', () => {
  const casi = [
    ['due giorni', 'h', 48], ['dodici ore', 'h', 12], ['due ore e mezza', 'h', 2.5], ['un giorno e mezzo', 'h', 36],
    ['1 giorno e 6 ore', 'h', 30], ['2 giorni e 12 ore', 'h', 60], ['1 minuto e 30 secondi', 's', 90],
    ['un minuto e mezzo', 's', 90], ['mezz\'ora', 'min', 30], ['mezz’ora', 'min', 30], ['ogni mezzora', 'min', 30],
    ['un quarto d\'ora', 'min', 15], ['tre quarti d\'ora', 'min', 45], ['un\'ora e un quarto', 'min', 75],
    ['1h30', 'min', 90], ['2 ore e 30', 'min', 150], ['ventiquattro ore', 'h', 24], ['quarantotto ore', 'g', 2],
    ['trentasei ore', 'h', 36], ['una settimana', 'h', 168], ['mezzo secondo', 'ms', 500], ['400 ms', 'ms', 400],
    ['1,5 ore', 'min', 90], ['1.000', 'h', 1000], ['90', 's', 90], ['ogni ora', 'min', 60],
    ['una volta ogni dieci minuti', 'min', 10], ['resta 8 secondi', 's', 8], ['ora metti 5 secondi', 's', 5],
    ['24 ore di inattività', 'h', 24], ['0', 's', 0], ['0.500 secondi', 'ms', 500],
  ];
  for (const [testo, unita, atteso] of casi) assert.equal(C.durataDaTesto(testo, unita), atteso, `«${testo}» in ${unita}`);
});

test('quello che non si legge con certezza è un rifiuto, mai un numero preso a metà; senza quantità è null', () => {
  for (const testo of ['2-3 ore', 'da 2 a 3 ore', 'tra 2 e 3 ore', '2 o 3 giorni', '150%', '30 secondi e 5', '1 2']) {
    assert.ok(Number.isNaN(C.durataDaTesto(testo, 'h')), `«${testo}» si rifiuta`);
  }
  for (const testo of ['', 'predefinito', 'finché non li chiudo', 'boh']) assert.equal(C.durataDaTesto(testo, 's'), null, `«${testo}»`);
});

test('una parola che la lettura non conosce non fa valere uno l\'unità dopo; «metà» è mezzo e «2d» due giorni (#1689.1)', () => {
  const giusti = [['metà giornata', 'h', 12], ['archivia dopo metà giornata', 'h', 12], ['un giorno e metà', 'h', 36],
    ['2d', 'h', 48], ['2 d', 'h', 48], ['1d12h', 'h', 36], ['un quarto d\'ora', 'min', 15], ['ogni giorno', 'h', 24],
    ['dopo una settimana', 'h', 168], ['metti ora 5 secondi', 's', 5]];
  for (const [testo, unita, atteso] of giusti) assert.equal(C.durataDaTesto(testo, unita), atteso, `«${testo}» in ${unita}`);
  for (const testo of ['fine settimana', 'il fine settimana', 'fine della settimana', 'qualche giorno', 'qualche ora',
    'una volta al giorno', 'archivia dopo qualche giornata']) {
    assert.ok(Number.isNaN(C.durataDaTesto(testo, 'h')), `«${testo}» si rifiuta (${C.durataDaTesto(testo, 'h')})`);
  }
  const ore = (v) => P.buildPreferencePartial('ore_inattivita', v);
  assert.equal(ore('Archivia dopo metà giornata').partial.autoArchive.idleHours, 12);
  assert.equal(ore('2d').partial.autoArchive.idleHours, 48);
  for (const v of ['fine settimana', 'qualche giorno']) assert.match(ore(v).rifiuto, /non si legge come una durata/, `«${v}»`);
});

test('dopo una parola che la lettura non conosce nemmeno una mezza o un quarto valgono uno (#1689.2)', () => {
  for (const [testo, unita] of [['qualche mezz\'ora', 'min'], ['qualche mezza giornata', 'h'], ['alcuni quarti d\'ora', 'min'],
    ['qualche quarto d\'ora', 'min'], ['un paio di mezz\'ore', 'min'], ['un paio di quarti d\'ora', 'min'],
    ['qualche mezzora', 'min'], ['qualche mezza', 'h'], ['un\'ora e qualche mezza', 'min']]) {
    assert.ok(Number.isNaN(C.durataDaTesto(testo, unita)), `«${testo}» si rifiuta (${C.durataDaTesto(testo, unita)})`);
  }
  const giusti = [['mezz\'ora', 'min', 30], ['ogni mezzora', 'min', 30], ['dopo mezza giornata', 'h', 12],
    ['tre quarti d\'ora', 'min', 45], ['archivia dopo un quarto d\'ora', 'min', 15],
    ['un\'ora e mezza', 'min', 90], ['un\'ora e un quarto', 'min', 75]];
  for (const [testo, unita, atteso] of giusti) assert.equal(C.durataDaTesto(testo, unita), atteso, `«${testo}» in ${unita}`);
  assert.match(P.buildPreferencePartial('ore_inattivita', 'qualche mezza giornata').rifiuto, /non si legge come una durata/);
  assert.equal(P.buildPreferencePartial('messaggi_download', 'un paio di quarti d\'ora'), null);
  assert.equal(P.buildPreferencePartial('messaggi_download', 'mezz\'ora').partial.filoParla.downloadOgniMin, 30);
});

test('gli esempi della segnalazione, detti alle voci: valore giusto o rifiuto, mai quelli sbagliati di prima', () => {
  const ore = (v) => P.buildPreferencePartial('ore_inattivita', v);
  const attese = { 'due giorni': 48, 'dodici ore': 12, 'due ore e mezza': 3, 'un giorno e mezzo': 36, '1 giorno e 6 ore': 30, '2 giorni e 12 ore': 60 };
  for (const [v, n] of Object.entries(attese)) {
    const r = ore(v);
    assert.equal(r && r.partial && r.partial.autoArchive.idleHours, n, `«${v}»`);
    assert.match(r.label, new RegExp(`Archivia dopo ${n} ore`));
  }
  // Fuori da 1-168 è un rifiuto col numero, non un taglio a 168.
  assert.match(ore('2 settimane').rifiuto, /da 1 a 168, e 336 è fuori/);
  assert.match(ore('1.000').rifiuto, /1\.000 è fuori/);
  assert.equal(P.buildPreferencePartial('durata notifiche', '1 minuto e 30 secondi').partial.notifications.durationSec, 90);
  assert.ok(P.buildPreferencePartial('durata notifiche', '2-3 minuti').rifiuto, 'un intervallo si rifiuta');
  const v = P.buildPreferencePartial('velocità lettura', '150%');
  assert.equal(v.partial.tts.rate, 1.5);
  assert.match(v.label, /1,5×/);
  assert.equal(P.buildPreferencePartial('velocità lettura', '150 per cento').partial.tts.rate, 1.5);
  assert.match(P.buildPreferencePartial('velocità lettura', '300%').rifiuto, /da 0,5 a 2/);
});

// Ogni voce con una durata: una frase in più pezzi o a parole, e il valore che deve salvare.
const DURATE = {
  'autoArchive.idleHours': ['1 giorno e 6 ore', (p) => p.autoArchive.idleHours, 30],
  'notifications.durationSec': ['1 minuto e 30 secondi', (p) => p.notifications.durationSec, 90],
  'notifications.breviSec': ['mezzo minuto', (p) => p.notifications.breviSec, 30],
  'notifications.pulsanteSec': ['un minuto e mezzo', (p) => p.notifications.pulsanteSec, 90],
  'suoneriaDurata.minuti': ['un minuto e mezzo', (p) => p.suoneriaDurata.minuti, 2],
  'suoneriaDurata.bipMinuti': ['un\'ora e mezza', (p) => p.suoneriaDurata.bipMinuti, 90],
  'barraLaterale.attesaMs': ['mezzo secondo', (p) => p.barraLaterale.attesaMs, 500],
  'barraLaterale.uscitaMs': ['mezzo secondo', (p) => p.barraLaterale.uscitaMs, 500],
  'pannelloDestro.attesaMs': ['mezzo secondo', (p) => p.pannelloDestro.attesaMs, 500],
  'pannelloDestro.uscitaMs': ['mezzo secondo', (p) => p.pannelloDestro.uscitaMs, 500],
  'menuIcone.anteprimaMs': ['mezzo secondo', (p) => p.menuIcone.anteprimaMs, 500],
  'avvisoSchermoPieno.durataMs': ['due secondi e mezzo', (p) => p.avvisoSchermoPieno.durataMs, 2500],
  'zoomPagina.riquadroMs': ['un secondo e mezzo', (p) => p.zoomPagina.riquadroMs, 1500],
  'osserva.attesaMs': ['due secondi e mezzo', (p) => p.osserva.attesaMs, 2500],
  'doppioTocco.sogliaMs': ['mezzo secondo', (p) => p.doppioTocco.sogliaMs, 500],
  'doppioCtrl.sogliaMs': ['un secondo', (p) => p.doppioCtrl.sogliaMs, 1000],
  'ricercaFilo.pausaMs': ['un secondo e mezzo', (p) => p.ricercaFilo.pausaMs, 1500],
  'correttore.pausaRapidoMs': ['mezzo secondo', (p) => p.correttore.pausaRapidoMs, 500],
  'correttore.ogniRapidoMs': ['un secondo e mezzo', (p) => p.correttore.ogniRapidoMs, 1500],
  'correttore.pausaRagionatoMs': ['un secondo e mezzo', (p) => p.correttore.pausaRagionatoMs, 1500],
  'tabPreview.ritardoMs': ['mezzo secondo', (p) => p.tabPreview.ritardoMs, 500],
  'scriviOvunque.pausaMs': ['due secondi e mezzo', (p) => p.scriviOvunque.pausaMs, 2500],
  'ctrlTab.elencoMs': ['mezzo secondo', (p) => p.ctrlTab.elencoMs, 500],
  'dictation.silenceSec': ['tre secondi', (p) => p.dictation.silenceSec, 3],
  'dictation.cancelSec': ['due secondi', (p) => p.dictation.cancelSec, 2],
  'dictation.lungoSec': ['un minuto e mezzo', (p) => p.dictation.lungoSec, 90],
  'contestoFilo.giorni': ['due settimane', (p) => p.contestoFilo.giorni, 14],
  'testoDeiCampi.giorni': ['una settimana', (p) => p.testoDeiCampi.giorni, 7],
  'filoParla.downloadOgniMin': ['un\'ora', (p) => p.filoParla.downloadOgniMin, 60],
  'aggiornamenti.ogniOre': ['un giorno', (p) => p.aggiornamenti.ogniOre, 24],
  'aggiornamenti.fermoMinuti': ['mezz\'ora', (p) => p.aggiornamenti.fermoMinuti, 30],
  'riflessione.pausaMin': ['un\'ora e mezza', (p) => p.riflessione.pausaMin, 90],
  'salute.ogniGiorni': ['due settimane', (p) => p.salute.ogniGiorni, 14],
  'riavvioPc.minuti': ['un\'ora', (p) => p.riavvioPc.minuti, 60],
  'avvisiCentro.comparsaMs': ['mezzo secondo', (p) => p.avvisiCentro.comparsaMs, 500],
  'avvisiCentro.restaMs': ['un secondo e mezzo', (p) => p.avvisiCentro.restaMs, 1500],
  'avvisiCentro.restaTestoMs': ['tre secondi', (p) => p.avvisiCentro.restaTestoMs, 3000],
  'avvisiCentro.svanisceMs': ['un secondo', (p) => p.avvisiCentro.svanisceMs, 1000],
  'reteMigliore.attesaS': ['un minuto e mezzo', (p) => p.reteMigliore.attesaS, 90],
  'reteMigliore.attesaChiamataS': ['dieci secondi', (p) => p.reteMigliore.attesaChiamataS, 10],
};

const aiutoDi = (s) => { try { return typeof s.aiuto === 'function' ? String(s.aiuto({}) || '') : String(s.aiuto || ''); } catch (_) { return ''; } };

test('ogni voce con una durata passa dalla lettura unica: più pezzi e parole arrivano al valore giusto', () => {
  for (const [percorso, [frase, leggi, atteso]] of Object.entries(DURATE)) {
    const s = P.PREF_SETTERS.find((x) => (x.scrive || []).includes(percorso));
    assert.ok(s, `la voce ${percorso} c'è`);
    const r = s.build(frase, {});
    assert.ok(r && r.partial, `${percorso}: «${frase}» si legge (${JSON.stringify(r)})`);
    assert.equal(leggi(r.partial), atteso, `${percorso}: «${frase}»`);
  }
  // Una voce nuova con una durata entra qui: il suo aiuto la dice in un'unità di tempo.
  const unita = /^(numero )?(secondi|millisecondi|minuti|ore|giorni)\b|ore di inattività/;
  for (const s of P.PREF_SETTERS) {
    const aiuto = aiutoDi(s);
    if (!unita.test(aiuto) && !/^(\d+ \| )+\d+ \(.*giorni/.test(aiuto) && !/^minuti /.test(aiuto)) continue;
    for (const p of s.scrive || []) assert.ok(DURATE[p], `la voce ${p} ha una durata («${aiuto.slice(0, 40)}»): va provata qui`);
  }
});
