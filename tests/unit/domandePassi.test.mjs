// #1972: i passi che toccano all'owner in una domanda (SN_DOMANDE, SPEC-DOMANDE § 3.1): cosa accetta la validazione,
// quali link si aprono, e come li stampa domanda.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { formattaDomanda, formattaVive } from '../../scripts/domanda.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'feedbackAttese.js'));
require(join(ROOT, 'src', 'shared', 'domande.js'));
const D = globalThis.SN_DOMANDE;

const RAMO = 'https://github.com/sathyaram1/Filo/tree/worker/x';
const PASSI = [
  { testo: 'Apra il ramo su GitHub.', link: RAMO, opzione: 0 },
  { testo: 'Sposti suite.yml nella cartella delle automazioni.', opzione: 0 },
];
const domanda = (extra = {}) => ({
  titolo: 'Accendere la nuova automazione', priorita: 'importante', problema: 'Deve scegliere se accenderla.',
  opzioni: [
    { testo: 'Accenderla', pro: 'Prova ogni fusione.', contro: 'Serve un passo suo.', azione: { tipo: 'riprendi', feedbackId: 'f1' } },
    { testo: 'Lasciar stare', pro: 'Niente da fare.', contro: 'Resta spenta.', azione: { tipo: 'archivia', feedbackId: 'f1' } },
  ],
  consiglio: { opzione: 0, perche: 'Costa due clic.' }, blocca: true, ...extra,
});
const rifiuto = (passi) => D.validaDomanda(domanda({ passi }));

test('i passi passano la validazione nell\'ordine scritto, col link e l\'opzione; una domanda senza resta com\'era', () => {
  const r = D.validaDomanda(domanda({ passi: PASSI }));
  assert.equal(r.ok, true, r.dettaglio);
  assert.deepEqual(r.domanda.passi, PASSI, 'il nome di un file nei passi è ammesso: l’owner lo deve trovare');
  assert.equal('passi' in D.validaDomanda(domanda()).domanda, false);
});

test('ogni passo ha un testo e la sua opzione, e il rifiuto dice quale passo', () => {
  const casi = [
    ['testo', 'passi_non_validi', 'passi'],
    [{ testo: 'x' }, 'passi_non_validi', 'passi'],
    [[PASSI[0], { link: RAMO, opzione: 0 }], 'passi_non_validi', 'passi[1].testo'],
    [[PASSI[0], { testo: '   ', opzione: 0 }], 'passi_non_validi', 'passi[1].testo'],
    [['Apra GitHub'], 'passi_non_validi', 'passi[0]'],
    [[{ testo: 'Apra GitHub.\nPoi la scheda Actions.', opzione: 0 }], 'passi_non_validi', 'passi[0].testo'],
    [[{ testo: 'Apra GitHub.' }], 'passi_non_validi', 'passi[0].opzione'],
    [[{ testo: 'Apra GitHub.', opzione: 2 }], 'passi_non_validi', 'passi[0].opzione'],
    [[{ testo: 'Apra GitHub.', opzione: '0' }], 'passi_non_validi', 'passi[0].opzione'],
    [[{ testo: 'Apra GitHub.', opzione: 0, url: RAMO }], 'campo_sconosciuto', 'passi[0]'],
    [[{ testo: `Apra ${RAMO}`, opzione: 0 }], 'passi_non_validi', 'passi[0].link'],
    [[{ testo: 'Apra GitHub — poi clicchi.', opzione: 0 }], 'testo_non_per_owner', 'passi[0].testo'],
    [[{ testo: 'a'.repeat(D.TETTI.testoPasso + 1), opzione: 0 }], 'campo_troppo_lungo', 'passi[0].testo'],
    [Array.from({ length: D.TETTI.passi + 1 }, () => PASSI[0]), 'troppi_passi', 'passi'],
  ];
  for (const [passi, errore, campo] of casi) {
    const r = rifiuto(passi);
    assert.equal(r.ok, false, JSON.stringify(passi).slice(0, 80));
    assert.deepEqual([r.errore, r.campo], [errore, campo], r.dettaglio);
  }
  assert.equal(rifiuto(Array.from({ length: D.TETTI.passi }, () => PASSI[0])).ok, true, 'al tetto ci stanno tutti');
});

test('un link si apre solo se è http o https intero, senza password né caratteri che lo mascherano', () => {
  for (const buono of [RAMO, 'http://127.0.0.1:8080/a', 'https://console.firebase.google.com/project/x/overview?a=1#b', 'HTTPS://GitHub.com/a']) {
    assert.equal(D.linkPasso(buono), buono);
    assert.equal(rifiuto([{ testo: 'Apra la pagina.', link: buono, opzione: 0 }]).ok, true, buono);
  }
  const cattivi = ['javascript:alert(1)', 'file:///C:/Windows/System32/calc.exe', 'filo://manage/manage.html', 'data:text/html,x', 'ms-settings:network',
    'github.com/a', '//github.com/a', 'https://', 'https:github.com', 'https://github.com@evil.it/', 'https://u:p@evil.it/', 'https://a.it/ b',
    'https://a.it/\u202egpj.exe', 'https://a.it\\@evil.it', 'java\nscript:alert(1)', `https://a.it/${'a'.repeat(D.TETTI.linkPasso)}`, 42, {}, []];
  for (const cattivo of cattivi) {
    assert.equal(D.linkPasso(cattivo), '', String(cattivo).slice(0, 60));
    const r = rifiuto([{ testo: 'Apra la pagina.', link: cattivo, opzione: 0 }]);
    assert.deepEqual([r.ok, r.campo], [false, 'passi[0].link'], String(cattivo).slice(0, 60));
  }
  // Una domanda salvata con un link che non passa più: il passo resta, il link no.
  assert.deepEqual(D.passiPerOpzione({ passi: [{ testo: 'Apra.', link: 'javascript:alert(1)', opzione: 0 }] }), [{ opzione: 0, passi: [{ testo: 'Apra.', link: '' }] }]);
});

test('i tetti di righe dell\'owner non contano i passi', () => {
  const tanti = Array.from({ length: 12 }, (_, i) => ({ testo: `Passo ${i + 1}: ${'una cosa da cliccare '.repeat(12).trim()}.`, opzione: 0 }));
  const r = D.validaDomanda(domanda({ passi: tanti }));
  assert.equal(r.ok, true, r.dettaglio);
  assert.equal(D.controllaFormaOwner(r.domanda), null);
  assert.notEqual(D.controllaFormaOwner({ ...r.domanda, problema: Array(12).fill('riga').join('\n') }), null, 'il problema invece sì');
});

test('i passi si raccolgono per opzione, numerati da capo, e dicono a quale scelta servono', () => {
  const d = domanda({ passi: [{ testo: 'Secondo giro.', opzione: 1 }, ...PASSI] });
  assert.deepEqual(D.righePassi(d), [
    'Se sceglie l\'opzione 1: Accenderla', '1. Apra il ramo su GitHub.', `   ${RAMO}`, '2. Sposti suite.yml nella cartella delle automazioni.',
    'Se sceglie l\'opzione 2: Lasciar stare', '1. Secondo giro.',
  ]);
  // In un «da fare» i passi sono la cosa stessa: niente titolo per «Fatto».
  assert.deepEqual(D.righePassi({ tipo: 'da_fare', opzioni: [{ testo: 'x' }], passi: [{ testo: 'Apra.', opzione: 0 }] }), ['1. Apra.']);
  for (const vuota of [null, {}, { passi: 'x' }, { passi: [null, { testo: '' }] }]) assert.deepEqual(D.righePassi(vuota), []);
});

test('i caratteri invisibili di una domanda non fidata si rendono visibili anche nei passi', () => {
  const visibile = (s) => s.replace(/\u200b/g, '<U+200B>');
  const passi = [{ testo: 'Apra\u200b il ramo.', link: RAMO, opzione: 0 }];
  assert.deepEqual(D.testiVisibili(domanda({ passi, fiducia: 'non_fidato' }), visibile).passi, [{ testo: 'Apra<U+200B> il ramo.', link: RAMO, opzione: 0 }]);
  assert.equal('passi' in D.senzaTestoNonFidato({ id: 'D-1', ...domanda({ passi, fiducia: 'non_fidato' }) }), false, 'al manutentore il testo non fidato non arriva');
});

test('domanda.mjs mostra i passi sotto le opzioni coi link per esteso, e nelle domande vive di chi smista', () => {
  const d = { id: 'D-154', stato: 'aperta', ...domanda({ passi: PASSI }) };
  const testo = formattaDomanda(d, { f1: { num: '#1' } }, { quando: () => 'ora' });
  const righe = testo.split('\n').map((r) => r.trim());
  const dove = (s) => righe.findIndex((r) => r.startsWith(s));
  assert.ok(dove('Cosa deve fare lei') > righe.findIndex((r) => r.includes('Lasciar stare')), testo);
  assert.ok(righe.includes(RAMO), 'il link è intero, su una riga sua');
  assert.ok(dove('1. Apra il ramo') < dove(RAMO) && dove(RAMO) < dove('2. Sposti suite.yml'), testo);
  assert.match([].concat(formattaVive({ voci: [d], altre: 0 })).join('\n'), /Apra il ramo su GitHub/);
});
