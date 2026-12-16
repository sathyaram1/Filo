// I marker [[calc: ...]] che «Spiega» e «Approfondisci» fanno scrivere al
// modello al posto dei conti, e come il risultato viene scritto (#724).
//
// La conversione di una valuta è un prezzo: chi seleziona «3000 rupie» vuole
// leggere «circa 27,45 €», non «27,4473924977 €». Il modello il conto non lo
// rifà — il numero lo scrive il codice — quindi la regola sta qui.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'calcMarkers.js'));
const { resolveCalcMarkers: risolvi } = globalThis.SN_CALC;

test('la conversione di «3000 rupie» si legge come un prezzo', () => {
  assert.equal(risolvi('3000 rupie ([[calc: 3000/109.3]] €)'), '3000 rupie (27,45 €)');
});

test('due decimali comunque sia scritta la valuta accanto al risultato', () => {
  assert.equal(risolvi('[[calc: 50/1.08]] €'), '46,30 €');
  assert.equal(risolvi('[[calc: 50/1.08]] EUR'), '46,30 EUR');
  assert.equal(risolvi('[[calc: 50/1.08]] euro'), '46,30 euro');
  assert.equal(risolvi('circa €[[calc: 50/1.08]]'), 'circa €46,30');
  assert.equal(risolvi('[[calc: 3000*1.08]] $'), '3.240,00 $');
});

test('la formattazione fra il numero e la valuta non riporta le dodici cifre', () => {
  // Il modello mette in risalto il numero e lascia l'euro fuori dal risalto:
  // nella resa il risalto sparisce e resta un prezzo da leggere.
  assert.equal(risolvi('circa **[[calc: 50/1.08]]** €'), 'circa **46,30** €');
  assert.equal(risolvi('circa *[[calc: 50/1.08]]* euro'), 'circa *46,30* euro');
  assert.equal(risolvi('circa _[[calc: 50/1.08]]_ EUR'), 'circa _46,30_ EUR');
  assert.equal(risolvi('50 $ ([[calc: 50/1.08]]) €'), '50 $ (46,30) €');
  // Stessa causa dall'altro lato: la valuta scritta prima del numero.
  assert.equal(risolvi('prezzo: EUR [[calc: 50/1.08]]'), 'prezzo: EUR 46,30');
  assert.equal(risolvi('prezzo: euro **[[calc: 50/1.08]]**'), 'prezzo: euro **46,30**');
  // In streaming il numero aspetta anche quando il risalto arriva per primo.
  assert.equal(risolvi('circa **[[calc: 50/1.08]]**', { streaming: true }), 'circa **…**');
});

test('un asterisco a capo è un elenco, non il grassetto del numero', () => {
  // Altrimenti la voce dopo, se comincia con una valuta, arrotonderebbe una
  // misura che non è un prezzo.
  assert.equal(risolvi('Superficie [[calc: 4.4*5.1]]\n* USD 50'), 'Superficie 22,44\n* USD 50');
  assert.equal(risolvi('Distanza [[calc: 3*1.6093]] km'), 'Distanza 4,8279 km');
});

test('un importo sotto il centesimo non viene azzerato', () => {
  // «0,00 €» sarebbe una bugia: l'importo c'è, sono le cifre a dover crescere.
  const out = risolvi('[[calc: 0.001/1.08]] €');
  assert.ok(!out.startsWith('0,00 '), `importo azzerato: ${out}`);
  assert.ok(parseFloat(out.replace(',', '.')) > 0);
});

test('senza valuta accanto il risultato resta il numero di prima', () => {
  assert.equal(risolvi('[[calc: 33*7+742/7+9]]'), '346');
  assert.equal(risolvi('area [[calc: 4.4*5.1]] m²'), 'area 22,44 m²');
  assert.equal(risolvi('[[calc: 3*1.6093]] km'), '4,8279 km');
  // Un quoziente periodico si legge, non si srotola (#1260).
  assert.equal(risolvi('[[calc: 1/3]]'), '0,333');
});

test('i numeri grandi si separano, gli anni no', () => {
  assert.equal(risolvi('[[calc: 347*55]]'), '19.085');
  assert.equal(risolvi('[[calc: 12345678/1.08]] EUR'), '11.431.183,33 EUR');
  // Quattro cifre senza valuta accanto è quasi sempre un anno: «2.026» no.
  assert.equal(risolvi('[[calc: 2000+26]]'), '2026');
});

test('in streaming il numero aspetta la valuta invece di sfarfallare', () => {
  // Il marker chiude un pezzo prima del «€»: se il risultato uscisse subito,
  // «27,4473924977» diventerebbe «27,45 €» sotto gli occhi di chi legge.
  assert.equal(risolvi('costa [[calc: 3000/109.3]]', { streaming: true }), 'costa …');
  assert.equal(risolvi('costa [[calc: 3000/109.3]] €', { streaming: true }), 'costa 27,45 €');
  // A risposta finita il numero c'è sempre, valuta o no.
  assert.equal(risolvi('costa [[calc: 3000/109.3]]'), 'costa 27,4');
});

test('un marker che non è un conto non arriva grezzo e non rompe il testo', () => {
  assert.equal(risolvi('boh [[calc: nonsenso]] x'), 'boh — x');
  assert.equal(risolvi(''), '');
  assert.equal(risolvi('   '), '   ');
  assert.equal(risolvi('[[calc: 1/0]] €'), '— €');
  assert.equal(risolvi('🙂 [[calc: 2+2]] €'), '🙂 4,00 €');
});

// Secondo giro di verifica del #724 — il vicinato del numero non basta: basta
// una parola fra il risultato e l'euro («circa 27,45 in euro») e tornavano le
// dodici cifre della segnalazione. A dire che quel numero è un prezzo dev'essere
// chi ORDINA il conto, non le parole che gli finiscono intorno.
test('l\'unità dichiarata nel marker vale comunque sia scritta la frase', () => {
  assert.equal(risolvi('sono circa [[calc: 3000/109.3 | eur]] in euro'), 'sono circa 27,45 in euro');
  assert.equal(risolvi('sono circa [[calc: 3000/109.3 | eur]], cioè poco'), 'sono circa 27,45, cioè poco');
  assert.equal(risolvi('| INR | [[calc: 3000/109.3|eur]] | € |'), '| INR | 27,45 | € |');
  assert.equal(risolvi('[[calc: 3000/109.3 | EUR]]'), '27,45');
  assert.equal(risolvi('[[calc: 1500000/109.3 | euro]]'), '13.723,70');
});

test('senza unità dichiarata il vicinato resta un ripiego, non sparisce', () => {
  assert.equal(risolvi('[[calc: 50/1.08]] €'), '46,30 €');
  assert.equal(risolvi('[[calc: 1/3]]'), '0,333');
});

test('un\'unità che Filo non conosce non toglie le cifre né rompe il conto', () => {
  assert.equal(risolvi('[[calc: 3*1.6093 | km]] km'), '4,8279 km');
  assert.equal(risolvi('[[calc: nonsenso | eur]]'), '—');
});

test('col prezzo dichiarato in streaming non c\'è niente da aspettare', () => {
  assert.equal(risolvi('costa [[calc: 3000/109.3 | eur]]', { streaming: true }), 'costa 27,45');
});

test('un arrotondamento con le cifre decimali è un conto, non un marker grezzo', () => {
  const R = globalThis.SN_CALC.resolveCalcMarkers;
  assert.equal(R('sono [[calc: round(3000/92, 2) | eur]] €'), 'sono 32,61 €');
  // Senza spazio la virgola separa ancora gli argomenti: non è 3000/92,2.
  assert.equal(R('sono [[calc: round(3000/92,2) | eur]] €'), 'sono 32,61 €');
  assert.equal(R('[[calc: round(round(2.3444, 2), 1)]]'), '2,3');
  assert.equal(R('[[calc: floor(2.7891, 1)]] e [[calc: ceil(2.7111, 1)]]'), '2,7 e 2,8');
  assert.equal(R('[[calc: log(8, 2)]]'), '3');
  // La virgola decimale italiana fuori da quelle funzioni resta un decimale.
  assert.equal(R('[[calc: sqrt(2,25)]]'), '1,5');
  assert.equal(R('[[calc: 3000/105,3 | eur]] €'), '28,49 €');
  // Un secondo argomento che non ha senso non dà un numero.
  assert.equal(R('[[calc: sqrt(4, 2)]]'), '—');
  assert.equal(R('[[calc: round(2.5, 0.5)]]'), '—');
});

// #1260 — i difetti rimasti dopo #724: decimali illeggibili, migliaia all'italiana, percentuali, marker
// grezzi e cambi di riserva presentati come veri.
const cifreSignificative = (s) => s.replace(/[^\d]/g, '').replace(/^0+/, '').length;

test('fuori dalle valute il risultato ha poche cifre significative', () => {
  assert.equal(risolvi('70°F ([[calc: (70-32)*5/9]] °C)'), '70°F (21,1 °C)');
  assert.equal(risolvi('area [[calc: pi*3^2]] m²'), 'area 28,3 m²');
  for (const e of ['(70-32)*5/9', '100/7', '2/3', 'sqrt(2)', '10/3*7', '1/7']) {
    const out = risolvi(`[[calc: ${e}]]`);
    assert.ok(cifreSignificative(out) <= 4, `${e} → ${out}`);
  }
  // Un valore già corto resta com'è; uno intero non prende decimali; i grandi tengono la parte intera.
  assert.equal(risolvi('[[calc: 57/8]]'), '7,125');
  assert.equal(risolvi('[[calc: 0.1+0.2]]'), '0,3');
  assert.equal(risolvi('[[calc: 123456.789*1.00001]]'), '123.458');
  // Le valute restano a due decimali.
  assert.equal(risolvi('[[calc: 3000/92.3 | eur]] €'), '32,50 €');
  assert.equal(risolvi('[[calc: 100/3 | eur]]'), '33,33');
});

test('i numeri scritti all\'italiana e all\'inglese si leggono per quello che sono', () => {
  const calc = (e) => globalThis.SN_CALC.tryMathEval(e, { ancheNumero: true });
  assert.ok(Math.abs(calc('3.000/92.3').value - 32.5) < 0.01);
  assert.equal(calc('1.000.000').value, 1000000);
  assert.equal(calc('1,000,000').value, 1000000);
  assert.equal(calc('1.234,5+0,5').value, 1235);
  assert.equal(calc('1,234.5+0.5').value, 1235);
  assert.equal(calc('3,5*2').value, 7);
  assert.equal(calc('3.500*2').value, 7000);
  assert.equal(calc('0,453*2').value, 0.906);
  // Il punto decimale del prompt resta un decimale.
  assert.equal(calc('3*1.6093').value, 4.8279);
  assert.equal(calc('3*1.08').value, 3.24);
  assert.equal(risolvi('3.000 rupie sono [[calc: 3.000/92.3 | eur]] €'), '3.000 rupie sono 32,50 €');
  assert.equal(risolvi('[[calc: 1,000,000/92.3 | eur]] euro'), '10.834,24 euro');
});

test('una forma che si legge in due modi lontani mille volte non dà un numero sicuro', () => {
  // «3,141» è tre virgola uno o tremila: nessuno dei due si scrive come se fosse certo.
  assert.equal(globalThis.SN_CALC.tryMathEval('3,141*2').ok, false);
  assert.equal(risolvi('sono [[calc: 3,141/92.3 | eur]] €'), 'sono — €');
  // #1801.1 — lo stesso col punto: «1.299 rupie» copiato nel conto non diventa un euro e mezzo.
  for (const e of ['1.299/92.4', '3.125*2', '1.609*3', '999.999+1']) {
    assert.equal(globalThis.SN_CALC.tryMathEval(e).ok, false, e);
  }
  assert.equal(risolvi('1.299 rupie sono [[calc: 1.299/92.4 | eur]] €'), '1.299 rupie sono — €');
  // Restano sicuri: lo zero finale (migliaia), meno o più di tre decimali, lo zero davanti.
  assert.equal(globalThis.SN_CALC.tryMathEval('1.290*1').value, 1290);
  assert.equal(globalThis.SN_CALC.tryMathEval('1.2999*1').value, 1.2999);
  assert.equal(globalThis.SN_CALC.tryMathEval('0.125*8').value, 1);
});

// I numeri che Filo stesso scrive nelle istruzioni (fattori delle unità, esempi) il modello li copia nel conto:
// nessuno può avere la forma che la calcolatrice legge in due modi (#1801.1). Le chat i fattori li scrivono a
// memoria («5*1.609»): la regola sui numeri del conto lo vieta anche lì (#1801.2).
test('i numeri dei prompt dei conti la calcolatrice li legge senza dubbi', () => {
  require(join(ROOT, 'src', 'shared', 'constants.js'));
  const { PROMPTS } = globalThis.SN_CONST;
  const testi = {
    spiega: [PROMPTS.explain({ selection: 'x', sentence: 'x', fxLine: '' }), 'Calcolatrice'],
    approfondisci: [PROMPTS.explainDeep({ selection: 'x', sentence: 'x', fxLine: '' }), 'Calcolatrice'],
    aiuto: [PROMPTS.helpStatic(), 'Conti:'],
    home: [PROMPTS.filoChatStatic(), 'Conti:'],
  };
  for (const [chi, [testo, inizio]] of Object.entries(testi)) {
    assert.ok(testo.includes(inizio), `${chi}: la regola dei conti non c'è più`);
    const conti = testo.slice(testo.indexOf(inizio));
    assert.match(conti, /mai tre decimali \(1\.6093/, `${chi}: manca il divieto dei tre decimali`);
    // I controesempi («non 1.609») sono proprio la forma da non usare.
    const numeri = conti.replace(/\bnon \d+(?:[.,]\d+)*/g, '').match(/\d+(?:[.,]\d+)+/g) || [];
    if (inizio === 'Calcolatrice') assert.ok(numeri.includes('1.6093'), `${chi}: i fattori delle unità non sono più nel prompt`);
    for (const n of numeri.filter((x) => !/^\d{1,3}(?:[.,]\d{3})+$/.test(x) || !/0$/.test(x))) {
      const letto = globalThis.SN_CALC.tryMathEval(`${n}*1`);
      assert.ok(letto.ok && letto.value === Number(n.replace(',', '.')), `«${n}» nel prompt si legge ${JSON.stringify(letto)}`);
    }
  }
});

test('le percentuali si calcolano', () => {
  assert.equal(risolvi('[[calc: 150*20%]]'), '30');
  assert.equal(risolvi('[[calc: 20% di 150]]'), '30');
  assert.equal(risolvi('[[calc: 20% of 150]]'), '30');
  assert.equal(risolvi('[[calc: 150+10%]]'), '165');
  assert.equal(risolvi('[[calc: 150 - 10 %]]'), '135');
  assert.equal(risolvi('[[calc: 200/50%]]'), '400');
  assert.equal(risolvi('[[calc: (150*20%) | eur]] €'), '30,00 €');
  // Fra due numeri resta il resto della divisione.
  assert.equal(risolvi('[[calc: 17 % 5]]'), '2');
});

test('un marker incalcolabile non lascia mai «[[calc:» nel testo', () => {
  const finti = [
    'x [[calc: boh]] y', 'x [[calc: a[1]]] y', 'x [[calc: 2+2] y', 'fine [[calc: 2+',
    'x [[ CALC : foo ]] y', 'x [[calc: 1,000,000/92.3 € | eur]] y', 'riga [[calc: 3*\naltra riga',
  ];
  for (const t of finti) {
    for (const streaming of [false, true]) {
      const out = risolvi(t, { streaming });
      assert.ok(!/\[\[\s*calc/i.test(out), `${JSON.stringify(t)} (streaming ${streaming}) → ${out}`);
    }
  }
  // Niente che sembri un risultato: il posto del numero è un trattino.
  assert.equal(risolvi('sono [[calc: boh | eur]] €'), 'sono — €');
  // In streaming il marker che sta arrivando resta un «…», non un trattino.
  assert.equal(risolvi('sono [[calc: 3000/9', { streaming: true }), 'sono …');
  assert.equal(risolvi('sono [[calc: 3000/92 | eur]', { streaming: true }), 'sono …');
  assert.equal(risolvi('sono [[calc: sq', { streaming: true }), 'sono …');
});

// #1801.1 — nell'Aiuto e nella chat dell'editor la risposta è JSON su una riga: un marker mai chiuso si portava via
// il resto della frase, i pulsanti e la chiusura del JSON. Finisce dove finisce l'espressione.
test('un marker mai chiuso si prende solo la sua espressione', () => {
  assert.equal(risolvi('Il tè costa [[calc: 3000/100 | eur €. Il pulsante si chiama Aggiungi.'),
    'Il tè costa — €. Il pulsante si chiama Aggiungi.');
  assert.equal(risolvi('Sono [[calc: round(3000/92.4, 2) euro, circa.'), 'Sono — euro, circa.');
  const json = JSON.stringify({ text: 'Il tè costa [[calc: 3000/100 | eur €. Si chiama Aggiungi.', choices: ['Sì', 'No'] });
  assert.deepEqual(JSON.parse(risolvi(json)),
    { text: 'Il tè costa — €. Si chiama Aggiungi.', choices: ['Sì', 'No'] });
  for (const streaming of [false, true]) {
    const fuori = risolvi('A [[calc: 3*4 poi B [[calc: 2+2]] C', { streaming });
    assert.equal(fuori, 'A — poi B 4 C', `streaming ${streaming}`);
  }
  // In streaming il resto che è già arrivato si vede subito, non come «…».
  assert.equal(risolvi('Costa [[calc: 3000/100 | eur €. Il pulsante', { streaming: true }), 'Costa — €. Il pulsante');
  // Una coda lunghissima di cifre non blocca la pagina: una regex che torna indietro in modo esponenziale non finirebbe.
  const c = costoInUnita(() => risolvi(`x [[calc: ${'1,2.'.repeat(5000)}é`, { streaming: true }), { tetto: 20 });
  assert.ok(c.entro, c.come);
});

// I cambi di riserva come li passa chi risolve i marker (SN_FX.tassiStimatiIn).
const riserva = (tassi) => ({ cambiStimati: Object.entries(tassi).map(([sigla, tasso]) => ({ sigla, tasso })) });

test('una conversione coi cambi di riserva lo dice accanto al risultato', () => {
  const stima = riserva({ INR: 92, USD: 1.08, ISK: 149.7, ILS: 4.0215 });
  assert.equal(risolvi('3000 rupie sono [[calc: 3000/92 | eur]] €.', stima),
    '3000 rupie sono 32,61 € (stima, cambio non aggiornato).');
  // La nota una volta sola, e non se il modello l'ha già detto.
  assert.equal(risolvi('[[calc: 3000/92 | eur]] € e [[calc: 5000/92 | eur]] €', stima),
    '32,61 € (stima, cambio non aggiornato) e 54,35 €');
  assert.equal(risolvi('circa [[calc: 3000/92 | eur]] € (il cambio non è aggiornato)', stima),
    'circa 32,61 € (il cambio non è aggiornato)');
  // Con la valuta davanti la nota sta dopo il numero; in streaming già mentre arriva.
  assert.equal(risolvi('€[[calc: 50/1.08]]', stima), '€46,30 (stima, cambio non aggiornato)');
  assert.equal(risolvi('sono **[[calc: 3000/92 | eur]]** €', { ...stima, streaming: true }),
    'sono **32,61** € (stima, cambio non aggiornato)');
  // Una somma di euro non usa cambi, e coi cambi del giorno non si dice niente.
  assert.equal(risolvi('[[calc: 10+5 | eur]] €', stima), '15,00 €');
  assert.equal(risolvi('[[calc: 3000/92 | eur]] €'), '32,61 €');
  assert.ok(!risolvi('[[calc: 3*1.6093]] km', stima).includes('cambio'));
  // Da euro a un'altra valuta e fra due valute: il tasso c'è, è una conversione.
  assert.equal(risolvi('50 € sono [[calc: 50*92 | valuta]] INR', stima), '50 € sono 4.600,00 INR (stima, cambio non aggiornato)');
  assert.equal(risolvi('[[calc: 100/1.08*92 | valuta]] INR', stima), '8.518,52 INR (stima, cambio non aggiornato)');
});

// #1801.1 — con i cambi di riserva ogni prezzo moltiplicato o diviso diventava «stima, cambio non aggiornato»:
// un conto in euro che non usa nessun cambio è esatto, e non si dichiara stima.
test('un conto in euro che non usa un cambio non è una stima', () => {
  const stima = riserva({ INR: 92, USD: 1.08, ISK: 149.7, ILS: 4.0215 });
  assert.equal(risolvi('Tre biglietti da 12,50 € fanno [[calc: 3*12.5 | eur]] € in tutto.', stima),
    'Tre biglietti da 12,50 € fanno 37,50 € in tutto.');
  assert.equal(risolvi('A testa [[calc: 150/4 | eur]] €', stima), 'A testa 37,50 €');
  assert.equal(risolvi('Con l\'IVA [[calc: 100*1.22 | eur]] €', stima), 'Con l\'IVA 122,00 €');
  assert.equal(risolvi('[[calc: 3*12.5]] €', { ...stima, streaming: true }), '37,50 €');
  // Senza tassi (cambi del giorno, o un vecchio `true`) nessuna nota.
  assert.equal(risolvi('[[calc: 3000/92 | eur]] €', { cambiStimati: [] }), '32,61 €');
  assert.equal(risolvi('[[calc: 3000/92 | eur]] €', { cambiStimati: true }), '32,61 €');
});

// #1801.2 — i cambi salvati un altro giorno nel prompt si accorciano (ISK 150,04 → 150): un conto in euro che ha
// quel numero come prezzo non è una conversione. In euro si arriva dividendo per il tasso.
test('un tasso tondo non fa stima un conto in euro che lo ha come prezzo', () => {
  const stima = riserva({ ISK: 150, HUF: 400, CZK: 25, INR: 92.4 });
  assert.equal(risolvi('La cena da 150 € in quattro fa [[calc: 150/4 | eur]] € a testa.', stima),
    'La cena da 150 € in quattro fa 37,50 € a testa.');
  assert.equal(risolvi('Due notti da 400 € fanno [[calc: 400*2 | eur]] €.', stima), 'Due notti da 400 € fanno 800,00 €.');
  assert.equal(risolvi('Tre da 25 € fanno [[calc: 25*3 | eur]] €', stima), 'Tre da 25 € fanno 75,00 €');
  // La valuta letta dal vicinato vale lo stesso.
  assert.equal(risolvi('€[[calc: 150/4]] a testa', stima), '€37,50 a testa');
  assert.equal(risolvi('[[calc: 400*2]] euro', stima), '800,00 euro');
  // Il tasso tondo usato davvero per convertire resta una stima.
  assert.equal(risolvi('10000 corone sono [[calc: 10000/25 | eur]] €', stima),
    '10000 corone sono 400,00 € (stima, cambio non aggiornato)');
});

// #1801.2 — il conto che converte lo dichiara con la valuta di partenza: anche col tasso arrotondato dal modello
// (92 al posto di 92,4) è una stima, e un numero che somiglia a un tasso non basta a farne una.
test('una conversione si riconosce dalla valuta di partenza, non da un numero vicino a un tasso', () => {
  const stima = riserva({
    INR: 92.4, USD: 1.0815, IDR: 17215.5, GBP: 0.8492, ILS: 4.0215, ZAR: 19.83, SEK: 11.72, CZK: 24.32, HUF: 400,
  });
  const nota = ' (stima, cambio non aggiornato)';
  assert.equal(risolvi('[[calc: 3000/92 | eur da INR]] €', stima), `32,61 €${nota}`);
  assert.equal(risolvi('[[calc: 50/1.08 | eur da USD]] €', stima), `46,30 €${nota}`);
  assert.equal(risolvi('[[calc: 1000000/17200 | EUR da IDR]] €', stima), `58,14 €${nota}`);
  assert.equal(risolvi('50 € sono [[calc: 50*92 | valuta da EUR]] INR', stima), `50 € sono 4.600,00 INR${nota}`);
  assert.equal(risolvi('[[calc: 100/1.08*92 | valuta da USD]] INR', stima), `8.518,52 INR${nota}`);
  // Coi cambi del giorno la dichiarazione non fa nessuna nota.
  assert.equal(risolvi('[[calc: 3000/92 | eur da INR]] €'), '32,61 €');
  // Un numero vicino a un tasso, senza dichiarazione, non è un cambio: rate, IVA, conti in un'altra valuta.
  assert.equal(risolvi('[[calc: 1200/12 | eur]] € al mese', stima), '100,00 € al mese');
  assert.equal(risolvi('[[calc: 1200/24 | eur]] €', stima), '50,00 €');
  assert.equal(risolvi('Senza IVA [[calc: 110/1.1 | eur]] €', stima), 'Senza IVA 100,00 €');
  assert.equal(risolvi('[[calc: 12*3 | valuta]] USD', stima), '36,00 USD');
  assert.equal(risolvi('[[calc: 400/4]] $', stima), '100,00 $');
  // Il tasso copiato tale e quale resta una conversione anche senza dichiarazione, anche se è tondo.
  assert.equal(risolvi('80000 fiorini sono [[calc: 80000/400 | eur]] €', stima), `80000 fiorini sono 200,00 €${nota}`);
  assert.equal(risolvi('[[calc: 50*92.4 | valuta]] INR', stima), `4.620,00 INR${nota}`);
  // Il marker con la dichiarazione, rotto o ancora in arrivo, non lascia pezzi nel testo.
  assert.equal(risolvi('Costa [[calc: 3000/92 | eur da INR. Fine'), 'Costa —. Fine');
  assert.equal(risolvi('Costa [[calc: 3000/92 | eur da I', { streaming: true }), 'Costa …');
});

// #1801.3 — il prezzo della benzina e i fattori esatti (miglio nautico, caloria) hanno tre decimali: chi ha scritto
// il numero nella conversazione dice come leggerlo, e uno che nessuno ha scritto è il punto decimale del prompt.
test('un numero con tre decimali si legge come lo scrive la conversazione', () => {
  const numeriScrittiIn = (utente) => globalThis.SN_CALC.numeriDellaConversazione(utente, []);
  const domanda = numeriScrittiIn([{ role: 'user', content: '40 litri di benzina a 1,879 € al litro quanto fanno?' }]);
  assert.deepEqual(domanda, ['1,879']);
  assert.equal(risolvi('40 litri a 1,879 €/l fanno [[calc: 40*1.879 | eur]] €', { numeriScritti: domanda }),
    '40 litri a 1,879 €/l fanno 75,16 €');
  assert.equal(risolvi('fanno [[calc: 40*1,879 | eur]] €', { numeriScritti: domanda }), 'fanno 75,16 €');
  const nessuno = { numeriScritti: [] };
  assert.equal(risolvi('12 miglia nautiche sono [[calc: 12*1.852]] km', nessuno), '12 miglia nautiche sono 22,224 km');
  assert.equal(risolvi('250 kcal sono [[calc: 250*4.184]] kJ', nessuno), '250 kcal sono 1046 kJ');
  assert.equal(risolvi('[[calc: 40*1.850 | eur]] €', { numeriScritti: ['1,850'] }), '74,00 €');
  // Il punto dell'utente da solo non dice migliaia (#1801.4): resta il trattino, che non è un numero sbagliato.
  const rupie = numeriScrittiIn('quanto fanno 1.299 rupie?');
  assert.equal(risolvi('[[calc: 1.299/92.4 | eur da INR]] €', { numeriScritti: rupie }), '— €');
  // Restano un trattino: la virgola che nessuno ha scritto, i due modi insieme, la conversazione che non si conosce.
  assert.equal(risolvi('[[calc: 3,141*2]]', nessuno), '—');
  assert.equal(risolvi('[[calc: 40*1.879 | eur]] €', { numeriScritti: ['1,879', '1.879'] }), '— €');
  assert.equal(risolvi('[[calc: 40*1.879 | eur]] €'), '— €');
  // Solo i numeri che si leggono in due modi, e interi: migliaia con decimali, milioni e decimali corti no.
  assert.deepEqual(numeriScrittiIn([
    { role: 'user', content: [{ type: 'text', text: '1.234,56 € e 2.500.000 dong, 12,5 km, 11.879 e 1,879.50 $' }] },
    { role: 'filo', text: 'sono 22,224 km' },
  ]), ['11.879', '22,224']);
});

// #1801.3 giro 1 — come leggere «1.879» lo dice l'utente; un testo che ha solo letto il modello (pagina, web, risposte
// di Filo) no: «$3.459» di una pagina americana diventava tremila euro. Gli esempi delle istruzioni non contano.
test('un numero letto dal modello e non scritto dall\'utente non decide da solo come leggere il conto', () => {
  const { numeriDellaConversazione } = globalThis.SN_CALC;
  require(join(ROOT, 'src', 'shared', 'constants.js'));
  const { PROMPTS } = globalThis.SN_CONST;
  const conti = (utente, letti) => ({ numeriScritti: numeriDellaConversazione(utente, letti) });
  const pagina = (t) => [{ role: 'user', content: t }];
  // Copiato com'è da una pagina: vale tre o tremila, come su main.
  assert.equal(risolvi('[[calc: 3.459/1.0815 | eur da USD]] €', conti('e in euro?', pagina('Regular gas averages $3.459 per gallon.'))), '— €');
  assert.equal(risolvi('[[calc: 1.299/92.4 | eur da INR]] €', conti('', pagina('Il biglietto costa 1.299 rupie.'))), '— €');
  // La virgola della pagina diventata il punto del conto: il modello l'ha letta come decimale.
  assert.equal(risolvi('[[calc: 40*1.879 | eur]] €', conti('', pagina('Benzina self 1,879 €/l.'))), '75,16 €');
  assert.equal(risolvi('[[calc: 40*1,879 | eur]] €', conti('', pagina('Benzina self 1,879 €/l.'))), '— €');
  // Lo zero in fondo resta migliaia, come prima; e l'utente vince sulla pagina.
  assert.equal(risolvi('[[calc: 1.500/92.4 | eur da INR]] €', conti('', pagina('Costa 1.500 rupie.'))), '16,23 €');
  assert.equal(risolvi('[[calc: 40*1.879 | eur]] €', conti('a 1,879 € al litro', pagina('Prezzo: $1.879'))), '75,16 €');
  // Una risposta di Filo è un testo letto anche lei.
  assert.equal(risolvi('[[calc: 3.459*2 | valuta]] $', conti('e due?', [{ role: 'filo', text: 'Costa $3.459.' }])), '— $');
  // «non 1.609» delle istruzioni non è un numero di nessuno: il fattore resta un decimale.
  assert.deepEqual(numeriDellaConversazione([], [{ role: 'system', content: PROMPTS.helpStatic() }]), []);
  assert.deepEqual(numeriDellaConversazione(PROMPTS.helpStatic(), []), []);
  assert.equal(risolvi('5 miglia sono [[calc: 5*1.609]] km', conti('quanti km sono 5 miglia?', [{ role: 'system', content: PROMPTS.helpStatic() }])),
    '5 miglia sono 8,045 km');
});

// #1801.4 — chi scrive in inglese o col tastierino mette il punto decimale: «1.879» dell'utente non vale mille volte
// tanto. Lo decide la risposta stessa, che lo scrive con la virgola; dove niente lo decide resta il trattino.
test('il punto dell\'utente da solo non fa migliaia: lo decide come la risposta scrive il numero', () => {
  const { numeriDellaConversazione } = globalThis.SN_CALC;
  require(join(ROOT, 'src', 'shared', 'constants.js'));
  require(join(ROOT, 'src', 'shared', 'contenutoEsterno.js'));
  const conti = (utente, letti = []) => ({ numeriScritti: numeriDellaConversazione(utente, letti) });
  const benzina = conti('40 litri di benzina a 1.879 € al litro quanto fanno?');
  assert.equal(risolvi('40 litri a 1,879 € al litro fanno [[calc: 40*1.879 | eur]] €.', benzina), '40 litri a 1,879 € al litro fanno 75,16 €.');
  // La virgola può anche venire dopo il conto.
  assert.equal(risolvi('Fanno [[calc: 40*1.879 | eur]] €, a 1,879 € al litro.', benzina), 'Fanno 75,16 €, a 1,879 € al litro.');
  // Senza la virgola nella risposta: trattino, non 75.160 €.
  assert.equal(risolvi('Fanno [[calc: 40*1.879 | eur]] €.', benzina), 'Fanno — €.');
  assert.equal(risolvi('12 gallons at $3.459 are [[calc: 12*3.459]] $.', conti('gas is $3.459 a gallon, how much for 12 gallons?')),
    '12 gallons at $3.459 are — $.');
  assert.equal(risolvi('1.299 rupie sono [[calc: 1.299/92.4 | eur da INR]] €', conti('e 1.299 rupie?')), '1.299 rupie sono — €');
  // La virgola che conta è quella fuori dai conti, e solo davanti a un conto col punto.
  assert.equal(risolvi('Fanno [[calc: 40*1.879 | eur]] € ([[calc: 1,879*1]]).', benzina), 'Fanno — € (—).');
  assert.equal(risolvi('a 1,879 € fanno [[calc: 40*1,879 | eur]] €', conti('a 1.879 €?')), 'a 1,879 € fanno — €');
  // Lo zero in fondo resta migliaia, come su main; la virgola della risposta vince anche lì.
  assert.equal(risolvi('[[calc: 1.500/92.4 | eur da INR]] €', conti('1.500 rupie?')), '16,23 €');
  assert.equal(risolvi('a 1,850 € fanno [[calc: 40*1.850 | eur]] €', conti('a 1.850 €?')), 'a 1,850 € fanno 74,00 €');
  // Un messaggio dell'Aiuto con dentro i risultati del web l'ha scritto Filo: la virgola di una pagina inglese
  // («3,459 gallons») non diventa la virgola decimale dell'utente.
  const web = globalThis.SN_CONST.PROMPTS.turnoAutomaticoAiuto({ nota: 'ho cercato sul web', dati: { ricercaWeb: { query: 'gas', results: [{ title: 'Gas', url: 'https://gas.test/', snippet: 'Sold 3,459 gallons today.' }] } }, perCronologia: true });
  assert.ok(numeriDellaConversazione([], [web]).includes('~3,459'), 'il risultato del web non arriva al conto');
  assert.deepEqual(numeriDellaConversazione([web], []), []);
});

// #1801.5 — la virgola che decide il conto può arrivare dopo il conto: mentre la risposta scorre, quel conto è ancora
// aperto («…»), non un numero che non si conosce; il trattino solo a risposta finita.
test('in streaming un conto che si legge in due modi aspetta il resto della risposta', () => {
  const { numeriDellaConversazione } = globalThis.SN_CALC;
  require(join(ROOT, 'src', 'shared', 'constants.js'));
  require(join(ROOT, 'src', 'shared', 'contenutoEsterno.js'));
  const benzina = { numeriScritti: numeriDellaConversazione('e 40 litri a 1.879?', []), streaming: true };
  const pezzi = ['Fanno [[calc: 40*1.879 | eur]] €', ', a 1', ',879 € al litro.'];
  const visti = pezzi.map((_, k) => risolvi(pezzi.slice(0, k + 1).join(''), benzina));
  assert.deepEqual(visti, ['Fanno … €', 'Fanno … €, a 1', 'Fanno 75,16 €, a 1,879 € al litro.']);
  // A risposta finita, senza la virgola, il trattino.
  assert.equal(risolvi('Fanno [[calc: 40*1.879 | eur]] €.', { ...benzina, streaming: false }), 'Fanno — €.');
  // Un conto che non si sa fare resta il trattino anche mentre scorre: il resto della risposta non lo cambia.
  assert.equal(risolvi('Fa [[calc: 3000 rupie / boh]] e poi', { streaming: true }), 'Fa — e poi');
});

// #1801.3 — coi cambi di riserva, una valuta che non è fra loro si converte col cambio trovato sul web: quel conto
// non usa nessun cambio non aggiornato. Da euro conta la valuta d'arrivo.
test('la nota sulla stima va solo alle conversioni da o verso una valuta coi cambi di riserva', () => {
  const stima = riserva({ INR: 92.41, USD: 1.0815, CZK: 24.32 });
  const nota = ' (stima, cambio non aggiornato)';
  assert.equal(risolvi('Al cambio di oggi trovato sul web 2.500.000 dong sono [[calc: 2500000/30500 | eur da VND]] €.', stima),
    'Al cambio di oggi trovato sul web 2.500.000 dong sono 81,97 €.');
  assert.equal(risolvi('100 € sono [[calc: 100*30500 | valuta da EUR]] VND', stima), '100 € sono 3.050.000,00 VND');
  assert.equal(risolvi('100 € sono [[calc: 100*92.41 | valuta da EUR]] INR', stima), `100 € sono 9.241,00 INR${nota}`);
  assert.equal(risolvi('[[calc: 3000/92 | eur da inr]] €', stima), `32,61 €${nota}`);
  // Fra due valute basta una coi cambi di riserva; con l'arrivo scritto col simbolo vale il tasso copiato.
  assert.equal(risolvi('[[calc: 1000000/30500*1.08 | valuta da VND]] USD', stima), `35,41 USD${nota}`);
  assert.equal(risolvi('[[calc: 1000000/30500*1.0815 | valuta da VND]] $', stima), `35,46 $${nota}`);
  assert.equal(risolvi('[[calc: 1000000/30500*25 | valuta da VND]] Kč', stima), '819,67 Kč');
});
