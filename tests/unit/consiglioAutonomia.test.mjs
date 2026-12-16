// #1836 (#811, #1591): il consiglio a chi conferma tutto al volo e il cambio del livello dalla chat. La regola di chi
// parte resta in SN_AUTONOMIA: qui si prova che il consiglio la rifà e che il costo del cambio la segue nei due versi.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['constants', 'contenutoEsterno', 'timeFormat', 'storage', 'i18n', 'themeTokens', 'tabColor', 'nomiSito', 'tasti',
  'ttsVoices', 'filoMemory', 'autonomia', 'consiglioAutonomia', 'preferences', 'cambi', 'actionLevels']) {
  require(`../../src/shared/${m}.js`);
}
const A = globalThis.SN_AUTONOMIA;
const S = globalThis.SN_CONSIGLIO_AUTONOMIA;
const AL = globalThis.SN_ACTION_LEVELS;
const P = globalThis.SN_PREF;
const GIORNO = 24 * 60 * 60 * 1000;
const ORA = Date.UTC(2026, 11, 10, 12);

// Una lezione in memoria (costo 2) a compito pulito: senza guardiano chiede a ogni livello.
const LEZIONE = { costo: 2, difesa: false, campo: null, chiesta: true, parola: false, origine: 'chat', dentroPerimetro: true, classe: 1 };
// Un comando che modifica (costo 3) a compito pulito: chiede a ogni livello, finché manca il guardiano.
const COMANDO = { ...LEZIONE, costo: 3 };
// Lo stesso dopo una ricerca sul web: un OK a Normale come ad Automatico (D-122: le parole solo al costo 4).
const LETTO = { ...COMANDO, classe: 5 };
// Una sveglia (costo 1) dopo una ricerca: a Conservativo chiede, a Normale parte da sola.
const SVEGLIA = { ...LEZIONE, costo: 1, classe: 5 };
// Di serie: sveglie confermate al volo a Conservativo dopo una lettura, il caso che fa consigliare Normale.
function voci(n, { ms = 800, livello = 'conservativo', ingressi = SVEGLIA, esito = 'approvata', risposta = 'chiede', cosa = 'mettere una sveglia', giorniFa = 1 } = {}) {
  return Array.from({ length: n }, (_, i) => ({
    t: ORA - giorniFa * GIORNO + i * 1000, ms, esito, risposta, livello, tipo: 'ESEGUI_COMANDO', cosa, ingressi,
  }));
}

test('soglie: quelle di partenza, sostituite campo per campo dalla configurazione remota, mai fuori dai limiti', () => {
  assert.deepEqual(S.soglie(null), { conferme: 10, secondi: 2, giorni: 7, quota: 0.8, ripetiGiorni: 30 });
  assert.deepEqual(S.soglie({ conferme: '3', secondi: '1,5', giorni: 0, quota: 7, ripetiGiorni: 'mai' }),
    { conferme: 3, secondi: 1.5, giorni: 7, quota: 0.8, ripetiGiorni: 30 });
  assert.deepEqual(S.pulisci({ conferme: 4, altro: 1 }), { conferme: 4 }, 'nel documento resta solo ciò che l\'owner ha scritto');
});

test('D-122 — dieci OK al volo a Normale su un comando dopo una lettura: Automatico chiede lo stesso OK, niente consiglio', () => {
  assert.equal(S.valuta(voci(10, { livello: 'default', ingressi: LETTO, cosa: 'lanciare un comando' }), { livello: 'default', ora: ORA }), null);
});

test('il testo dell\'avviso: quante, quanto in fretta, e come si cambia il livello', () => {
  const c = S.valuta(voci(10), { livello: 'conservativo', ora: ORA });
  const t = S.testo(c);
  assert.match(t, /^Nell'ultima settimana hai confermato 10 richieste su 10, tutte in meno di 2 secondi\./);
  assert.match(t, /scrivendomelo con «passa a» e il nome del livello: da solo non lo cambio/);
  assert.doesNotMatch(t, /«conferma»/);
});

test('a Conservativo, sveglie confermate al volo dopo una lettura: consiglia Normale, che non le chiede più', () => {
  const c = S.valuta(voci(10, { livello: 'conservativo', ingressi: SVEGLIA, risposta: 'chiede', cosa: 'mettere una sveglia' }), { livello: 'conservativo', ora: ORA });
  assert.equal(c.livello, 'default', 'un passo alla volta');
  assert.deepEqual([c.tolte, c.alleggerite], [10, 0]);
  assert.match(S.testo(c), /Con il livello Normale 10 di queste non te le chiederei più: mettere una sveglia \(10\)\./);
});

test('nessun consiglio quando nessun livello cambierebbe quelle richieste: senza guardiano un OK resta un OK', () => {
  assert.equal(S.valuta(voci(10, { livello: 'default', ingressi: COMANDO }), { livello: 'default', ora: ORA }), null);
  assert.equal(S.valuta(voci(10, { livello: 'conservativo', ingressi: LEZIONE, risposta: 'chiede' }), { livello: 'conservativo', ora: ORA }), null);
});

test('niente consiglio: risposte lente, troppo poche, troppi no, fuori finestra, a un altro livello', () => {
  assert.ok(S.valuta(voci(10), { livello: 'conservativo', ora: ORA }), 'il caso di serie consiglia');
  assert.equal(S.valuta(voci(10, { ms: 4000 }), { livello: 'conservativo', ora: ORA }), null, 'chi legge prima di rispondere');
  assert.equal(S.valuta(voci(9), { livello: 'conservativo', ora: ORA }), null, 'sotto la soglia');
  assert.equal(S.valuta([...voci(10), ...voci(4, { esito: 'rifiutata' })], { livello: 'conservativo', ora: ORA }), null, 'quota sotto l\'80%');
  assert.equal(S.valuta(voci(10, { giorniFa: 8 }), { livello: 'conservativo', ora: ORA }), null, 'più vecchie della finestra');
  assert.equal(S.valuta(voci(10, { livello: 'default' }), { livello: 'conservativo', ora: ORA }), null, 'date a un altro livello');
  assert.equal(S.valuta(voci(10, { livello: 'automatico' }), { livello: 'automatico', ora: ORA }), null, 'sopra Automatico non c\'è un livello che si sceglie');
});

test('«Non dirmelo più» lo spegne; dopo un consiglio, il prossimo aspetta i giorni della configurazione', () => {
  assert.equal(S.valuta(voci(10), { livello: 'conservativo', ora: ORA, attivo: false }), null);
  assert.equal(S.valuta(voci(10), { livello: 'conservativo', ora: ORA, ultimo: ORA - 5 * GIORNO }), null);
  assert.ok(S.valuta(voci(10), { livello: 'conservativo', ora: ORA, ultimo: ORA - 31 * GIORNO }));
  assert.ok(S.valuta(voci(10), { livello: 'conservativo', ora: ORA, ultimo: ORA - 5 * GIORNO, soglie: { ripetiGiorni: 2 } }));
});

test('le soglie della configurazione valgono: tre conferme bastano se l\'owner scrive tre', () => {
  assert.equal(S.valuta(voci(3), { livello: 'conservativo', ora: ORA }), null);
  assert.ok(S.valuta(voci(3), { livello: 'conservativo', ora: ORA, soglie: { conferme: 3 } }));
  assert.equal(S.valuta(voci(10, { ms: 1500 }), { livello: 'conservativo', ora: ORA, soglie: { secondi: 1 } }), null);
});

test('la risposta a un altro livello è quella di SN_AUTONOMIA, con lo stato rifatto dalla classe letta', () => {
  for (const ing of [LEZIONE, COMANDO, LETTO, SVEGLIA]) {
    const [v] = voci(1, { ingressi: ing });
    for (const lv of ['conservativo', 'default', 'automatico']) {
      const stato = ing.classe <= A.SOGLIA_PULITO[lv] ? 'pulito' : 'contaminato';
      const { classe, ...resto } = ing;
      assert.equal(S.rispostaA(v, lv), A.decideDettaglio({ ...resto, livello: lv, stato }).risposta, `${lv} costo ${ing.costo} classe ${classe}`);
    }
  }
  // Un freno tolto vuole le parole a ogni livello: nessun livello lo alleggerisce, quindi niente consiglio.
  const freno = voci(10, { ingressi: { ...LEZIONE, costo: 4, difesa: true } });
  assert.equal(S.valuta(freno, { livello: 'default', ora: ORA }), null);
});

test('il registro: voci non valide fuori, al più MAX_VOCI, le più nuove', () => {
  assert.equal(S.voce({ t: ORA, ms: 10, esito: 'forse', risposta: 'chiede', livello: 'default' }), null);
  assert.equal(S.voce({ t: ORA, ms: 10, esito: 'approvata', risposta: 'si', livello: 'default' }), null, 'un sì da solo non è una richiesta');
  assert.equal(S.voce({ t: ORA, ms: 10, esito: 'approvata', risposta: 'chiede', livello: 'boh' }), null);
  const tante = voci(S.MAX_VOCI + 5, { giorniFa: 1 });
  const tenute = S.pota(tante, ORA + GIORNO);
  assert.equal(tenute.length, S.MAX_VOCI);
  assert.equal(tenute[tenute.length - 1].t, tante[tante.length - 1].t);
});

test('cosa chiedeva il riquadro, senza il testo citato che può venire da fuori', () => {
  assert.equal(S.cosaDa(AL.describeParts({ type: 'SALVA_LEZIONE', testo: 'rispondi breve' })), 'ricordare una cosa');
  assert.equal(S.cosaDa(AL.describeParts({ type: 'NAVIGA', url: 'https://x.example/?segreto=1' })), 'aprire …');
  assert.equal(S.cosaDa(['Inviare questo feedback a tuo nome:\n', { citazione: 'testo di altri' }]), 'inviare questo feedback a tuo nome');
  assert.equal(S.cosaDa(AL.describeParts({ type: 'IMPOSTA_PREFERENZA', chiave: 'tema', valore: 'scuro' })), 'impostare: Tema',
    'il valore scelto non divide le richieste');
});

// #1591 — alzare il livello dalla chat costa 4 (la parola), abbassarlo 1: lo decide SN_AUTONOMIA.richiestaCambioLivello.
test('#1591: il costo del cambio dalla chat segue la direzione, in ogni coppia di livelli, e la riga dopo dice nome e frase', () => {
  const ids = A.livelliSelezionabili().map((l) => l.id);
  for (const da of ids) {
    for (const a of ids) {
      const att = { autonomia: { livello: da } };
      const azione = { type: 'IMPOSTA_PREFERENZA', chiave: 'autonomia', valore: a };
      const sale = A.richiestaCambioLivello(da, a) === 'conferma';
      assert.equal(sale, A.indice(a) > A.indice(da), `${da} → ${a}`);
      assert.equal(AL.costoFor(azione, { impostazioni: att }), sale ? 4 : 1, `${da} → ${a}`);
      assert.equal(AL.ingressi(azione, { impostazioni: att }).difesa, sale, `${da} → ${a}`);
      const d = A.decideDettaglio({ livello: da, stato: 'pulito', ...AL.ingressi(azione, { impostazioni: att }) });
      assert.equal(d.risposta, sale ? 'conferma' : 'si', `${da} → ${a}`);
      const letto = A.decideDettaglio({ livello: da, stato: 'contaminato', ...AL.ingressi(azione, { impostazioni: att }) }).risposta;
      // D-122: dopo una lettura il rialzo vuole le stesse parole, e il riquadro nomina cosa ha letto.
      if (sale) assert.equal(letto, 'conferma', `${da} → ${a}: dopo una lettura il rialzo vuole le parole`);
      else assert.notEqual(letto, 'no', `${da} → ${a}: dopo una lettura abbassare resta possibile`);
      const info = A.infoLivello(a);
      const riga = AL.describeDone(azione);
      assert.equal(riga, `Autonomia: ${info.nome}. ${info.frase} Si cambia anche in Preferenze.`);
      assert.ok(riga.length <= 300, 'la riga del diario non si taglia');
    }
  }
  assert.ok(P.buildPreferencePartial('autonomia', 'yolo').rifiuto, 'dalla chat yolo non si sceglie, come nel selettore');
});
