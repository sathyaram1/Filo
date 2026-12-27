// Unit test dei testi che i ruoli delle routine ricevono.
//
// PERCHÉ CONTA
//   Un ruolo consegnato con un buco dentro lavora senza una parte delle regole
//   e nessuno se ne accorge: il pezzo condiviso che manca già fermava, ma un
//   richiamo che lo strumento non sa espandere (annidato, o in coda a una riga)
//   passava intatto nel testo consegnato, al posto delle regole che doveva
//   portare. E una regola copiata in due testi di ruolo diventa due regole
//   diverse alla prima correzione: è il motivo per cui i pezzi condivisi
//   esistono.
//   I criteri con cui si giudica un lavoro stanno in un file solo e valgono
//   per chi lo fa e per chi lo verifica: il documento comune del progetto, che
//   guida i giri locali, deve rimandare lì invece di tenerne una copia più
//   corta.

import '../helpers/senzaSessione.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { PULIZIA_E_CORREZIONI, SPIE_DEL_RUOLO, CHI_CORREGGE_DETTO, spieNelTesto } from '../helpers/formule-vietate.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RUOLI = join(ROOT, 'routines', 'roles');
const { espandiInclusioni } = await import('../../scripts/lib/role-text.mjs');
const { readRoleInstructions } = await import('../../scripts/dispatch.mjs');

function cartellaConPezzi() {
  const d = cartellaTemporanea('testi-ruolo');
  writeFileSync(join(d, '_esterno.md'), 'inizio\n<!-- includi: _interno.md -->\nfine');
  writeFileSync(join(d, '_interno.md'), 'LE REGOLE CHE CONTANO');
  return d;
}

test('ogni ruolo riceve un testo intero, senza richiami rimasti dentro', () => {
  for (const ruolo of ['new-work', 'fixer', 'verifier', 'secaudit', 'risposta', 'smistamento', 'halt']) {
    const testo = readRoleInstructions(ruolo);
    assert.ok(testo.length > 400, `il ruolo ${ruolo} riceve un testo vuoto`);
    assert.ok(!/<!--\s*includi:/i.test(testo), `richiamo non espanso nel testo del ruolo ${ruolo}`);
  }
});

// I giri stretti (chiusura, riallineamento) cambiano il PERIMETRO, non il metro:
// livelli, formato della critica, registrazione e seguito sono gli stessi del
// giro pieno, parola per parola, o tre verificatori danno tre livelli diversi.
test('gli ambiti della verifica condividono livelli, critica e registrazione', () => {
  const pieno = readRoleInstructions('verifier');
  const coda = (t) => t.slice(t.indexOf('## Il livello e la sede di ogni rilievo'));
  assert.ok(coda(pieno).includes('--record-verifier') && coda(pieno).includes('## Dopo la registrazione'));
  // Il mandato corto della classe «nascosto» (#2506) cambia le domande, non il metro.
  for (const scope of ['chiusura', 'riallineamento', 'corto']) {
    const t = readRoleInstructions('verifier', { scope });
    assert.ok(t.length > 400 && !/<!--\s*includi:/i.test(t), `testo dell'ambito ${scope} vuoto o con un richiamo dentro`);
    assert.notEqual(t, pieno, `l'ambito ${scope} riceve il testo del giro pieno`);
    assert.equal(coda(t), coda(pieno), `l'ambito ${scope} ha un metro suo`);
    assert.match(t, /Perimetro di questo giro/, 'il testo dice dove trovare il perimetro');
    // Un rilievo fuori dal perimetro è esterno, e dal #2339 un esterno non prende livello.
    assert.doesNotMatch(t, /massimo livello 1/, 'fuori perimetro non vale più «al massimo 1»');
    assert.match(t, /\[e\]/, 'il testo spiega la sede esterna');
    assert.doesNotMatch(t, /\[0[iev]|\[\d[ve]\??!?\]/, 'la scala vecchia (lo 0, il vicino, l\'esterno col livello) non s\'insegna più');
  }
  assert.equal(readRoleInstructions('verifier', { scope: 'inventato' }), pieno, 'un ambito sconosciuto vale pieno');
});

// Chi verifica dà i livelli con misura solo se non sa cosa ne seguirà: le spie
// stanno in tests/helpers/formule-vietate.mjs, e ogni superficie le prende da lì.
test('ogni ambito della verifica riceve un testo che passa le spie del ruolo', () => {
  assert.ok(SPIE_DEL_RUOLO.length > 5);
  for (const scope of ['pieno', 'chiusura', 'riallineamento']) {
    const t = readRoleInstructions('verifier', { scope });
    assert.deepEqual(spieNelTesto(t), [], `ambito ${scope}: frase da riscrivere (spie di tests/helpers/formule-vietate.mjs)`);
  }
});

// Documenti e commenti dei file di prova vanno a capo negli stessi punti: una frase presa in un posto è presa nell'altro.
test('un paragrafo nuovo e ogni segno d\'elenco aprono una frase nuova nei documenti e nei commenti', async () => {
  const { unisciDocumento, pezziDelFile } = await import('../helpers/formule-vietate.mjs');
  for (const segno of ['-', '*', '>', '|', '#', '1.', '2)']) {
    const doc = `prima riga\ncontinua\n${segno} voce\ncontinua anche lei\n\ndopo il vuoto`;
    const blocchi = unisciDocumento(doc).split('\n');
    const commenti = pezziDelFile(doc.split('\n').map((r) => `// ${r}`).join('\n')).map((p) => p.testo.trim()).filter(Boolean);
    assert.deepEqual(commenti, blocchi, `segno «${segno}»`);
  }
});

// Vale anche per ciò che si incontra senza cercarlo fuori dal ruolo (documenti nominati da CLAUDE.md o dai testi
// di chi verifica, compito locale, aiuto, intestazioni degli strumenti), letto unito perché una frase va a capo dove capita.
test('le formule vietate prendono le frasi che lo dicono e lasciano stare quelle legittime', async () => {
  const { svela, TITOLI, ESEMPI, pezziDelFile } = await import('../helpers/formule-vietate.mjs');
  // I messaggi dicono quale esempio, non il suo testo: si stampano a chiunque li faccia scattare (feedback #794.4).
  ESEMPI.titoliVietati.forEach((t, i) => assert.ok(TITOLI.some((r) => r.test(t)), `titolo non preso: titoliVietati[${i}]`));
  ESEMPI.titoliLegittimi.forEach((t, i) => assert.ok(!TITOLI.some((r) => r.test(t)), `titolo preso per sbaglio: titoliLegittimi[${i}]`));
  ESEMPI.vietati.forEach((f, i) => assert.ok(svela(f).length, `non presa: vietati[${i}]`));
  ESEMPI.legittimi.forEach((f, i) => assert.ok(!svela(f).length, `presa per sbaglio: legittimi[${i}]`));
  ESEMPI.commentiVietati.forEach((c, i) => assert.ok(pezziDelFile(c).some((p) => svela(p.testo).length), `commento non preso: commentiVietati[${i}]`));
});

test('la sentinella dei file di prova legge anche il nome del file, coi trattini fatti spazi', async () => {
  const { colpeDelFile, ESEMPI } = await import('../helpers/formule-vietate.mjs');
  const corpo = "test('un caso qualunque', () => {});\n";
  for (const n of ESEMPI.nomiDiFileVietati) assert.deepEqual(colpeDelFile(n, corpo), [`${n}: il nome del file`]);
  for (const n of ESEMPI.nomiDiFileLegittimi) assert.deepEqual(colpeDelFile(n, corpo), [], `nome preso per sbaglio: ${n}`);
});

// Si stampano anche i titoli dei gruppi, delle prove segnate o saltate, quelli andati a capo e i messaggi dei controlli.
test('la sentinella dei file di prova legge i titoli in ogni forma e i messaggi dei controlli', async () => {
  const { colpeDelFile, ESEMPI } = await import('../helpers/formule-vietate.mjs');
  ESEMPI.corpiVietati.forEach((c, i) => assert.ok(colpeDelFile('x.test.mjs', c).length === 1, `non preso: corpiVietati[${i}]`));
  ESEMPI.corpiLegittimi.forEach((c, i) => assert.ok(!colpeDelFile('x.test.mjs', c).length, `preso per sbaglio: corpiLegittimi[${i}]`));
  const aCapo = ESEMPI.corpiVietati[3];
  assert.ok(colpeDelFile('x.test.mjs', aCapo)[0] === `x.test.mjs:2: ${aCapo.split('\'')[1]}`, 'il titolo andato a capo si legge alla sua riga');
});

// Le frasi stanno in tests/helpers/formule-vietate-esempi.mjs: qui la camminata le prenderebbe per frasi del file.
const ESEMPI_794 = async () => (await import('../helpers/formule-vietate-esempi.mjs')).ESEMPI;

test('la sentinella prende il passivo, altri verbi, il presente oltre la virgola, il nome e il tu, e lascia i ruoli in elenco', async () => {
  const { svela } = await import('../helpers/formule-vietate.mjs');
  const E = await ESEMPI_794();
  assert.deepEqual(E.altreFormeVietate.map((f, i) => (svela(f).length ? null : i)).filter((i) => i !== null), [], 'altreFormeVietate non prese');
  assert.deepEqual(E.altreFormeLegittime.map((f, i) => (svela(f).length ? i : null)).filter((i) => i !== null), [], 'altreFormeLegittime prese per sbaglio');
});

test('la regola dei titoli prende lo stesso annuncio con altri verbi e lascia le prove dei testi accorciati', async () => {
  const { TITOLI } = await import('../helpers/formule-vietate.mjs');
  const E = await ESEMPI_794();
  const preso = (t) => TITOLI.some((r) => r.test(t));
  assert.deepEqual(E.titoliConAltriVerbi.map((t, i) => (preso(t) ? null : i)).filter((i) => i !== null), [], 'titoliConAltriVerbi non presi');
  assert.deepEqual(E.titoliDiTestiAccorciati.map((t, i) => (preso(t) ? i : null)).filter((i) => i !== null), [], 'titoliDiTestiAccorciati presi per sbaglio');
});

test('un titolo o un messaggio messo in una costante, o preso da un elenco su cui gira un ciclo, si legge come gli altri', async () => {
  const { colpeDelFile } = await import('../helpers/formule-vietate.mjs');
  const E = await ESEMPI_794();
  assert.deepEqual(E.corpiConCostanti.map((c, i) => (colpeDelFile('x.spec.mjs', c).length ? null : i)).filter((i) => i !== null), [], 'corpiConCostanti non presi');
  assert.deepEqual(E.corpiConCostantiLegittimi.map((c, i) => (colpeDelFile('x.spec.mjs', c).length ? i : null)).filter((i) => i !== null), [], 'corpiConCostantiLegittimi presi per sbaglio');
  // La riga è quella dove il titolo si stampa, non quella della costante.
  assert.match(colpeDelFile('x.spec.mjs', E.corpiConCostanti[0])[0], /^x\.spec\.mjs:2: /);
});

test('un commento in coda a una riga di codice che continua sotto si legge come una frase sola', async () => {
  const { svela, pezziDelFile } = await import('../helpers/formule-vietate.mjs');
  const E = await ESEMPI_794();
  for (const c of E.commentiInCoda) assert.ok(pezziDelFile(c).some((p) => svela(p.testo).length), 'commentiInCoda non preso');
});

// Un documento si nomina col percorso o, per quelli in cima al repo, anche senza estensione («SPEC-DOMANDE § 3.1», #794.4).
function documentiNominati(testo) {
  const nomi = [
    ...(testo.match(/[\w./-]+\.(?:md|txt)\b/g) || []),
    ...(testo.match(/\b[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+\b(?!\.)/g) || []).map((n) => `${n}.md`),
  ];
  return nomi.filter((n) => resolve(ROOT, n).startsWith(ROOT + sep) && existsSync(resolve(ROOT, n)));
}

test('documenti nominati da CLAUDE.md o dai testi di chi verifica, aiuto, compito locale e intestazioni degli strumenti passano le formule vietate', async () => {
  const { svela, unisciDocumento } = await import('../helpers/formule-vietate.mjs');
  const { testoLavoroServer, usageText } = await import('../../scripts/dispatch.mjs');
  const { buildVerifierBrief } = await import('../../scripts/verify-local.mjs');
  const testi = [
    ...['pieno', 'chiusura', 'riallineamento'].map((scope) => [`ruolo verifier, ambito ${scope}`, readRoleInstructions('verifier', { scope })]),
    ['lavoro server', testoLavoroServer({ clone: '/clone' })],
    ['compito del giro locale', buildVerifierBrief({ request: 'fai X', branch: 'claude/x', recipe: readRoleInstructions('verifier'), history: [] })],
    ['aiuto di dispatch', usageText()],
  ];
  const daComune = documentiNominati(readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8'));
  const daiTesti = testi.flatMap(([, t]) => documentiNominati(t));
  const nominati = [...new Set(['CLAUDE.md', ...daComune, ...daiTesti])];
  for (const n of ['FEEDBACK-STATES.md', 'docs/ROUTINE-AUTH-SPEC.md', 'docs/SPEC-RIDISEGNO-MAX.md', 'routines/roles/_criteri-verifica.md']) {
    assert.ok(daComune.includes(n), `${n} non risulta più fra i documenti nominati da CLAUDE.md: la lettura dei nomi si è rotta`);
  }
  assert.ok(daiTesti.includes('SPEC-DOMANDE.md'), 'SPEC-DOMANDE.md non risulta più fra i documenti nominati dal testo di chi verifica: la lettura dei nomi si è rotta');
  const intestazione = (f) => {
    const righe = [];
    for (const r of readFileSync(join(ROOT, f), 'utf8').split('\n')) {
      if (!/^\s*(\/\/|$)/.test(r)) break;
      righe.push(r.replace(/^\s*\/\/\s?/, ''));
    }
    assert.ok(righe.join('\n').trim().length > 500, `intestazione di ${f} vuota: la lettura si è rotta`);
    return righe.join('\n');
  };
  const superfici = [
    ...testi,
    ...nominati.map((n) => [n, readFileSync(resolve(ROOT, n), 'utf8')]),
    ...['scripts/dispatch.mjs', 'scripts/verify-local.mjs', 'scripts/routine-channel.mjs'].map((f) => [`intestazione di ${f}`, intestazione(f)]),
  ];
  const colpevoli = [];
  for (const [nome, testo] of superfici) {
    const unito = unisciDocumento(testo);
    const m = unito.match(PULIZIA_E_CORREZIONI);
    const presi = [...svela(unito), ...(m ? [{ indice: m.index, testo: m[0] }] : [])];
    for (const p of presi) colpevoli.push(`${nome}: «${unito.slice(Math.max(0, p.indice - 30), p.indice + p.testo.length + 10)}»`);
  }
  assert.deepEqual(colpevoli, [], 'frasi da riscrivere');
});

test('un pezzo condiviso dentro un altro viene espanso', () => {
  const d = cartellaConPezzi();
  try {
    assert.match(espandiInclusioni('<!-- includi: _esterno.md -->', d), /LE REGOLE CHE CONTANO/);
  } finally { togliCartella(d); }
});

test('un richiamo che non si sa espandere ferma, invece di passare intatto', () => {
  const d = cartellaConPezzi();
  try {
    assert.throws(() => espandiInclusioni('coda della riga <!-- includi: _interno.md -->', d), /non espanso/);
    // Un anello fra due pezzi non gira all'infinito: si ferma come gli altri.
    writeFileSync(join(d, '_interno.md'), '<!-- includi: _esterno.md -->');
    assert.throws(() => espandiInclusioni('<!-- includi: _esterno.md -->', d), /non espanso/);
  } finally { togliCartella(d); }
});

test('un pezzo condiviso che manca ferma', () => {
  const d = cartellaConPezzi();
  try {
    assert.throws(() => espandiInclusioni('<!-- includi: _assente.md -->', d), /manca il pezzo condiviso/);
  } finally { togliCartella(d); }
});

test('nessuna regola scritta due volte in due testi di ruolo', () => {
  const doppie = [];
  const visto = new Map();
  for (const f of readdirSync(RUOLI).filter((n) => n.endsWith('.md'))) {
    const t = readFileSync(join(RUOLI, f), 'utf8').replace(/\r/g, '');
    for (const frase of t.split(/(?<=[.:;])\s+/)) {
      const n = frase.replace(/\s+/g, ' ').trim();
      if (n.length < 80 || n.startsWith('```')) continue;
      if (visto.has(n) && visto.get(n) !== f) doppie.push(`${visto.get(n)} + ${f}: ${n.slice(0, 70)}…`);
      else visto.set(n, f);
    }
  }
  assert.deepEqual(doppie, [], 'un pezzo condiviso si scrive una volta sola');
});

// La rete qui sopra vede solo le copie identiche. Una regola RISCRITTA con
// altre parole le passa sotto, e si è già ripresentata così. Qui si conta,
// dentro il testo che ogni ruolo riceve davvero, quante volte viene spiegata
// la stessa cosa: due spiegazioni sono due regole che divergeranno.
test('dentro un testo di ruolo la stessa regola non viene spiegata due volte', () => {
  const RUOLI_LAVORANTI = ['verifier', 'new-work', 'fixer', 'secaudit', 'risposta', 'smistamento'];
  // Ogni voce: il segno che riconosce la spiegazione, e cosa spiega.
  const UNA_VOLTA = [
    [/rombo/g, 'dove l\'owner apre un trade-off segnalato'],
    [/testo di ritorno/gi, 'il testo di ritorno non è un canale'],
  ];
  const doppie = [];
  for (const ruolo of RUOLI_LAVORANTI) {
    const t = readRoleInstructions(ruolo);
    for (const [segno, cosa] of UNA_VOLTA) {
      const n = (t.match(segno) || []).length;
      if (n > 1) doppie.push(`${ruolo}: ${cosa}, ${n} volte`);
    }
  }
  assert.deepEqual(doppie, [], 'la spiegazione sta nel pezzo condiviso, e il ruolo lo richiama');
});

// La chiusura «già risolto» la consegnano il primo lavoro e la ripresa. Con due copie, un cambio del comando o della
// regola dei doppioni in una sola faceva consegnare la ripresa nella forma vecchia, e il server la rifiutava (#2427.1).
// La rete delle frasi identiche non la vede: comincia con un blocco di codice.
test('la chiusura «già risolto» sta in un pezzo solo, e la ricevono primo lavoro e ripresa', () => {
  const COMANDO = /--reason gia_risolto/g;
  const dove = readdirSync(RUOLI).filter((n) => n.endsWith('.md'))
    .filter((n) => readFileSync(join(RUOLI, n), 'utf8').includes('--reason gia_risolto'));
  assert.deepEqual(dove, ['_chiudi-gia-risolto.md']);
  for (const [chi, testo] of [['primo lavoro', readRoleInstructions('new-work')], ['ripresa', readRoleInstructions('fixer', { caso: 'ripresa' })]]) {
    const t = testo.replace(/\s+/g, ' ');
    assert.equal((t.match(COMANDO) || []).length, 1, `${chi}: il comando una volta sola`);
    assert.match(t, /--doppione-di <numero dell'originale>/, `${chi}: la forma del doppione`);
    assert.match(t, /se rifiuta \(exit 4\), lavora il feedback come sempre/, `${chi}: cosa fare se il server rifiuta`);
  }
});

test('i criteri di consegna sono gli stessi in locale e nelle routine', () => {
  const comune = readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8');
  assert.ok(comune.includes('_criteri-verifica.md'),
    'il documento comune non rimanda ai criteri condivisi: chi consegna in locale userebbe un altro elenco');
  const primo = readRoleInstructions('new-work');
  const verifica = readRoleInstructions('verifier');
  const elenco = (t) => t.slice(t.indexOf('1. **La lamentela.**'), t.indexOf('non una pezza sulla porta vista.'));
  assert.ok(elenco(primo).length > 500);
  assert.equal(elenco(primo), elenco(verifica));
});

// Le prove dei rilievi messi da parte escono in un passo a parte, subito dopo la risposta alla critica: da lì una
// prova rossa tolta ferma sempre la consegna. Un testo che le rimanda al commit della correzione riapre la porta.
test('le prove dei rilievi messi da parte escono nella pulizia, non nel commit della correzione', async () => {
  const { verifierReplyText } = await import('../../scripts/dispatch.mjs');
  const { codaText } = await import('../../scripts/verify-local.mjs');
  const messo = [{ level: 1, sede: 'i', text: 'il bordo è freddo', priority: 1, num: '#9.1' }];
  const superfici = [
    ...readdirSync(RUOLI).filter((n) => n.endsWith('.md')).map((n) => [n, readFileSync(join(RUOLI, n), 'utf8')]),
    ['risposta del server (routine)', verifierReplyText({ outcome: 'fix', phase2: { findings: [{ level: 2, text: 'rotto' }], derived: messo } })],
    ['coda del giro locale', codaText({ findings: [{ level: 2, text: 'rotto' }], derived: messo, external: [], budgets: {}, branch: 'claude/x' })],
  ];
  for (const [nome, testo] of superfici) {
    const t = testo.replace(/\s+/g, ' ');
    assert.doesNotMatch(t, /stesso commit della correzione[^.]*messi da parte|le toglie chi corregge/i, `${nome}: rimanda la pulizia a chi corregge`);
    assert.ok(!CHI_CORREGGE_DETTO.test(t), `${nome}: frase da riscrivere (tests/helpers/formule-vietate.mjs)`);
  }
  const [, risposta] = superfici.at(-2);
  const [, coda] = superfici.at(-1);
  assert.match(readRoleInstructions('verifier'), /--record-pulizia/, 'chi registra la critica sa che la pulizia tocca a lui');
  assert.match(risposta, /--record-pulizia/);
  assert.match(coda, /verify-local\.mjs pulizia/);
  for (const t of [risposta, coda]) assert.match(t.replace(/\s+/g, ' '), /ancora rossa non si toglie e non si cambia mai/);
});

// La pulizia riconosce la prova di un rilievo dal numero nel nome. Come si nomina lo spiega un testo solo, quello che
// ricevono chi verifica in cloud e in locale; le risposte ripetono il numero davanti a ogni rilievo.
test('come si nomina una prova del giro lo spiega un testo solo, e le risposte danno i numeri', async () => {
  const { verifierReplyText } = await import('../../scripts/dispatch.mjs');
  const { codaText, buildVerifierBrief } = await import('../../scripts/verify-local.mjs');
  const dove = readdirSync(RUOLI).filter((n) => n.endsWith('.md'))
    .filter((n) => /r<n>/.test(readFileSync(join(RUOLI, n), 'utf8')));
  assert.deepEqual(dove, ['_critica-e-livelli.md']);
  const ruolo = readRoleInstructions('verifier');
  assert.equal((ruolo.match(/`r<n>` è il numero del rilievo/g) || []).length, 1);
  const brief = buildVerifierBrief({ request: 'fai X', branch: 'claude/x', recipe: ruolo, history: [] });
  const primaDellaRicetta = brief.slice(0, brief.indexOf(ruolo));
  assert.doesNotMatch(primaDellaRicetta, /giro<k>-[^r]/, 'il compito locale non ha una sua forma del nome: rimanda alla ricetta');
  assert.match(primaDellaRicetta, /Come si chiamano lo dice la\s+recipe/);
  const messo = [{ level: 1, sede: 'i', text: 'il bordo è freddo', priority: 1, num: '#9.1', n: 2 }];
  const risposta = verifierReplyText({ outcome: 'fix', phase2: { findings: [{ level: 2, text: 'rotto', n: 1 }], derived: messo } });
  const coda = codaText({ findings: [{ level: 2, text: 'rotto', n: 1 }], derived: messo, external: [], budgets: {}, branch: 'claude/x' });
  for (const t of [risposta, coda]) {
    assert.match(t, /- r1 \[2i\] rotto/);
    assert.match(t, /- r2 \[1i\] il bordo è freddo/);
  }
});

// Un `git push` lanciato a mano in cloud resta fermo sul controllo dei permessi, che nessuno approva: la sessione di
// #1776 è rimasta così per ore, quattro volte (#1797). Nessun testo che un ruolo o un agente riceve lo chiede; la sola
// riga che lo nomina è la regola che lo vieta, nel contratto dei worker.
test('nessun ruolo chiede un git push a mano: lo nomina solo la regola che lo vieta', () => {
  const AGENTI = join(ROOT, '.claude', 'agents');
  const superfici = [
    ...readdirSync(RUOLI).filter((n) => n.endsWith('.md')).map((n) => [n, join(RUOLI, n)]),
    ...readdirSync(AGENTI).filter((n) => n.endsWith('.md')).map((n) => [`agente ${n}`, join(AGENTI, n)]),
  ];
  const PUSH = /\bgit\s+(?:-C\s+(?:"[^"]*"|\S+)\s+|-c\s+\S+\s+)*push\b/g;
  const regola = (t) => t.slice(t.indexOf('## Niente push a mano'), t.indexOf('\n## ', t.indexOf('## Niente push a mano') + 1));
  const fuori = [];
  for (const [nome, file] of superfici) {
    const t = readFileSync(file, 'utf8').replace(/\r/g, '');
    const ammessa = nome === '_contratto-worker.md' ? regola(t) : '';
    const resto = ammessa ? t.replace(ammessa, '') : t;
    for (const m of resto.matchAll(PUSH)) fuori.push(`${nome}: …${resto.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ')}…`);
  }
  assert.deepEqual(fuori, [], 'un push lo fanno il salvataggio e il rilascio; la riproduzione di git va in un unit test');
  for (const ruolo of ['new-work', 'fixer', 'verifier', 'secaudit', 'risposta', 'smistamento']) {
    const t = readRoleInstructions(ruolo).replace(/\s+/g, ' ');
    assert.match(t, /## Niente push a mano/, `${ruolo}: manca la regola`);
    assert.match(t, /git init --bare/, `${ruolo}: la strada al posto del push`);
    assert.match(t, /guasto: permessi <programma>/, `${ruolo}: un comando negato è un guasto`);
  }
  // La sentinella vede anche le forme che un ruolo potrebbe scrivere.
  for (const s of ['git push origin x', 'git -C "/tmp/a b" push', 'git -c x=y push --dry-run']) assert.ok(new RegExp(PUSH.source).test(s), s);
  assert.ok(!new RegExp(PUSH.source).test('git-server push "<CLONE>" <ramo>'), 'il push del server passa dal canale');
});

// Anche la risposta del server che dispatch stampa è un'istruzione del ruolo: la pulizia dopo un «pass» la spedisce il
// rilascio, e un «spingi» manderebbe chi verifica sullo stesso permesso che nessuno approva (#1797).
test('la risposta a una verifica superata con derivati non chiede un push a mano', async () => {
  const { verifierReplyText } = await import('../../scripts/dispatch.mjs');
  const reply = { outcome: 'pass', derived: [{ level: 1, sede: 'i', text: 'bordo freddo', priority: 1, num: '#7.1', n: 1 }] };
  // Anche quando le prove del giro non sono uscite da sé e tocca a chi verifica toglierle.
  for (const tolte of [{ ok: true, tolte: ['x'], motivo: '' }, { ok: false, tolte: [], motivo: 'git muto' }]) {
    assert.doesNotMatch(verifierReplyText(reply, 'x', tolte), /\bspingi\b|\bgit\s+push\b/i);
  }
});

// Il worker spostato in sottofondo si veglia: senza, chi guida chiude il turno e aspetta una notifica che da un worker
// fermo su un permesso non arriva mai (#1797). La regola è una, in un pezzo condiviso, per le due sessioni che guidano.
test('chi guida il giro veglia il worker in sottofondo, e la notifica di fine non decide niente', async () => {
  const { espandiInclusioni: espandi } = await import('../../scripts/lib/role-text.mjs');
  for (const f of ['orchestrator.md', 'sessione.md']) {
    const t = espandi(readFileSync(join(RUOLI, f), 'utf8'), RUOLI).replace(/\s+/g, ' ');
    assert.match(t, /node scripts\/routine-channel\.mjs veglia <biglietto>/, `${f}: il comando della veglia`);
    assert.match(t, /\*\*exit 3\*\*: era fermo da venti minuti/, f);
    assert.match(t, /La notifica di fine del worker non fa ripartire niente/, f);
    assert.doesNotMatch(t, /aspetta la notifica di fine|la notifica di fine del worker ti risveglia/i, `${f}: la regola vecchia è rimasta`);
  }
});
