// Il testo di un PDF nel lettore (#3490): la parola spezzata a fine riga si ritrova intera, e il numerino porta alla nota.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

createRequire(import.meta.url)('../../src/shared/testoPdf.js');
const T = globalThis.SN_TESTO_PDF;

test('una parola spezzata a fine riga si cerca, si copia e si mostra intera, con ogni trattino', () => {
  for (const t of ['-', '‐']) {
    const testo = `secondo la buo${t}\nna fede del terzo`;
    const [q] = T.trova(T.normalizza(testo), T.chiave('Buona fede'));
    assert.ok(q, `«${t}»: la ricerca la trova`);
    const r = T.rigaAttorno(testo, q.da, q.a);
    assert.equal(r.prima + r.qui + r.dopo, 'secondo la buona fede del terzo');
    assert.equal(T.pulisciCopia(testo), 'secondo la buona fede del terzo');
  }
});

test('copiando si uniscono le righe di un capoverso; quelle di una tabella e di un indirizzo restano righe', () => {
  const riga = (y, ...celle) => celle.map(([x, str], i) => ({ str, height: 11, width: str.length * 5, hasEOL: i === celle.length - 1, transform: [11, 0, 0, 11, x, y] }));
  const pezzi = [
    ...riga(740, [60, 'Fascia F1'], [300, '31 kWh'], [450, '7,20']),
    ...riga(720, [60, 'Fascia F2'], [300, '62 kWh'], [450, '14,20']),
    ...riga(690, [60, 'Mario Rossi']), ...riga(676, [60, 'Via Giuseppe Garibaldi 12']), ...riga(662, [60, '20121 Milano']),
    ...riga(656, [340, 'Anna Bianchi']), ...riga(642, [340, 'Via Garibaldi 12']), ...riga(628, [340, '20121 Milano MI']),
    ...riga(660, [60, 'Assistenza clienti 800 123 456, dalle 8 alle 20']), ...riga(646, [60, 'IBAN IT60 X054 2811 1010 0000 0123 456']),
    ...riga(630, [60, 'Il venditore consegna la cosa entro il termine pattuito fra le parti e, in man-']),
    ...riga(616, [60, 'canza, entro un termine congruo che tenga conto degli usi e della natura del']),
    ...riga(602, [60, 'bene venduto.']),
    ...riga(588, [60, 'La disciplina non si applica.']),
  ];
  assert.equal(T.pulisciCopia(T.capoversi(T.testoDiPagina(pezzi), pezzi)), ['Fascia F131 kWh7,20', 'Fascia F262 kWh14,20', 'Mario Rossi', 'Via Giuseppe Garibaldi 12', '20121 Milano',
    'Anna Bianchi', 'Via Garibaldi 12', '20121 Milano MI', 'Assistenza clienti 800 123 456, dalle 8 alle 20', 'IBAN IT60 X054 2811 1010 0000 0123 456',
    'Il venditore consegna la cosa entro il termine pattuito fra le parti e, in mancanza, entro un termine congruo che tenga conto degli usi e della natura del bene venduto.',
    'La disciplina non si applica.'].join('\n'));
});

test('il testo coi segni di pagina si rilegge con le stesse pagine, anche le vuote', () => {
  assert.deepEqual(T.daSegni(T.conSegni(['Uno\n\nancora', '', 'Tre'])), [{ p: 1, testo: 'Uno\n\nancora' }, { p: 2, testo: '' }, { p: 3, testo: 'Tre' }]);
});

test('il numerino in alto porta alla sua nota; un esponente e un\'unità di misura no', () => {
  const pezzo = (str, x, y, height, hasEOL = false) => ({ str, height, hasEOL, transform: [height, 0, 0, height, x, y] });
  const dove = (pezzi) => {
    const testo = T.testoDiPagina(pezzi);
    return T.rimandi(testo, pezzi).filter((r) => r.tipo === 'nota').map((r) => T.arrivo(r, [testo], { p: 1, da: r.da })).filter(Boolean)
      .map((d) => testo.slice(d.da, d.da + 10));
  };
  const nota = pezzo('7. Bianchi, Il contratto', 60, 80, 8);
  assert.deepEqual(dove([pezzo('Le parti cooperano', 60, 760, 12), pezzo('7', 170, 765, 7, true), nota]), ['7. Bianchi']);
  assert.deepEqual(dove([pezzo('una stanza di 20 m', 60, 760, 12), pezzo('7', 170, 765, 7, true), nota]), []);
  assert.deepEqual(dove([pezzo('Capitolo', 60, 760, 12), pezzo('7', 170, 760, 7, true), nota]), [], 'sulla riga è un numero qualunque');
});
