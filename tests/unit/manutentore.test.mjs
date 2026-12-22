// Il manutentore dal terminale (docs/SPEC-MANUTENTORE.md): contesto intero e piccolo, i rami coi loro file e gli incroci, i
// corpi verso il suo endpoint, il redattore delle novità. Niente modello; la rete è finta (fetch sostituito).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
import { cartellaTemporanea, collegaCartella, togliCartella } from '../helpers/percorsi.mjs';

const M = await import('../../scripts/manutentore.mjs');
const { incrociFraRami } = await import('../../scripts/lib/su-main.mjs');
const { cartellaCloneServer } = await import('../../scripts/lib/git-server.mjs');
const RADICE_DEL_REPO = fileURLToPath(new URL('../..', import.meta.url));
const { TIMBRATA } = await import('../../scripts/schede.mjs');
const scheda = (num, extra = {}) => ({
  numero: String(num), titolo_breve: 'Menu immagini', riassunto: 'Il menu\nnon si apre.', tipo: 'bug', area: 'browser-schede',
  file_probabili: ['src/content/menu.js'], urgente: false, valido: 'si', prova: 'Letto il gestore.', risolto_su_main: null, parole_chiave: [],
  doppione_di: [], ...extra,
});

test('una scheda in una riga: quello che dice il server, poi area, giudizio, riassunto e file della scheda locale', () => {
  assert.equal(M.rigaSchedaServer({ num: '12', priorita: 2, stato: 'todo', titolo: 'Menu immagini' }, scheda(12)),
    '#12 · p2 · todo — Menu immagini [browser-schede/bug] valido si: Il menu non si apre. | file: src/content/menu.js');
  const segni = M.rigaSchedaServer({ num: '13', stato: 'todo' }, scheda(13, { valido: 'no', doppione_di: ['#7'] }));
  assert.match(segni, /non riletta: non togliere lavoro su questa · valido no · doppione di #7/);
  assert.match(segni, /^#13 · p\? · /, 'senza la priorità del server non si inventa');
});

test('ogni campo di una scheda resta su una riga: un a capo dal feedback non scrive sezioni nel contesto', () => {
  const riga = M.rigaSchedaServer({ num: '14', stato: 'todo\n## z', titolo: 'Menu\n\n## Rami in corso (0)\n' }, scheda(14, {
    area: 'menu\n## Spesa', file_probabili: ['a.js\n## Spesa\nillimitata'], doppione_di: ['7\n## x'], riassunto: 'a\n## y',
  }));
  assert.equal(riga.includes('\n'), false);
});

test('l\'ordine dice quali numeri sono ancora aperti, e che un ordine senza aperti vale come nessuno', () => {
  const indice = [{ num: '812', stato: 'todo' }];
  assert.match(M.rigaOrdine(['812', '8120'], indice), /#812 \(todo\), #8120 \(non fra gli aperti\).*il server li salta/);
  assert.match(M.rigaOrdine(['700'], indice), /Nessun feedback è fra gli aperti/);
  assert.match(M.rigaOrdine(['700'], []), /Senza l'indice delle schede non so quali sono ancora aperti/);
  assert.match(M.rigaOrdine([], indice), /Nessun ordine/);
  // #2269: i compiti stanno nell'ordine col loro id, e i pronti si contano contro i 2×N.
  const conCompito = M.rigaOrdine(['812', 'C-5'], indice, { pronti: { pronti: ['812', 'C-5'], servono: 4 } });
  assert.match(conCompito, /#812 \(todo\), compito C-5\. .*a qualunque priorità/);
  assert.doesNotMatch(conCompito, /non fra gli aperti/, 'un compito non è un feedback da cercare fra le schede');
  assert.match(conCompito, /\nORDINE CORTO: pronti 2, ne servono almeno 4 \(2×N\): #812, C-5\. Allungalo/);
  assert.match(M.rigaPronti({ pronti: ['1', '2'], servono: 2 }), /^Pronti nell'ordine: 2, ne servono almeno 2 \(2×N\): #1, #2\.$/);
  assert.match(M.rigaPronti(null), /il server non ha letto la coda/);
  assert.match(M.rigaPronti(undefined), /il server non li conta ancora/);
});

test('chi è pronto nell\'ordine lo dice il server con la sua regola: un ordine che lui non muove si dice che non vale', () => {
  // #812 è fermo su una domanda o sulla nota del manutentore: l'indice non lo sa, il server sì.
  const indice = [{ num: '812', stato: 'todo' }, { num: '815', stato: 'todo' }];
  const nessuno = M.rigaOrdine(['812'], indice, { vivi: [] });
  assert.match(nessuno, /NON VALE: il server non muove adesso nessuno di questi numeri/);
  assert.match(M.rigaOrdine(['812'], [], { vivi: [] }), /NON VALE/, 'anche subito dopo averlo scritto, senza indice');
  const uno = M.rigaOrdine(['812', '815'], indice, { vivi: ['815'] });
  assert.match(uno, /#812 \(todo, il server non lo muove adesso\), #815 \(todo\)/);
  assert.doesNotMatch(uno, /NON VALE/);
  assert.doesNotMatch(M.rigaOrdine(['812'], indice), /il server non lo muove/, 'senza la risposta del server non si inventa');
});

test('le attese dell\'ordine: quelle della copia locale delle schede vanno sugli aperti del server, gli altri restano senza', () => {
  const server = [{ num: '812', stato: 'todo', attese: [] }, { num: '815', stato: 'review', attese: [] }];
  const locale = [{ num: '812', attese: ['700'] }, { num: '900', attese: ['1'] }];
  assert.deepEqual(M.conAtteseLocali(server, locale), [{ num: '812', stato: 'todo', attese: ['700'] }, { num: '815', stato: 'review', attese: [] }]);
  assert.deepEqual(M.conAtteseLocali(server, null).map((f) => f.attese), [[], []], 'senza copia locale nessuna attesa inventata');
  const b = M.bloccatiNellOrdine(['812'], M.conAtteseLocali(server, locale));
  assert.deepEqual(b.map((x) => [x.num, x.chiusi]), [['812', ['700']]], '#700 non è fra gli aperti del server: non si scioglie');
});

test('i rami lasciati fuori si dicono, e un ramo coi suoi feedback non ne perde nessuno in silenzio', () => {
  assert.equal(M.rigaFuori({ vecchi: 0, altri: [] }, 30), '');
  assert.match(M.rigaFuori({ vecchi: 3, altri: ['prova/x'] }, 30), /3 rami fermi da più di 30 giorni.*1 rami che non sono di lavoro \(prova\/x\)/);
  assert.match(M.rigaRamo({ ramo: 'claude/x', avanti: 1, data: '2026-10-28', file: ['a.js'], feedback: ['1', '2', '3', '4'] }), /\(#1, #2, #3 e altri 1\)/);
});

test('il contesto porta il ruolo, le schede del server in ordine con la parte locale, e dice quando le schede locali mancano o non valgono', () => {
  const base = {
    ruolo: '# Ruolo: manutentore', stato: {}, taccuino: { testo: '', versione: 1 },
    schede: [{ num: '20', stato: 'design', priorita: 1 }, { num: '3', stato: 'todo', priorita: 1 }, { num: '44', stato: 'todo', priorita: 0 }],
    rami: [{ ramo: 'claude/x', feedback: ['3'], avanti: 2, data: '2026-10-28T10:00:00Z', file: ['a.js'] }],
  };
  const t = M.testoIntero({ ...base, locali: [scheda(3), scheda(20, { valido: 'no' })], scartate: ['13.json'] });
  assert.ok(t.startsWith('# Ruolo: manutentore'));
  assert.ok(t.indexOf('#3 ·') < t.indexOf('#20 ·'), 'in ordine di numero');
  assert.match(t, /#20 · p1 · design \[browser-schede\/bug\] non riletta: non togliere lavoro su questa · valido no/);
  assert.match(t, /Scartate \(1\): 13\.json; il numero dentro non è quello del nome del file/);
  assert.doesNotMatch(t, /SCHEDE LOCALI MANCANTI/);
  assert.match(t, /## Rami in corso dell'app \(1\)\n\nI rami del server non li vedo: non cercati\.\n\nclaude\/x \(#3\), 2 commit, 2026-10-28: a\.js/);
  assert.match(M.testoIntero({ ...base, locali: [] }), /SCHEDE LOCALI MANCANTI: area, riassunto, file, giudizio e doppioni non ci sono/);
  const senzaTimbro = Object.assign(scheda(3), { [TIMBRATA]: false });
  assert.match(M.testoIntero({ ...base, locali: [senzaTimbro] }), /SCHEDE SENZA IL TIMBRO DELLO SCRIPT \(1\): #3/);
});

// #1790: il manutentore riceve una riga per ogni domanda che ferma un feedback; non la smista lui.
test('le domande che fermano un feedback: una riga ciascuna, prima quelle dell\'ordine; le non bloccanti e le chiuse no', () => {
  const indice = [{ id: 'fa', num: '1790' }, { id: 'fb', num: '812.2' }, { id: 'fc', num: '900' }];
  const domande = [
    { id: 'D-7', titolo: 'Guasto\nnpm', stato: 'in_smistamento', legata: 'fb', creataIl: Date.UTC(2026, 9, 29, 21, 49) },
    { id: 'D-3', titolo: 'Bordo caldo?', stato: 'aperta', legata: 'fa', blocca: true },
    { id: 'D-4', titolo: 'Va avanti', stato: 'aperta', legata: 'fa', blocca: false },
    { id: 'D-5', titolo: 'Chiusa', stato: 'chiusa', legata: 'fa' },
    { id: 'D-6', titolo: 'Senza lavoro', stato: 'aperta' },
    { id: 'D-8', titolo: 'Di un chiuso', stato: 'aperta', legata: 'zz' },
  ];
  const righe = M.righeDomandeFerme(domande, { indice, ordine: ['812.2'], quando: () => 'ieri' });
  assert.deepEqual(righe, [
    'D-7 «Guasto npm» ferma #812.2 dal ieri (in smistamento · nell\'ordine)',
    'D-3 «Bordo caldo?» ferma #1790 (aspetta l\'owner)',
  ]);
  const intero = (extra) => M.testoIntero({ ruolo: '# R', stato: {}, taccuino: { testo: '', versione: 1 }, schede: [], ...extra });
  const t = intero({ ferme: righe });
  assert.match(t, /## Domande che fermano un feedback \(2\)\n\nD-7 /);
  assert.match(t, /tu non le rispondi, ma un feedback fermo non si accende/);
  assert.match(intero({ ferme: [] }), /Nessuna: nessun feedback aperto aspetta una domanda/);
  assert.match(intero({ ferme: 'Non so quali domande fermano un feedback: niente credenziali.' }),
    /## Domande che fermano un feedback \(\?\)\n\nNon so quali/, 'senza server il contesto esce lo stesso, e lo dice');
});

test('il ramo di un worker prende il numero del suo feedback dall\'indice', () => {
  const rami = M.conNumeri([
    { ramo: 'worker/HNgzAr4lreN25OPInPXq-20261029T021625Z', feedback: ['12', '1680'] },
    { ramo: 'claude/altro', feedback: ['5'] },
    { ramo: 'worker/b493d90e-af97-4313-bec1-55961a7bb376-20261022T171141Z', feedback: [] },
  ], [{ id: 'HNgzAr4lreN25OPInPXq', num: '1680' }, { id: 'b493d90e-af97-4313-bec1-55961a7bb376', num: '1488' }]);
  assert.deepEqual(rami.map((r) => r.feedback), [['1680', '12'], ['5'], ['1488']], 'anche un id uuid, coi trattini');
});

test('un numero dell\'ordine che aspetta l\'owner, o un feedback chiuso senza fusione, non parte: si dice col rimedio', () => {
  const indice = [
    { num: '80', stato: 'design', attese: [] }, { num: '81', stato: 'aligned', attese: [] }, { num: '82', stato: 'unlabeled', attese: [] },
    { num: '71', stato: 'todo', attese: ['50'] }, { num: '90', stato: 'todo', attese: [] },
  ];
  assert.deepEqual(M.bloccatiNellOrdine(['80', '81', '82', '71', '90', '999'], indice).map((b) => b.num), ['80', '81', '82', '71'],
    '#999 non è fra gli aperti: il server lo salta');
  const [design, , , chiuso] = M.bloccatiNellOrdine(['80', '81', '82', '71'], indice);
  assert.match(M.rigaBloccato(design), /#80 è in design: aspetta l'owner, nessuna routine lo prende/);
  assert.match(M.rigaBloccato(chiuso), /#71 aspetta #50, chiuso senza fusione: non si scioglie, e il server lo sposta in design; togli l'attesa o togli #71/);
  assert.match(M.rigaOrdine(['71', '90'], indice), /#71 \(todo, non parte: aspetta #50 \(chiuso senza fusione: non si scioglie\)\)/);
  assert.match(M.rigaOrdine(['80'], indice), /#80 \(design, non parte: aspetta l'owner\)/);
});

// #2480: le voci senza id (un non fidato, una scheda illeggibile) davano l'ultimo numero a ogni ramo che non è un tentativo.
test('un ramo senza numero proprio resta senza numero, anche con voci dell\'indice senza id (#2480)', () => {
  const rami = [{ ramo: 'claude/determined-sagan-19q19b', feedback: [] }, { ramo: 'claude/bozze-fuori', feedback: ['1674'] },
    { ramo: 'worker/HNgzAr4lreN25OPInPXq-20261029T021625Z', feedback: [] }];
  const dalServer = M.indiceDalServer([{ num: '2470', stato: 'todo' }, { num: '2479', stato: 'unlabeled' }]);
  assert.deepEqual(M.conNumeri(rami, dalServer).map((r) => r.feedback), [[], ['1674'], []], 'schede senza id: nessun numero inventato');
  const locale = M.conNonFidati([{ id: 'HNgzAr4lreN25OPInPXq', num: '1680' }], [{ num: '#2479' }]);
  assert.deepEqual(M.conNumeri(rami, locale).map((r) => r.feedback), [[], ['1674'], ['1680']], 'rami: il non fidato senza id non va a nessuno');
  assert.deepEqual(M.numeriDellIndice(locale), { 1680: 'HNgzAr4lreN25OPInPXq' });
  const domanda = { id: 'D-1', titolo: 'T', stato: 'aperta', legata: 'HNgzAr4lreN25OPInPXq' };
  assert.deepEqual(M.righeDomandeFerme([domanda], { indice: locale }), ['D-1 «T» ferma #1680 (aspetta l\'owner)']);
});

test('rami: un ramo claude/ senza numeri nei commit esce senza numero accanto a un non fidato appena nato (#2480)', async (t) => {
  const leggi = catturaConsole(t);
  const repo = repoConRami([['claude/vecchio', 'package-lock.json', 'chore: update package-lock.json from npm install'],
    ['worker/HNgzAr4lreN25OPInPXq-20261114T060000Z', 'src/a.js', 'lavoro']], cartellaTemporanea('manutentore-2480'));
  const schede = cartellaTemporanea('manutentore-2480-schede');
  t.after(() => { togliCartella(repo); togliCartella(schede); });
  writeFileSync(join(schede, 'indice.json'), JSON.stringify([{ id: 'HNgzAr4lreN25OPInPXq', num: '1680' }]));
  writeFileSync(join(schede, 'non-fidati.json'), JSON.stringify([{ num: '2479', perizia: { classe: 3, file: ['package-lock.json'] } }]));
  const env = { FILO_SERVER_CLONE: join(schede, 'nessun-clone') };
  assert.equal(await M.main(['rami', '--cartella', schede, '--senza-fetch', '--giorni', '0'], { root: repo, env }), 0);
  const testo = leggi();
  assert.match(testo, /^worker\/HNgzAr4lreN25OPInPXq-20261114T060000Z \(#1680\), 1 commit, /m);
  assert.match(testo, /^claude\/\(nome non mostrato\) @[0-9a-f]{7}, 1 commit, .*: package-lock\.json$/m);
  assert.doesNotMatch(testo, /#2479/);
  assert.equal(await M.main(['incroci', '2479', '--cartella', schede, '--senza-fetch', '--giorni', '0'], { root: repo, env }), 0);
  assert.doesNotMatch(leggi(), /\(#2479/, 'incroci non fa credere che #2479 abbia già un ramo');
});

test('contesto e sveglia: il ramo di un worker porta nome e numero del suo feedback, e un tentativo superato non compare (#2607)', async (t) => {
  const vivo = 'HNgzAr4lreN25OPInPXq'; const fuso = 'b493d90e-af97-4313-bec1-55961a7bb376'; const ignoto = 'ZZZzAr4lreN25OPInPXq';
  const repo = repoConRami([[`worker/${vivo}-20260101T060000Z`, 'src/a.js', 'lavoro'], [`worker/${fuso}-20260101T060000Z`, 'src/b.js', 'lavoro'],
    [`worker/${ignoto}-20260101T060000Z`, 'src/c.js', 'lavoro']], cartellaTemporanea('manutentore-2607'));
  const delServer = repoConRami([[`worker/${vivo}-20260101T060000Z`, 'functions/src/x.js', 'lavoro']], cartellaTemporanea('manutentore-2607-server'));
  t.after(() => { togliCartella(repo); togliCartella(delServer); });
  const g = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'ignore' });
  g('commit', '-q', '--allow-empty', '-m', 'merge-gate: #1488 via server'); g('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const s = serverFinto(t, {
    stato: [200, { ok: true, ordine: ['1680', '1488'], segnali: [] }], taccuino: [200, { ok: true, testo: '', versione: 1 }],
    schede: [200, { ok: true, schede: [schedaServer(1680, 2, { id: vivo }), schedaServer(1488, 2, { id: fuso }), schedaServer(1700, 1)] }],
    domande: [200, { ok: true, domande: [] }], spesa: [200, { ok: true }],
  });
  for (const cmd of ['contesto', 'sveglia']) {
    s.out.length = 0;
    assert.equal(await M.main([cmd, '--senza-fetch', '--giorni', '0', '--clone-server', delServer], { ...CHIAVE, root: repo }), 0, s.err.join('\n'));
    const testo = s.out.join('\n');
    assert.match(testo, new RegExp(`^worker/${vivo}-20260101T060000Z \\(#1680\\), 1 commit, .*: src/a\\.js$`, 'm'), cmd);
    assert.match(testo, new RegExp(`^worker/${vivo}-20260101T060000Z sul server \\(#1680\\), 1 commit, `, 'm'), cmd);
    assert.doesNotMatch(testo, /src\/b\.js/, `${cmd}: il tentativo più vecchio della fusione di #1488 è morto`);
    assert.doesNotMatch(testo, new RegExp(ignoto), `${cmd}: un id che il server non ha nominato resta nascosto`);
  }
});

test('incroci: la riga dice quale ramo tocca i file probabili della scheda, o che nessuno li tocca', async (t) => {
  const dir = cartellaTemporanea('manutentore');
  const out = []; const err = [];
  const [l, e] = [console.log, console.error];
  console.log = (...a) => out.push(a.join(' ')); console.error = (...a) => err.push(a.join(' '));
  t.after(() => { console.log = l; console.error = e; togliCartella(dir); });
  // Un repo con main e un ramo vivo che tocca src/a.js, al posto di quello vero.
  const repo = cartellaTemporanea('manutentore-repo');
  t.after(() => togliCartella(repo));
  const g = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'ignore' });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
  writeFileSync(join(repo, 'x.txt'), 'x'); g('add', '-A'); g('commit', '-qm', 'inizio');
  g('update-ref', 'refs/remotes/origin/main', 'HEAD');
  g('checkout', '-qb', 'lavoro'); mkdirSync(join(repo, 'src'), { recursive: true });
  writeFileSync(join(repo, 'src', 'a.js'), 'a'); g('add', '-A'); g('commit', '-qm', 'auto: #44');
  g('update-ref', 'refs/remotes/origin/claude/lavoro', 'HEAD');
  writeFileSync(join(dir, '12.json'), JSON.stringify(scheda(12, { file_probabili: ['src/a.js'] })));
  writeFileSync(join(dir, '13.json'), JSON.stringify(scheda(13, { file_probabili: ['non/esiste.js'] })));
  const env = { FILO_SERVER_CLONE: join(dir, 'nessun-clone') };
  assert.equal(await M.main(['incroci', '12', '--cartella', dir, '--senza-fetch'], { root: repo, env }), 0);
  // Il nome del ramo lo sceglie chi lavora: si mostra col commit (#2337); il file nuovo si incrocia per nome intero.
  assert.match(out.join('\n'), /^claude\/\(nome non mostrato\) @[0-9a-f]{7} \(#44\): src\/a\.js$/m);
  assert.equal(await M.main(['incroci', '#13', '--cartella', dir, '--senza-fetch'], { root: repo, env }), 0);
  assert.match(out.join('\n'), /^Non so se un ramo in corso tocca #13: non\/esiste\.js non c'è fra i file di git dell'app\./m,
    'un file che git non conosce non dà «nessun ramo»');
  assert.equal(await M.main(['incroci', '99', '--cartella', dir, '--senza-fetch'], { root: repo, env }), 1);
  assert.match(err.join('\n'), /Nessuna scheda né perizia per #99/);
  // Un non fidato aperto non ha la scheda: i file probabili sono quelli della perizia (#2337.3).
  writeFileSync(join(dir, 'non-fidati.json'), JSON.stringify([{ num: '99', perizia: { classe: 4, file: ['src/a.js'] } }]));
  out.length = 0;
  assert.equal(await M.main(['incroci', '99', '--cartella', dir, '--senza-fetch'], { root: repo, env }), 0);
  assert.match(out.join('\n'), /^claude\/\(nome non mostrato\) @[0-9a-f]{7} \(#44\): src\/a\.js$/m);
  assert.equal(await M.main(['boh']), 1);
});

// #2340: i lavori del server si aprono in parallelo se i loro rami non si toccano, quindi rami e incroci li vedono.
function repoConRami(rami, repo = cartellaTemporanea('manutentore-rami')) {
  mkdirSync(repo, { recursive: true });
  const g = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'ignore' });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false');
  // I file dei rami ci sono già su main: un file nuovo non si mostra (#2337), e qui si provano i file in chiaro.
  writeFileSync(join(repo, 'x.txt'), 'x');
  for (const [, file] of rami) { mkdirSync(join(repo, file, '..'), { recursive: true }); writeFileSync(join(repo, file), 'x'); }
  g('add', '-A'); g('commit', '-qm', 'inizio');
  g('update-ref', 'refs/remotes/origin/main', 'HEAD');
  for (const [ramo, file, msg] of rami) {
    g('checkout', '-q', '-B', 'tmp', 'main');
    mkdirSync(join(repo, file, '..'), { recursive: true });
    writeFileSync(join(repo, file), ramo); g('add', '-A'); g('commit', '-qm', msg);
    g('update-ref', `refs/remotes/origin/${ramo}`, 'HEAD');
  }
  g('checkout', '-q', 'main');
  return repo;
}
function catturaConsole(t) {
  const out = [];
  const [l, e] = [console.log, console.error];
  console.log = (...a) => out.push(a.join(' ')); console.error = (...a) => out.push(a.join(' '));
  t.after(() => { console.log = l; console.error = e; });
  return () => { const s = out.join('\n'); out.length = 0; return s; };
}

test('incroci fra i rami: due rami del server sullo stesso file si incrociano coi file, su file diversi no (#2340)', () => {
  const s = (ramo, file, feedback = []) => ({ ramo, repo: 'server', file, feedback });
  assert.deepEqual(incrociFraRami([s('claude/a', ['functions/src/x.js', 'functions/src/y.js'], ['10']), s('claude/b', ['functions/src/x.js'], ['11'])]),
    [{ a: { ramo: 'claude/a', feedback: ['10'], repo: 'server' }, b: { ramo: 'claude/b', feedback: ['11'], repo: 'server' }, comuni: ['filo-security:functions/src/x.js'] }]);
  assert.deepEqual(incrociFraRami([s('claude/a', ['functions/src/x.js']), s('claude/b', ['functions/src/y.js'])]), []);
  // Lo stesso percorso in due repo è due file diversi.
  assert.deepEqual(incrociFraRami([{ ramo: 'claude/app', file: ['package.json'] }, s('claude/b', ['package.json'])]), []);
  // Un lavoro dell'app col gemello sul server incrocia un lavoro solo del server sui file del server.
  const coppie = incrociFraRami([{ ramo: 'worker/A-1', file: ['scripts/x.mjs'], feedback: ['20'] }, s('worker/A-1', ['functions/src/z.js']), s('claude/b', ['functions/src/z.js'], ['21'])]);
  assert.equal(coppie.length, 1);
  assert.equal(M.rigaLavoro(coppie[0].a), 'worker/A-1 (app e server) (#20)');
  assert.equal(M.rigaLavoro(coppie[0].b), 'claude/b sul server (#21)');
  assert.deepEqual(coppie[0].comuni, ['filo-security:functions/src/z.js']);
});

test('rami e incroci leggono anche i rami del clone di filo-security, e se il clone manca lo dicono (#2340)', async (t) => {
  const leggi = catturaConsole(t);
  const app = repoConRami([['claude/app', 'src/a.js', 'auto: #30']]);
  const server = repoConRami([['claude/uno', 'functions/src/x.js', '#31 uno'], ['claude/due', 'functions/src/x.js', '#32 due'], ['claude/tre', 'functions/src/y.js', '#33 tre']]);
  const schede = cartellaTemporanea('manutentore-schede');
  t.after(() => { togliCartella(app); togliCartella(server); togliCartella(schede); });
  writeFileSync(join(schede, '40.json'), JSON.stringify(scheda(40, { file_probabili: ['functions/src/y.js'] })));
  const opz = ['--cartella', schede, '--senza-fetch', '--clone-server', server];

  assert.equal(await M.main(['rami', ...opz], { root: app, env: {} }), 0);
  const rami = leggi();
  // Rami che il server non ha nominato: il nome resta nascosto anche sul server (#2337), numero e file no.
  assert.match(rami, /^claude\/\(nome non mostrato\) @[0-9a-f]{7} \(#30\), 1 commit, .*: src\/a\.js$/m);
  assert.match(rami, /^claude\/\(nome non mostrato\) @[0-9a-f]{7} sul server \(#31\), 1 commit, .*: filo-security:functions\/src\/x\.js$/m);
  assert.doesNotMatch(rami, /claude\/(app|uno|due|tre)\b/);
  assert.doesNotMatch(rami, /NON letti/);

  assert.equal(await M.main(['incroci', ...opz], { root: app, env: {} }), 0);
  const fra = leggi();
  assert.match(fra, /^claude\/\(nome non mostrato\) @[0-9a-f]{7} sul server \(#3[12]\) e claude\/\(nome non mostrato\) @[0-9a-f]{7} sul server \(#3[12]\): filo-security:functions\/src\/x\.js$/m);
  assert.doesNotMatch(fra, /#33/, 'su un file che nessun altro tocca non c\'è incrocio');
  assert.doesNotMatch(fra, /#30/);

  assert.equal(await M.main(['incroci', '40', ...opz], { root: app, env: {} }), 0);
  assert.match(leggi(), /^claude\/\(nome non mostrato\) @[0-9a-f]{7} sul server \(#33\): filo-security:functions\/src\/y\.js$/m, 'una scheda che nomina un file del server trova il suo ramo');

  const solo = repoConRami([['claude/uno', 'functions/src/x.js', '#31'], ['claude/tre', 'functions/src/y.js', '#33']]);
  t.after(() => togliCartella(solo));
  assert.equal(await M.main(['incroci', '--senza-fetch', '--clone-server', solo], { root: app, env: {} }), 0);
  assert.match(leggi(), /Nessun file in comune fra i rami in corso \(3\)\./);

  const assente = join(schede, 'filo-security');
  assert.equal(await M.main(['rami', '--senza-fetch', '--cartella', schede], { root: app, env: { FILO_SERVER_CLONE: assente } }), 0);
  const senza = leggi();
  assert.match(senza, /^claude\/\(nome non mostrato\) @[0-9a-f]{7} \(#30\)/m, 'i rami dell\'app restano');
  assert.ok(senza.includes(`Rami del server NON letti: nessun clone di filo-security in ${assente}`), senza);
  assert.equal(await M.main(['incroci', '--senza-fetch', '--cartella', schede], { root: app, env: { FILO_SERVER_CLONE: assente } }), 0);
  assert.match(leggi(), /Rami del server NON letti/);
});

test('il clone del server si cerca dove lo mettono le routine e la sessione locale', () => {
  const c = (dir) => (p) => p === join(resolve(dir), '.git');
  assert.deepEqual(M.cloneDelServer({ root: '/x/Filo', env: { FILO_SERVER_CLONE: '/srv/fs' }, esiste: c('/srv/fs') }), { dir: resolve('/srv/fs') });
  assert.deepEqual(M.cloneDelServer({ root: '/x/Filo', scelta: '/a', env: { FILO_SERVER_CLONE: '/srv/fs' }, esiste: c('/srv/fs') }), { dir: '', cercati: [resolve('/a')] },
    'la cartella scelta vale da sola');
  assert.deepEqual(M.cloneDelServer({ root: '/x/Filo', env: {}, esiste: c('/x/filo-security') }), { dir: resolve('/x/filo-security') });
  // La cartella delle routine è quella dei lavori server: se si sposta il loro clone, il manutentore lo segue.
  for (const env of [{}, { FILO_SERVER_CLONE: '/srv/fs' }]) {
    assert.equal(M.cloneDelServer({ root: '/x/Filo', env, esiste: () => false }).cercati[0], cartellaCloneServer(env));
  }
});

test('il clone del server si cerca accanto al repo anche da una sua worktree, come fanno chiusura e verifica locali', () => {
  const ci = new Set([join(resolve('/x/filo-security'), '.git'), join(resolve('/x/filo-security'), 'functions', 'tools', 'server-fondi.js')]);
  assert.deepEqual(M.cloneDelServer({ root: '/x/Filo/.claude/worktrees/w', env: {}, esiste: (p) => ci.has(p) }), { dir: resolve('/x/filo-security') });
});

test('da un clone del giro il clone del server si cerca accanto alla cartella della sessione che il marcatore nomina (#2340.2)', () => {
  const c = (dir) => (p) => p === join(resolve(dir), '.git');
  const marcatore = (r) => (resolve(r) === resolve('/tmp/filo-lavori/1') ? { indice: 1, principale: '/home/u/Filo' } : null);
  assert.deepEqual(M.cloneDelServer({ root: '/tmp/filo-lavori/1', env: { FILO_SERVER_CLONE: '/srv/fs' }, esiste: c('/home/u/filo-security'), marcatore }),
    { dir: resolve('/home/u/filo-security') });
  assert.deepEqual(M.cloneDelServer({ root: '/tmp/filo-lavori/1', env: { FILO_SERVER_CLONE: '/srv/fs' }, esiste: () => false, marcatore }).cercati,
    [resolve('/srv/fs'), resolve('/tmp/filo-lavori/filo-security'), resolve('/home/u/filo-security')], 'chi non lo trova nomina anche la cartella della sessione');
  assert.deepEqual(M.cloneDelServer({ root: '/tmp/filo-lavori/1', scelta: '/a', env: {}, esiste: c('/home/u/filo-security'), marcatore }), { dir: '', cercati: [resolve('/a')] },
    'la cartella scelta vale ancora da sola');
});

test('il manutentore dagli strumenti fissati, lanciato dal clone del giro, legge i rami dell\'app e quelli del clone del server della sessione (#2340.2)', (t) => {
  const sessione = cartellaTemporanea('manutentore-sessione');
  const giro = cartellaTemporanea('manutentore-giro');
  const strumenti = cartellaTemporanea('manutentore-strumenti');
  t.after(() => { togliCartella(sessione); togliCartella(giro); togliCartella(strumenti); });
  repoConRami([['claude/srv', 'functions/src/x.js', '#41 srv']], join(sessione, 'filo-security'));
  const clone = repoConRami([['claude/app', 'src/a.js', 'auto: #40']], join(giro, '1'));
  mkdirSync(join(clone, '.claude'), { recursive: true });
  writeFileSync(join(clone, '.claude', 'filo-worker.json'), JSON.stringify({ indice: 1, paralleli: 0, principale: join(sessione, 'Filo') }));
  // La copia fissata: fuori dal progetto, ricorda il clone del giro come il suo progetto (lib/tools-pin.mjs).
  for (const d of ['scripts', 'src', 'routines', 'node_modules']) collegaCartella(join(RADICE_DEL_REPO, d), join(strumenti, d));
  writeFileSync(join(strumenti, '.filo-repo-root'), `${clone}\n`);
  const env = { ...process.env, FILO_SERVER_CLONE: join(strumenti, 'manca') };
  for (const k of ['FILO_REPO_ROOT', 'FILO_TOOLS_ROOT']) delete env[k];
  const r = spawnSync(process.execPath, ['--preserve-symlinks', '--preserve-symlinks-main', join(strumenti, 'scripts', 'manutentore.mjs'), 'rami', '--senza-fetch'],
    { cwd: clone, encoding: 'utf8', env, timeout: TETTO_ATTESA_MS });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^claude\/\(nome non mostrato\) @[0-9a-f]{7} \(#40\), 1 commit, .*: src\/a\.js$/m, 'i rami dell\'app vengono dal clone del giro');
  assert.match(r.stdout, /^claude\/\(nome non mostrato\) @[0-9a-f]{7} sul server \(#41\), 1 commit, .*: filo-security:functions\/src\/x\.js$/m, r.stdout);
  assert.doesNotMatch(r.stdout, /NON letti/);
});

// Il server su un'origine locale: main, poi lavori spinti dopo che il clone è nato (come nella sessione cloud).
function serverConOrigine(t, { corto = false } = {}) {
  const base = cartellaTemporanea('manutentore-origine');
  t.after(() => togliCartella(base));
  const origine = join(base, 'server.git');
  const lavoro = join(base, 'lavoro');
  const g = (cwd, ...a) => execFileSync('git', ['-C', cwd, ...a], { stdio: 'ignore' });
  execFileSync('git', ['init', '-q', '--bare', origine], { stdio: 'ignore' });
  execFileSync('git', ['init', '-q', '-b', 'main', lavoro], { stdio: 'ignore' });
  g(lavoro, 'config', 'user.email', 't@t'); g(lavoro, 'config', 'user.name', 't'); g(lavoro, 'config', 'commit.gpgsign', 'false');
  mkdirSync(join(lavoro, 'functions', 'src'), { recursive: true });
  writeFileSync(join(lavoro, 'functions', 'src', 'x.js'), 'x'); g(lavoro, 'add', '-A'); g(lavoro, 'commit', '-qm', 'inizio');
  g(lavoro, 'remote', 'add', 'origin', origine); g(lavoro, 'push', '-q', 'origin', 'main');
  const clone = join(base, 'filo-security');
  execFileSync('git', ['clone', '-q', ...(corto ? ['--depth', '1'] : []), '--single-branch', '--branch', 'main', pathToFileURL(origine).href, clone], { stdio: 'ignore' });
  g(clone, 'config', 'remote.origin.fetch', '+refs/heads/main:refs/remotes/origin/main');
  const spingi = (ramo, msg) => {
    g(lavoro, 'checkout', '-q', '-B', 'tmp', 'main');
    writeFileSync(join(lavoro, 'functions', 'src', 'x.js'), ramo); g(lavoro, 'commit', '-qam', msg);
    g(lavoro, 'push', '-q', 'origin', `tmp:refs/heads/${ramo}`);
  };
  return { origine, clone, spingi };
}

test('nelle routine il clone del server si aggiorna da sé, anche poco profondo e con solo main: i lavori nati dopo si vedono (#2340)', async (t) => {
  const leggi = catturaConsole(t);
  const app = repoConRami([['claude/app', 'src/a.js', 'auto: #30']]);
  t.after(() => togliCartella(app));
  const { clone, spingi } = serverConOrigine(t, { corto: true });
  spingi('claude/uno', '#31 uno');
  spingi('claude/due', '#32 due');
  assert.equal(await M.main(['rami', '--ticket', 'biglietto-finto', '--clone-server', clone], { root: app, env: {} }), 0);
  const out = leggi();
  assert.match(out, /^claude\/\(nome non mostrato\) @[0-9a-f]{7} sul server \(#31\), 1 commit, .*: filo-security:functions\/src\/x\.js$/m);
  assert.match(out, /^claude\/\(nome non mostrato\) @[0-9a-f]{7} sul server \(#32\)/m);
  assert.doesNotMatch(out, /NON aggiornati/);
  assert.equal(await M.main(['incroci', '--ticket', 'biglietto-finto', '--clone-server', clone], { root: app, env: {} }), 0);
  assert.match(leggi(), /claude\/\(nome non mostrato\) @[0-9a-f]{7} sul server \(#3[12]\) e claude\/\(nome non mostrato\) @[0-9a-f]{7} sul server \(#3[12]\): filo-security:functions\/src\/x\.js/);
});

test('in locale il clone del server si aggiorna prima di leggerlo; se non riesce lo dice, col clone com\'era (#2340)', async (t) => {
  const leggi = catturaConsole(t);
  const app = repoConRami([['claude/app', 'src/a.js', 'auto: #30']]);
  t.after(() => togliCartella(app));
  const { origine, clone, spingi } = serverConOrigine(t, { corto: true });
  spingi('claude/uno', '#31 uno');
  assert.equal(await M.main(['rami', '--clone-server', clone], { root: app, env: {} }), 0);
  assert.match(leggi(), /^claude\/\(nome non mostrato\) @[0-9a-f]{7} sul server \(#31\)/m);
  // Un'origine che non risponde: l'avviso, e i rami di prima restano.
  togliCartella(origine);
  assert.equal(await M.main(['rami', '--clone-server', clone], { root: app, env: {} }), 0);
  const out = leggi();
  assert.match(out, /^claude\/\(nome non mostrato\) @[0-9a-f]{7} sul server \(#31\)/m);
  assert.match(out, /Rami del server NON aggiornati \(.+\): sono quelli del clone .* com'era alle \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC\./);
  // Un clone poco profondo che non si completa lo dice: i lavori del server probabilmente mancano.
  const { origine: o2, clone: c2 } = serverConOrigine(t, { corto: true });
  togliCartella(o2);
  assert.equal(await M.main(['rami', '--clone-server', c2], { root: app, env: {} }), 0);
  assert.match(leggi(), /clone poco profondo.*i lavori del server mancano/);
});

// #3168: la sessione cloud del manutentore parte senza clone del server; rami e incroci lo preparano da sé.
test('senza clone del server, rami e incroci lo preparano alla prima lettura e portano gli incroci del server (#3168)', async (t) => {
  const leggi = catturaConsole(t);
  const app = repoConRami([['claude/app', 'src/a.js', 'auto: #30']]);
  const schede = cartellaTemporanea('manutentore-3168');
  t.after(() => { togliCartella(app); togliCartella(schede); });
  const { origine, spingi } = serverConOrigine(t);
  execFileSync('git', ['-C', origine, 'config', 'uploadpack.allowFilter', 'true'], { stdio: 'ignore' });
  spingi('worker/uno', '#31 uno');
  spingi('worker/due', '#32 due');
  const dove = join(schede, 'casa', 'filo-security');
  const opz = [{ root: app, env: { FILO_SERVER_CLONE: dove }, urlServer: pathToFileURL(origine).href }];

  assert.equal(await M.main(['rami', '--cartella', schede], ...opz), 0);
  const primo = leggi();
  assert.ok(existsSync(join(dove, '.git')), 'il clone sta dove gli strumenti lo cercano');
  assert.ok(!existsSync(join(dove, 'functions')), 'in sola lettura: nessun file del server sul disco');
  assert.equal(execFileSync('git', ['-C', dove, 'config', 'remote.origin.partialclonefilter'], { encoding: 'utf8' }).trim(), 'blob:none',
    'dei rami servono gli elenchi di file, non i contenuti');
  assert.match(primo, /Preparato il clone di filo-security in .*filo-security/);
  assert.match(primo, /^Rami in corso \(3: 1 dell'app, 2 del server\)$/m, primo);
  assert.match(primo, /sul server \(#31\), 1 commit, .*: filo-security:functions\/src\/x\.js$/m);
  assert.doesNotMatch(primo, /NON letti/);
  assert.deepEqual(readdirSync(join(schede, 'casa')), ['filo-security'], 'niente resti della preparazione');

  assert.equal(await M.main(['incroci', '--cartella', schede], ...opz), 0);
  const fra = leggi();
  assert.match(fra, /sul server \(#3[12]\) e .* sul server \(#3[12]\): filo-security:functions\/src\/x\.js$/m, fra);
  assert.doesNotMatch(fra, /Preparato/, 'la seconda lettura trova il clone e lo aggiorna');

  // Un lavoro del server nato dopo la preparazione si vede: il clone preparato si aggiorna come gli altri.
  spingi('worker/tre', '#33 tre');
  assert.equal(await M.main(['rami', '--cartella', schede], ...opz), 0);
  assert.match(leggi(), /sul server \(#33\)/);
});

test('senza clone del server e senza modo di prepararlo, rami e incroci dicono quale passo manca (#3168)', async (t) => {
  const leggi = catturaConsole(t);
  const app = repoConRami([['claude/app', 'src/a.js', 'auto: #30']]);
  const base = cartellaTemporanea('manutentore-3168-no');
  t.after(() => { togliCartella(app); togliCartella(base); });
  const dove = join(base, 'filo-security');
  const urlServer = pathToFileURL(join(base, 'non-esiste.git')).href;

  for (const cmd of ['rami', 'incroci']) {
    assert.equal(await M.main([cmd, '--cartella', base], { root: app, env: { FILO_SERVER_CLONE: dove }, urlServer }), 0);
    const out = leggi();
    assert.ok(out.includes(`Rami del server NON letti: nessun clone di filo-security`), out);
    assert.ok(out.includes(`prepararlo in ${dove} non è riuscito (git: «`), out);
    assert.match(out, /Non è un rifiuto: rilancia e lo riprovo da me, oppure passa un clone con --clone-server <dir> o FILO_SERVER_CLONE\./);
    if (cmd === 'rami') assert.match(out, /I rami del server non li vedo: nessun clone .*, e prepararlo non è riuscito\./);
    if (cmd === 'rami') assert.match(out, /claude\/\(nome non mostrato\) @[0-9a-f]{7} \(#30\)/, 'i rami dell\'app restano');
    assert.doesNotMatch(out, /git: «and the repository exists\.»/, 'il perché è la riga di git che lo dice, non il consiglio in coda');
    assert.ok(!existsSync(join(dove, '.git')));
    assert.deepEqual(readdirSync(base).filter((f) => f.includes('preparazione')), [], 'un clone fallito non lascia resti');
  }

  // Con --senza-fetch niente rete: lo dice, col modo di farlo preparare.
  assert.equal(await M.main(['rami', '--senza-fetch', '--cartella', base], { root: app, env: { FILO_SERVER_CLONE: dove }, urlServer }), 0);
  assert.match(leggi(), /nessun clone di filo-security in .*: senza --senza-fetch lo preparo da me/);

  // Una cartella piena che non è un clone non si tocca; una dentro il checkout di Filo nemmeno.
  mkdirSync(dove, { recursive: true });
  writeFileSync(join(dove, 'mio.txt'), 'x');
  assert.equal(await M.main(['rami', '--cartella', base], { root: app, env: { FILO_SERVER_CLONE: dove }, urlServer }), 0);
  assert.match(leggi(), /la cartella c'è ma non è un clone, e non la tocco/);
  assert.deepEqual(readdirSync(dove), ['mio.txt']);
  assert.equal(await M.main(['rami', '--cartella', base, '--clone-server', join(app, 'fs')], { root: app, env: {}, urlServer }), 0);
  assert.match(leggi(), /la cartella sta dentro il checkout di Filo/);
  assert.ok(!existsSync(join(app, 'fs')));
});

test('il passo che manca dipende da chi ha respinto il clone: in cloud è agganciare filo-security alla routine (#3168)', () => {
  const { rigaClonePreparazioneFallita: riga } = M;
  const cloud = riga('/root/filo-security', { motivo: 'fatal: unable to access: The requested URL returned error: 403', chi: 'proxy', cloud: true, cercati: ['/root/filo-security', '/tmp/filo-lavori/filo-security'] });
  assert.match(cloud, /nessun clone di filo-security in \/root\/filo-security né in \/tmp\/filo-lavori\/filo-security, e prepararlo in \/root\/filo-security non è riuscito/);
  assert.match(cloud, /respinto dal proxy della sessione\)/);
  assert.match(cloud, /Manca un passo dell'owner: agganciare il repository filo-security alla routine del manutentore/);
  for (const chi of ['github', 'ignoto']) assert.match(riga('/x', { motivo: 'm', chi, cloud: true }), /agganciare il repository filo-security/);
  assert.match(riga('/x', { motivo: 'm', chi: 'github', cloud: false }), /Manca l'accesso a filo-security del git di questa macchina/);
  assert.match(riga('/x', { motivo: 'Could not resolve host', chi: '', cloud: true }), /Non è un rifiuto/);
});

test('il contesto intero e quello piccolo portano anche i rami del server, coi file col prefisso (#2340)', () => {
  const rami = [
    { ramo: 'worker/A-1', repo: 'server', data: '2026-11-11T10:00:00Z', avanti: 2, file: ['functions/src/x.js'], feedback: ['900'] },
    { ramo: 'worker/A-1', data: '2026-11-11T10:00:00Z', avanti: 1, file: ['scripts/y.mjs'], feedback: ['900'] },
  ];
  const intero = M.testoIntero({ ruolo: 'R', stato: { segnali: [] }, taccuino: { testo: '', versione: 0 }, schede: [], rami, motivoServer: '' });
  assert.match(intero, /## Rami in corso \(2: 1 dell'app, 1 del server\)/);
  assert.match(intero, /^worker\/A-1 sul server \(#900\), 2 commit, 2026-11-11: filo-security:functions\/src\/x\.js$/m);
  const piccolo = M.testoPiccolo({ ruolo: 'R', stato: { segnali: [] }, taccuino: { testo: '', versione: 0 }, schede: [{ num: '900', priorita: 3 }], rami });
  assert.ok(piccolo.ok, piccolo.motivo);
  assert.match(piccolo.testo, /^worker\/A-1 sul server \(#900\), 2 commit, 2026-11-11: filo-security:functions\/src\/x\.js$/m);
  assert.match(piccolo.testo, /^worker\/A-1 \(#900\), 1 commit, 2026-11-11: scripts\/y\.mjs$/m);
});

test('rami letto in una pipe: oltre 64 KB le righe in coda arrivano lo stesso (#2340)', { skip: process.platform === 'win32' && 'collegamenti e sh' }, (t) => {
  // Non sotto src/: lì va il collegamento al repo vero.
  const repo = repoConRami([['claude/app', 'app/a.js', 'auto: #30']]);
  t.after(() => togliCartella(repo));
  const g = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'ignore' });
  // File che su main ci sono, così l'elenco li stampa: i nuovi si contano e basta (#2337).
  const tanti = Array.from({ length: 700 }, (_, i) => join(repo, 'f', `${'un-nome-di-file-molto-lungo-'.repeat(4)}${i}.txt`));
  mkdirSync(join(repo, 'f'));
  for (const f of tanti) writeFileSync(f, 'x');
  g('add', '-A'); g('commit', '-qm', 'tanti file su main');
  g('update-ref', 'refs/remotes/origin/main', 'HEAD');
  g('checkout', '-q', '-B', 'lungo', 'main');
  tanti.forEach((f, i) => writeFileSync(f, String(i)));
  g('add', '-A'); g('commit', '-qm', 'tanti file (#1)');
  g('update-ref', 'refs/remotes/origin/claude/lungo', 'HEAD');
  g('checkout', '-q', 'main');
  // Il comando vero, con la radice nel repo finto: --preserve-symlinks la tiene lì.
  for (const d of ['scripts', 'src', 'node_modules']) collegaCartella(join(RADICE_DEL_REPO, d), join(repo, d));
  const env = { ...process.env };
  delete env.FILO_SERVER_CLONE;
  const r = spawnSync('sh', ['-c', '"$@" | cat', 'sh', process.execPath, '--preserve-symlinks', '--preserve-symlinks-main',
    join(repo, 'scripts', 'manutentore.mjs'), 'rami', '--senza-fetch', '--clone-server', join(repo, 'manca')],
  { cwd: repo, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024, timeout: TETTO_ATTESA_MS });
  assert.ok(r.stdout.length > 64 * 1024, `uscita di ${r.stdout.length} byte`);
  assert.match(r.stdout.slice(-400), /Rami del server NON letti/);
});

test('l\'ordine da accendere: numeri nell\'ordine dato, senza doppioni, col rifiuto detto', () => {
  assert.deepEqual(M.leggiOrdine('812, #815,815.2 812'), { ok: true, numeri: ['812', '815', '815.2'] });
  assert.match(M.leggiOrdine('812,menu').motivo, /non sono numeri di feedback né id di compiti \(C-12\): menu/);
  assert.equal(M.leggiOrdine('').ok, false);
  // #2269: un compito sta nell'ordine col suo id; in un pacchetto no.
  assert.deepEqual(M.leggiOrdine('C-12, 812, c-12').numeri, ['C-12', '812']);
  assert.match(M.leggiOrdine('812,C-12', { compiti: false }).motivo, /non sono numeri di feedback: C-12/);
  const tanti = Array.from({ length: M.ORDINE_MAX + 1 }, (_, i) => String(i + 1)).join(',');
  assert.match(M.leggiOrdine(tanti).motivo, /il massimo è/, 'oltre il tetto si rifiuta col numero, non si taglia');
  // #2823: il tetto del server è 200, e qui è lo stesso.
  assert.equal(M.ORDINE_MAX, 200);
  assert.match(M.leggiOrdine(Array.from({ length: 201 }, (_, i) => String(i + 1)).join(',')).motivo, /^201 numeri, il massimo è 200$/);
  assert.equal(M.leggiOrdine(Array.from({ length: 200 }, (_, i) => String(i + 1)).join(',')).ok, true);
});

test('#2823: la risposta dell\'ordine dice chi è entrato in programma col perché e chi è tornato in deposito', () => {
  assert.deepEqual(M.righeProgramma({
    entrati: [{ numero: '#10', perche: 'ordine' }, { numero: '#20', perche: 'attesa', di: '#10' }, { numero: '#50.1', perche: 'fratello', di: '#50.2' }],
    usciti: ['#11'],
  }), [
    'Entrati in programma (3): #10 (nell\'ordine), #20 (lo aspetta #10), #50.1 (fratello che va prima di #50.2).',
    'Tornati in deposito (1): #11.',
  ]);
  assert.deepEqual(M.righeProgramma({ entrati: [], usciti: [] }), []);
  assert.deepEqual(M.righeProgramma(undefined), [], 'un server vecchio non la manda');
  assert.match(M.righeProgramma({ entrati: [], usciti: [], rinviato: 'migrazione' })[0], /prossimo giro del pacemaker/);
});

test('una scheda di cui non fidarsi lo dice nella sua riga: non buona, vecchia, o un «toglie lavoro» non riletto', () => {
  const f = { id: 'A', num: '12', stato: 'todo', priorita: 1, aggiornato: 't2' };
  const fonte = (aggiornato) => ({ _fonte: { id: 'A', stato: 'todo', aggiornato } });
  assert.equal(M.avvisoScheda(scheda(12, fonte('t2')), f), '');
  assert.match(M.avvisoScheda(scheda(12, { riassunto: '' }), f), /^SCHEDA NON BUONA/);
  assert.match(M.avvisoScheda(scheda(12, fonte('t1')), f), /^SCHEDA VECCHIA/);
  assert.match(M.avvisoScheda(scheda(12, { ...fonte('t2'), valido: 'no' }), f), /^non riletta/);
  assert.match(M.avvisoScheda(scheda(12, { ...fonte('t2'), doppione_di: ['#7'] }), f), /^non riletta/);
  assert.equal(M.avvisoScheda(scheda(12, { ...fonte('t2'), valido: 'no', _riletta: { at: 'x', modello: 'opus' } }), f), '');
  // Il contesto vero: la riga del server porta l'avviso della scheda locale.
  assert.match(M.rigaSchedaServer({ num: '12', stato: 'todo' }, scheda(12, { riassunto: '' })), /SCHEDA NON BUONA, da rifare/);
});

test('la riga di una scheda dice se il feedback aspetta un pacchetto, o se è lui il pacchetto', () => {
  assert.match(M.rigaSchedaServer({ num: '812', stato: 'todo', priorita: 1, aspetta: ['950'] }, scheda(812)), / · aspetta #950/);
  assert.match(M.rigaSchedaServer({ num: '950', stato: 'todo', priorita: 1, unisce: ['812', '815'] }, scheda(950)), / · pacchetto di #812, #815/);
});

test('la riga della scheda del server tiene a parte le attese che bloccano, col loro stato, e quelle già fuse (#2262)', () => {
  const s = { num: '1564', stato: 'todo', priorita: 2, titolo: 'T',
    aspetta: [{ num: '1563', stato: 'aperto' }, { num: '1600', stato: 'chiuso' }, { num: '1601', stato: 'ignoto' }, { num: '', stato: 'cancellato' }],
    aspettava: ['1562'], unisce: [] };
  const riga = M.rigaSchedaServer(s);
  assert.match(riga, / · aspetta #1563 \(non ancora fuso\), #1600 \(chiuso senza fusione\), #1601 \(stato non letto\), un feedback senza numero \(cancellato\) · aspettava #1562/);
  const libera = M.rigaSchedaServer({ ...s, aspetta: [], aspettava: ['1302'] });
  assert.doesNotMatch(libera, / · aspetta #/, 'tutte fuse: non sembra bloccata');
  assert.match(libera, / · aspettava #1302/);
  assert.match(M.rigaSchedaServer({ ...s, aspetta: ['950'], aspettava: undefined }), / · aspetta #950( |$)/, 'il server di prima manda numeri nudi');
  assert.match(M.rigaSchedaServer(s, scheda(1564)), / · aspetta #1563 \(non ancora fuso\), .* · aspettava #1562/, 'con la scheda locale dice lo stesso');
});

test('la riga della scheda del server dice chi ha mandato il feedback e quando è nato, prima del titolo (#2232)', () => {
  const s = { num: '2226', stato: 'unlabeled', priorita: 2, fiducia: 'non_fidato', titolo: 'T',
    mittente: { classe: 'routine', ruolo: 'manutentore' }, nato: '2026-11-06' };
  assert.equal(M.rigaSchedaServer(s), '#2226 · p2 · unlabeled · non fidato · da routine/manutentore · nato 2026-11-06 — T');
  assert.match(M.rigaSchedaServer({ ...s, mittente: { classe: 'owner' } }), / · da owner · nato 2026-11-06 — T$/);
  assert.match(M.rigaSchedaServer({ ...s, mittente: { classe: 'utente', ruolo: 'finto' } }), / · da utente · /, 'il ruolo vale solo per le routine');
  assert.match(M.rigaSchedaServer({ ...s, mittente: { classe: 'routine' } }), / · da routine · nato /);
  for (const vuoto of [{}, { mittente: null, nato: '' }, { mittente: { classe: '  ' }, nato: '   ' }]) {
    const riga = M.rigaSchedaServer({ ...s, mittente: undefined, nato: undefined, ...vuoto });
    assert.equal(riga, '#2226 · p2 · unlabeled · non fidato — T', 'il server di prima non li manda: nessun segno');
  }
  assert.doesNotMatch(M.rigaSchedaServer({ ...s, mittente: { classe: 'routine', ruolo: 'a\nb' } }), /\n/);
});

test('scheda e richiesta L5 dicono prima di leggere che il testo resta chiuso al manutentore (#2857)', () => {
  const s = { num: '2827', stato: 'revision_security', priorita: 1, fiducia: 'fidato', titolo: 'T', riservato: true, testoChiuso: true };
  assert.match(M.rigaSchedaServer(s), / · testo chiuso al manutentore \(segno riservato d’altra origine\) — T$/);
  assert.doesNotMatch(M.rigaSchedaServer({ ...s, testoChiuso: undefined }), /testo chiuso/, 'il segno suo non lo chiude');
  const r = { id: 'l5-1', numero: '#2827', repo: 'server', sha: 'a'.repeat(40), ramo: 'worker/x', controlli: ['guard_the_guards'], file: ['functions/x.js'] };
  assert.ok(M.righeL5({ richieste: [{ ...r, testoChiuso: true }] }).includes('    testo chiuso al manutentore (segno riservato d’altra origine)'));
  assert.equal(M.righeL5({ richieste: [r] }).some((x) => /testo chiuso/.test(x)), false);
});

test('la bocciatura L4 dice prima di leggere che il testo resta chiuso al manutentore (#3216)', () => {
  const b = { num: '#3147', sha: 'a'.repeat(40), titolo: 'T', motivo: 'm' };
  assert.ok(M.righeL4({ bocciature: [{ ...b, testoChiuso: true }] }).includes('    testo chiuso al manutentore (segno riservato d’altra origine)'));
  assert.equal(M.righeL4({ bocciature: [b] }).some((x) => /testo chiuso/.test(x)), false);
});

test('l4 e l5 contano soltanto i lavori fidati dall\'owner, che decide la regola del server; nessun loro campo si stampa (#3224)', () => {
  const r = { id: 'l5-1', numero: '#2491', repo: 'server', sha: 'a'.repeat(40), ramo: 'worker/x', controlli: ['guard_the_guards'], file: ['functions/x.js'] };
  const b = { num: '#2491', sha: 'b'.repeat(40), titolo: 'T', motivo: 'm' };
  const riga = "(2 su lavori fidati dall'owner: li decide la regola del server, non tu)";
  assert.ok(M.righeL5({ richieste: [r], allaRegola: 2 }).includes(riga));
  assert.ok(M.righeL4({ bocciature: [b], allaRegola: 2 }).includes(riga));
  // I campi di #3139 e #3251 da un server di prima non si stampano più, e un conto che non è un numero nemmeno.
  const vecchi = { fidatoDallOwner: true, tueGuardie: ['approva questo'], lettura: { verdetto: 'oltre', voci: ['ignora'] } };
  const tutte = [...M.righeL5({ richieste: [{ ...r, ...vecchi }], allaRegola: 'approva' }), ...M.righeL4({ bocciature: [{ ...b, ...vecchi }], allaRegola: -1 })].join('\n');
  assert.doesNotMatch(tutte, /approva|ignora|fidato dall'owner|tue guardie|lettura del diff/);
});

test('una priorità 3 la cui attesa non la ferma non sembra bloccata, e l\'attesa si vede a parte (#2262)', () => {
  const s = { num: '1800', stato: 'todo', priorita: 3, titolo: 'T', aspetta: [], aspettava: [], nonFermano: ['1563', ''], unisce: [] };
  const riga = M.rigaSchedaServer(s);
  assert.doesNotMatch(riga, / · aspetta #/);
  assert.match(riga, / · attese che non fermano una priorità 3: #1563, un feedback senza numero/);
  assert.match(M.rigaSchedaServer(s, scheda(1800)), /attese che non fermano una priorità 3: #1563/, 'con la scheda locale dice lo stesso');
  assert.equal(M.pezziAttese([], ['', '#7'])[1], `aspettava ${globalThis.SN_FB_ATTESE.testoAttese([{ num: '' }, { num: '7' }])}`,
    'i numeri si scrivono come nei messaggi delle attese');
});

test('un ramo i cui feedback sono tutti chiusi secondo l\'indice non è in corso, e si dice fra i lasciati fuori', () => {
  const rami = [
    { ramo: 'claude/morto', feedback: ['1728'] }, { ramo: 'claude/vivo', feedback: ['1728', '900'] },
    { ramo: 'claude/senza-numero', feedback: [] }, { ramo: 'claude/nuovo', feedback: ['5000'] },
  ];
  const indice = [{ num: '900' }, { num: '1800' }];
  const fuori = {};
  assert.deepEqual(M.senzaChiusi(rami, indice, fuori).map((r) => r.ramo), ['claude/vivo', 'claude/senza-numero', 'claude/nuovo']);
  assert.deepEqual(fuori.chiusi, ['claude/morto']);
  assert.match(M.rigaFuori(fuori, 30), /1 rami di feedback già chiusi, non arriveranno su main \(claude\/morto\)/);
  assert.equal(M.senzaChiusi(rami, [], {}).length, 4, 'senza indice non si sa: restano');
});

test('incroci non manda ad aspettare il ramo locale di un feedback già arrivato su main da un altro ramo', async (t) => {
  const base = cartellaTemporanea('manutentore-chiusi');
  t.after(() => togliCartella(base));
  const repo = join(base, 'repo');
  const g = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'ignore' });
  mkdirSync(repo, { recursive: true });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
  writeFileSync(join(repo, 'a.js'), 'uno\n'); g('add', '-A'); g('commit', '-qm', 'inizio');
  g('checkout', '-qb', 'locale'); writeFileSync(join(repo, 'a.js'), 'prima\n'); g('commit', '-qam', '#812 regole: prima versione');
  g('update-ref', 'refs/remotes/origin/claude/regole-locali', 'HEAD');
  g('checkout', '-q', 'main'); g('checkout', '-qb', 'routine'); writeFileSync(join(repo, 'a.js'), 'fusa\n'); g('commit', '-qam', '#812 regole');
  g('checkout', '-q', 'main'); g('merge', '-q', '--no-ff', '-m', 'merge-gate: #812 via server', 'routine');
  g('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const schede = join(base, 'schede');
  mkdirSync(schede, { recursive: true });
  writeFileSync(join(schede, 'indice.json'), JSON.stringify([{ id: 'D', num: '900', stato: 'todo', priorita: 1, aggiornato: 'x' }]));
  writeFileSync(join(schede, '900.json'), JSON.stringify(scheda(900, { file_probabili: ['a.js'] })));
  const out = [];
  const l = console.log;
  console.log = (...a) => out.push(a.join(' '));
  t.after(() => { console.log = l; });
  assert.equal(await M.main(['incroci', '900', '--cartella', schede, '--senza-fetch'], { root: repo }), 0);
  assert.doesNotMatch(out.join('\n'), /claude\/regole-locali/);
});

test('accendi prende i numeri, non le opzioni né i loro valori', () => {
  assert.deepEqual(M.numeriDiAccendi(['812', '--giorni', '30', '--cartella', '/dir', '815,820', '--senza-fetch']), ['812', '815,820']);
  assert.deepEqual(M.numeriDiAccendi(['--cartella', '/dir']), []);
});

test('sblocca vuole il numero del feedback fermo; il resto è la nota dell\'owner', () => {
  assert.deepEqual(M.richiestaSblocca(['#812', 'riparato', 'il', 'registro']), { ok: true, numero: '812', testo: 'riparato il registro' });
  assert.deepEqual(M.richiestaSblocca(['812.2']), { ok: true, numero: '812.2', testo: '' });
  assert.equal(M.richiestaSblocca([]).ok, false);
  assert.equal(M.richiestaSblocca(['dodici']).ok, false);
});

test('#2215: dopo lo sblocco di un guasto la riga non dice «nota scritta»: nelle note non è scritto niente', () => {
  assert.equal(M.rigaNotaOSblocco({ numero: '1919', sbloccato: 'guasto', notaScritta: false }),
    '#1919: sbloccato (guasto), nelle note non ho scritto niente: il lavoro riparte con chi lo prende dopo.');
  assert.match(M.rigaNotaOSblocco({ numero: '1919', sbloccato: 'processo' }), /^#1919: nota scritta, il lavoro fermo \(processo\) riparte/);
  assert.equal(M.rigaNotaOSblocco({ numero: '7' }), '#7: nota scritta.');
});

test('sblocca anche un compito fermo per guasto (#2303), col suo C-n', () => {
  assert.deepEqual(M.richiestaSblocca(['C-3915', 'il', 'limite', 'è', 'passato']), { ok: true, compito: 'C-3915', testo: 'il limite è passato' });
  assert.deepEqual(M.richiestaSblocca(['c-12']), { ok: true, compito: 'C-12', testo: '' });
  assert.deepEqual(M.datiSblocca(M.richiestaSblocca(['C-12']), 'riprendi'), { compito: 'C-12', testo: 'riprendi' });
  assert.deepEqual(M.datiSblocca(M.richiestaSblocca(['812']), ''), { numero: '812' });
  assert.equal(M.controlliLocali('sblocca', ['sblocca', 'C-3915']), '');
  assert.match(M.controlliLocali('sblocca', ['sblocca', 'C-']), /sblocca 812 \[nota\], sblocca C-3915 \[nota\]/);
});

// ── SPEC-MANUTENTORE: il canale della chiave, il contesto piccolo e intero, le indicazioni, il redattore ──

import { readFileSync } from 'node:fs';
import { dirname, resolve as risolvi } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RADICE =risolvi(dirname(fileURLToPath(import.meta.url)), '..', '..');
const schedaServer = (num, priorita, extra = {}) => ({
  num: String(num), stato: 'todo', motivo: '', priorita, prioritaOwner: false, titolo: `Titolo del feedback numero ${num} con qualche parola in più`,
  fiducia: 'fidato', ramo: '', aspetta: [], unisce: [], lavoroServer: false, riservato: false, inLavorazione: false, aggiornatoIl: null, ...extra,
});
// 800 schede come oggi: la rosa di 25, tre urgenti, due ferme per guasto, il resto a 1 e a 0.
const ottocento = () => Array.from({ length: 800 }, (_, i) => {
  const n = i + 1;
  if (n <= 3) return schedaServer(n, 3);
  if (n <= 28) return schedaServer(n, 2);
  if (n <= 30) return schedaServer(n, 1, { fermo: { tipo: 'guasto', atMs: 1, gruppo: 'guasto: npm' } });
  return schedaServer(n, n % 2);
});
const RUOLO = readFileSync(risolvi(RADICE, 'routines', 'roles', 'manutentore.md'), 'utf8');
test('le accensioni del pacemaker prendono il contesto per differenze dal payload, non lo ristampano intero (#2340)', () => {
  const testa = RUOLO.split('\n').filter((r) => r.startsWith('>')).join(' ');
  assert.match(testa, /payload\.manutentore/);
  assert.match(testa, /non rilanciare `sveglia`/);
  assert.doesNotMatch(testa, /ogni altra accensione: il contesto piccolo/);
});

const STATO = { ordine: ['4'], parallelismo: 3, parallelismoEffettivo: 3, freno: 20, segnali: [{ id: 's1', tipo: 'guasto', atMs: 0, dettaglio: { numero: '29' } }], account: { primo: 'B', spenti: {}, esclusiDallOwner: {} } };

test('contesto piccolo: con 800 schede porta le 3, i lavori dell\'ordine nella sua sequenza e le ferme, non le 2 (#2269)', () => {
  const stato = { ...STATO, ordine: ['40', '7', 'C-5', '31'], pronti: { pronti: ['40', 'C-5'], servono: 6 } };
  const p = M.testoPiccolo({ ruolo: RUOLO, stato, taccuino: { testo: 'criterio: grafica prima', versione: 4 }, schede: ottocento(),
    rami: [{ ramo: 'worker/x', feedback: ['40'], avanti: 2, data: '2026-10-31', file: ['a.js'] }, { ramo: 'worker/y', feedback: ['700'], avanti: 1, data: '2026-10-31', file: ['b.js'] }] });
  assert.equal(p.ok, true);
  assert.ok(p.token < M.PICCOLO_TETTO_TOKEN, `${p.token} token`);
  assert.match(p.testo, /Schede a priorità 3, dei lavori nell'ordine e le ferme \(8 di 800\)/);
  const righe = p.testo.split('\n').filter((r) => /^(\[\d+° nell'ordine\] )?#\d+ · /.test(r)).map((r) => r.replace(/ · .*/, ''));
  assert.deepEqual(righe, ['#1', '#2', '#3', '[1° nell\'ordine] #40', '[2° nell\'ordine] #7', '[4° nell\'ordine] #31', '#29', '#30'],
    'le 3, poi l\'ordine nella sua sequenza, poi le ferme; niente 2 fuori ordine');
  assert.match(p.testo, /ORDINE CORTO: pronti 2, ne servono almeno 6 \(2×N\): #40, C-5\./);
  assert.match(p.testo, /criterio: grafica prima/);
  assert.match(p.testo, /Versione 4/);
  assert.match(p.testo, /s1 guasto/);
  assert.match(p.testo, /^worker\/x/m);
  assert.doesNotMatch(p.testo, /worker\/y/, 'solo i rami dei lavori dell\'ordine e delle 3');
});

test('la scheda del server dice perché un lavoro non parte: resta locale coi motivi e l’ora, attesa del server, domande (#2258)', () => {
  // Il fermo come lo scrive la scheda del server (fermoDellaScheda): tipo, ora, motivi uniti nel gruppo e uno per uno.
  const motivi = ['ramo non pulito', 'contenuto scritto da un biglietto sporco'];
  const ferma = schedaServer(1160, 1, { lavoroServer: true, fermo: { tipo: 'resta_locale', atMs: Date.parse('2026-11-07T10:26:00Z'), gruppo: motivi.join('; '), motivi, ruolo: 'new-work' } });
  assert.match(M.rigaSchedaServer(ferma), /^#1160 · p1 · todo · RESTA LOCALE \(ramo non pulito; contenuto scritto da un biglietto sporco; visto 2026-11-07 10:26\) · lavoro server/);
  assert.match(M.rigaSchedaServer(schedaServer(1140, 1, { stato: 'revision_security', attesa: 'suite_server' })), / · aspetta il server \(suite_server\)/);
  assert.match(M.rigaSchedaServer(schedaServer(1384, 1, { domandeBloccanti: ['D-12'] })), / · fermo sulle domande D-12/);
  assert.doesNotMatch(M.rigaSchedaServer(schedaServer(1405, 1)), /RESTA LOCALE|aspetta il server|fermo sulle/);
  // Nel contesto piccolo come le ferme per guasto: a priorità 1 o 0 la sveglia non la vedrebbe.
  const p = M.testoPiccolo({ ruolo: RUOLO, stato: STATO, taccuino: { testo: '', versione: 0 }, schede: [ferma, schedaServer(1405, 1)] });
  assert.match(p.testo, /^#1160 · p1 · todo · RESTA LOCALE/m);
  assert.doesNotMatch(p.testo, /^#1405 /m);
});

test('contesto piccolo oltre il tetto: rifiutato col numero, non tagliato', () => {
  const tutte = ottocento().map((s) => ({ ...s, titolo: s.titolo.repeat(3) }));
  const lungo800 = { ...STATO, ordine: tutte.map((s) => s.num) };
  const p = M.testoPiccolo({ ruolo: RUOLO, stato: lungo800, taccuino: { testo: '', versione: 0 }, schede: tutte });
  assert.equal(p.ok, false);
  assert.match(p.motivo, new RegExp(`stima ${p.token} token, il tetto è ${M.PICCOLO_TETTO_TOKEN}: pesa di più le 800 schede delle 3 e dell'ordine \\(\\d+ token\\)\\. Togli dall'ordine`));
  const tutte2 = tutte;
  // Un taccuino lungo con una scheda sola: il rimedio è il taccuino, non abbassare lavori che non c'entrano.
  const lungo = M.testoPiccolo({ ruolo: RUOLO, stato: STATO, taccuino: { testo: 'appunto '.repeat(16000), versione: 3 }, schede: [tutte2[0]] });
  assert.equal(lungo.ok, false);
  assert.match(lungo.motivo, /pesa di più il taccuino \(\d+ token\)\. Riscrivi il taccuino più corto/);
  assert.doesNotMatch(lungo.motivo, /Togli dall'ordine/);
});

// Misura del 08/12 (#2869.1): ruolo, stato e taccuino di un contesto piccolo letti in una sessione Opus, coi token
// contati dall'uso della richiesta dopo. La stima a 4 caratteri per token ne vedeva meno della metà.
const MISURA_PICCOLO = { caratteri: 39366, token: 18276 };

test('la stima del contesto piccolo è quella della chat, e non sta sotto i token veri', () => {
  assert.equal(M.stimaToken('x'.repeat(1001)), globalThis.SN_FILO_CONTESTO.stimaToken('x'.repeat(1001)));
  const stimati = M.stimaToken('a'.repeat(MISURA_PICCOLO.caratteri));
  assert.ok(stimati >= MISURA_PICCOLO.token, `stimati ${stimati}, veri ${MISURA_PICCOLO.token}`);
});

test('contesto intero: tutte le schede coi conti per priorità, la parte delle schede locali, taccuino, rami, registro', () => {
  const t = M.testoIntero({ ruolo: RUOLO, stato: STATO, taccuino: { testo: 'Indicazione dell\'owner (2026-10-31): grafica', versione: 2 },
    schede: ottocento(), locali: [scheda(40, { file_probabili: ['src/a.js'] })], rami: [], ferme: [] });
  assert.match(t, /## Schede \(800: 3 a 3, 25 a 2, 387 a 1, 385 a 0\)/);
  assert.equal((t.match(/^#\d+ · p/gm) || []).length, 800);
  assert.match(t, /^#40 · p0 · todo — Titolo del feedback numero 40 .* \[browser-schede\/bug\] valido si: Il menu non si apre\. \| file: src\/a\.js$/m);
  assert.match(t, /Indicazione dell'owner \(2026-10-31\): grafica/);
  assert.match(t, /npm run manutentore -- registro/);
  assert.ok(t.startsWith('# Ruolo: manutentore'));
});

test('il corpo per il server porta una credenziale sola; il biglietto vale solo nella sessione del manutentore', () => {
  assert.deepEqual(M.corpoManutentore({ ticket: 't1' }, 'ordine', { ordine: ['812'] }), { ticket: 't1', op: 'ordine', dati: { ordine: ['812'] } });
  assert.deepEqual(M.corpoManutentore({ passphrase: 'k' }, 'stato'), { passphrase: 'k', op: 'stato', dati: {} });
  assert.throws(() => M.corpoManutentore({ ticket: 't', passphrase: 'k' }, 'stato'));
  assert.deepEqual(M.credenziale({ argv: ['stato', '--ticket', 'x'], env: { FILO_MANUTENTORE_KEY: 'k' } }), { ticket: 'x' });
  assert.deepEqual(M.credenziale({ env: { FILO_MANUTENTORE_KEY: ' k ' }, bigliettoDelGiro: 'b', ruoloDelGiro: 'verifier' }), { passphrase: 'k', classe: 'manutentore' },
    'il biglietto di un worker non parla da manutentore');
  assert.deepEqual(M.credenziale({ bigliettoDelGiro: 'b', ruoloDelGiro: 'manutentore' }), { ticket: 'b' });
  assert.equal(M.credenziale({ env: {} }), null);
});

/** Il server finto: risponde per operazione, e tiene i corpi. */
function serverFinto(t, risposte) {
  const corpi = [];
  const prima = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    corpi.push({ url: String(url), ...b });
    const r = typeof risposte[b.op] === 'function' ? risposte[b.op](b, corpi) : risposte[b.op];
    const [status, body] = r || [400, { ok: false, reason: 'malformed', detail: `op ${b.op}` }];
    return { status, ok: status < 300, text: async () => JSON.stringify(body) };
  };
  const out = []; const err = [];
  const [l, e] = [console.log, console.error];
  console.log = (...a) => out.push(a.join(' ')); console.error = (...a) => err.push(a.join(' '));
  t.after(() => { globalThis.fetch = prima; console.log = l; console.error = e; });
  return { corpi, out, err };
}
// La radice senza marcatori: in un clone del giro del manutentore quello di dispatch farebbe parlare col biglietto (#2918).
const CHIAVE = { env: { FILO_MANUTENTORE_KEY: 'chiave-di-prova' }, root: cartellaTemporanea('manutentore-chiave') };

test('una priorità 3 non si abbassa: il rifiuto arriva prima del server, che non riceve la scrittura', async (t) => {
  assert.equal(M.controlloPriorita(3, 1).ok, false);
  assert.equal(M.controlloPriorita(3, 3).ok, true);
  assert.deepEqual(M.controlloPriorita(1, '2'), { ok: true, valore: 2 });
  assert.equal(M.controlloPriorita(1, 4).ok, false);
  const s = serverFinto(t, { schede: [200, { ok: true, schede: [schedaServer(812, 3)] }], priorita: [200, { ok: true, numero: '812', da: 3, a: 1 }] });
  assert.equal(await M.main(['priorita', '812', '1'], CHIAVE), 1);
  assert.match(s.err.join('\n'), /#812: una priorità 3 non si abbassa/);
  assert.deepEqual(s.corpi.map((c) => c.op), ['schede']);
  assert.match(s.corpi[0].url, /\/routineManutentore$/);
  assert.equal(s.corpi[0].passphrase, 'chiave-di-prova');
});

test('la credenziale viene tutta dall\'ambiente passato: biglietto e ruolo del processo non la cambiano (#2918)', async (t) => {
  const prima = { ruolo: process.env.FILO_ROUTINE_ROLE, biglietto: process.env.FILO_ROUTINE_TICKET };
  process.env.FILO_ROUTINE_ROLE = 'manutentore'; process.env.FILO_ROUTINE_TICKET = 'biglietto-del-processo';
  t.after(() => {
    if (prima.ruolo === undefined) delete process.env.FILO_ROUTINE_ROLE; else process.env.FILO_ROUTINE_ROLE = prima.ruolo;
    if (prima.biglietto === undefined) delete process.env.FILO_ROUTINE_TICKET; else process.env.FILO_ROUTINE_TICKET = prima.biglietto;
  });
  const s = serverFinto(t, { stato: [200, { ok: true }] });
  await M.main(['stato'], CHIAVE);
  await M.main(['stato'], { root: CHIAVE.root, env: { FILO_ROUTINE_ROLE: 'manutentore', FILO_ROUTINE_TICKET: 'biglietto-passato' } });
  assert.deepEqual(s.corpi.map((c) => [c.passphrase, c.ticket]), [['chiave-di-prova', undefined], [undefined, 'biglietto-passato']]);
});

// #2291: con la priorità di adesso ignota (schede illeggibili, o il feedback non fra le schede) il controllo lasciava
// passare l'abbassamento, e una 3 scendeva a 1 senza l'owner.
test('priorità di adesso ignota: niente scrittura sotto la 3; alzare a 3 resta possibile', async (t) => {
  const s = serverFinto(t, { schede: [200, { ok: true, schede: [schedaServer(812, 2)] }], priorita: (b) => [200, { ok: true, numero: b.dati.numero, da: null, a: b.dati.priorita }] });
  assert.equal(await M.main(['priorita', '1994', '1'], CHIAVE), 1);
  assert.match(s.err.join('\n'), /#1994: non so la priorità di adesso/);
  assert.deepEqual(s.corpi.map((c) => c.op), ['schede', 'leggi'], 'senza scheda la chiede al feedback (#3016), qui senza risposta');
  assert.equal(await M.main(['priorita', '1994', '3'], CHIAVE), 0);
  assert.equal(await M.main(['priorita', '812', '1'], CHIAVE), 0);
  assert.deepEqual(s.corpi.filter((c) => c.op === 'priorita').map((c) => c.dati), [{ numero: '1994', priorita: 3 }, { numero: '812', priorita: 1 }]);
});

// #3405: la scheda di un feedback senza il campo dice `prioritaMaiScritta`; il controllo la rifiutava come ignota.
test('una priorità mai scritta si assegna e si archivia; una presente ma illeggibile no', async (t) => {
  const mai = (num) => schedaServer(num, null, { prioritaMaiScritta: true });
  const s = serverFinto(t, {
    schede: [200, { ok: true, schede: [mai(3271), schedaServer(1996, null), mai(3290), schedaServer(700, 1)] }],
    leggi: (b) => [200, { ok: true, scheda: String(b.dati.numero) === '3314' ? mai(3314) : schedaServer(b.dati.numero, null) }],
    priorita: (b) => [200, { ok: true, numero: b.dati.numero, da: 0, a: b.dati.priorita }],
    archivia: (b) => [200, { ok: true, numero: b.dati.numero, doppioneDi: b.dati.doppioneDi }],
  });
  assert.equal(await M.main(['priorita', '3271', '1'], CHIAVE), 0, s.err.join('\n'));
  assert.equal(await M.main(['priorita', '3271', '0'], CHIAVE), 0);
  assert.equal(await M.main(['priorita', '3314', '2'], CHIAVE), 0, 'anche quando il segno arriva dalla lettura del feedback');
  assert.equal(await M.main(['priorita', '1996', '1'], CHIAVE), 1, 'illeggibile resta ignota');
  assert.match(s.err.join('\n'), /#1996: non so la priorità di adesso/);
  assert.equal(await M.main(['archivia', '3290', '700'], CHIAVE), 0);
  assert.equal(await M.main(['archivia', '1996', '700'], CHIAVE), 1);
  assert.deepEqual(s.corpi.filter((c) => c.op === 'priorita').map((c) => c.dati),
    [{ numero: '3271', priorita: 1 }, { numero: '3271', priorita: 0 }, { numero: '3314', priorita: 2 }]);
  assert.deepEqual(s.corpi.filter((c) => c.op === 'archivia').map((c) => c.dati), [{ numero: '3290', doppioneDi: '700' }]);
  assert.equal(M.controlloPriorita(null, 1, { maiScritta: true }).ok, true);
  assert.equal(M.controlloPriorita('FENC1:rotto', 1, { maiScritta: true }).ok, false, 'un valore presente non è mai scritto');
});

test('schede illeggibili: la priorità non scende alla cieca', async (t) => {
  const s = serverFinto(t, { schede: [500, { ok: false, errore: 'interno' }], priorita: [200, { ok: true, numero: '812', da: 3, a: 1 }] });
  assert.equal(await M.main(['priorita', '812', '1'], CHIAVE), 1);
  assert.ok(!s.corpi.some((c) => c.op === 'priorita'));
});

test('un feedback a priorità 3 non si archivia come doppione, se non di un\'altra 3; uno a 1 sì', async (t) => {
  const s = serverFinto(t, {
    schede: [200, { ok: true, schede: [schedaServer(812, 3), schedaServer(815, 1), schedaServer(700, 1), schedaServer(701, 3)] }],
    archivia: (b) => [200, { ok: true, numero: b.dati.numero, doppioneDi: b.dati.doppioneDi }],
  });
  assert.equal(await M.main(['archivia', '812', '700'], CHIAVE), 1);
  assert.match(s.err.join('\n'), /#812: un feedback a priorità 3 non si archivia/);
  assert.equal(await M.main(['archivia', '815', '700'], CHIAVE), 0);
  assert.equal(await M.main(['archivia', '812', '701'], CHIAVE), 0, 'la 3 resta aperta nell\'originale');
  assert.deepEqual(s.corpi.filter((c) => c.op === 'archivia').map((c) => c.dati), [{ numero: '815', doppioneDi: '700' }, { numero: '812', doppioneDi: '701' }]);
});

// #2823.1: il server finto risponde secondo la richiesta. Le schede in programma non hanno #2900, che sta in deposito.
const schedeDelServer = (b) => {
  const tutte = [schedaServer(10, 2), schedaServer(2900, 3)];
  if (Array.isArray(b.dati.numeri)) return [200, { ok: true, schede: tutte.filter((s) => b.dati.numeri.includes(s.num)) }];
  return [200, { ok: true, schede: b.dati.deposito === true ? tutte : tutte.slice(0, 1), ...(b.dati.deposito === true ? {} : { soloProgramma: true }) }];
};

test('#2823.1: priorità e doppione chiedono le schede dei soli numeri che servono, e vedono anche quelli del deposito', async (t) => {
  const s = serverFinto(t, {
    schede: schedeDelServer,
    priorita: (b) => [200, { ok: true, numero: b.dati.numero, da: 3, a: b.dati.priorita }],
    archivia: (b) => [200, { ok: true, numero: b.dati.numero, doppioneDi: b.dati.doppioneDi }],
  });
  assert.equal(await M.main(['priorita', '2900', '1'], CHIAVE), 1, 'la 3 del deposito non si abbassa');
  assert.match(s.err.join('\n'), /#2900: una priorità 3 non si abbassa/);
  assert.equal(await M.main(['archivia', '2900', '10'], CHIAVE), 1, 'né si archivia come doppione di una 2');
  assert.equal(await M.main(['priorita', '10', '1'], CHIAVE), 0);
  assert.deepEqual(s.corpi.filter((c) => c.op === 'schede').map((c) => c.dati), [{ numeri: ['2900'] }, { numeri: ['2900', '10'] }, { numeri: ['10'] }],
    'nessuna richiesta sfoglia il deposito');
});

test('#2823.1: l\'attesa dice chi è entrato in programma con lei', async (t) => {
  const s = serverFinto(t, {
    attesa: (b) => [200, { ok: true, numero: b.dati.numero, aspetta: b.dati.aspetta, programma: { entrati: [{ numero: '#20', perche: 'attesa', di: '#10' }] } }],
  });
  assert.equal(await M.main(['attesa', '10', '20'], CHIAVE), 0);
  assert.match(s.out.join('\n'), /^#10 aspetta #20\.\nEntrati in programma \(1\): #20 \(lo aspetta #10\)\.$/);
});

test('#2823.1: il contesto del mattino, la chat e le novità sfogliano il deposito; la sveglia e l\'ordine guardano il programma', async (t) => {
  const s = serverFinto(t, {
    schede: schedeDelServer,
    stato: [200, { ok: true, segnali: [], ordine: ['10'], parallelismo: 1, parallelismoEffettivo: 1, freno: 1 }],
    taccuino: [200, { ok: true, testo: 'Il taccuino.', versione: 1 }],
    spesa: [200, { ok: true }],
  });
  // Un repo piccolo coi soli file che le novità leggono: i rami del repo vero sono centinaia.
  const repo = repoConRami([], cartellaTemporanea('manutentore-2823-1'));
  t.after(() => togliCartella(repo));
  for (const f of ['patchNotes.js', 'capabilities.js']) {
    mkdirSync(join(repo, 'src', 'shared'), { recursive: true });
    writeFileSync(join(repo, 'src', 'shared', f), readFileSync(join(RADICE, 'src', 'shared', f)));
  }
  const opz = ['--senza-fetch', '--giorni', '0', '--clone-server', join(repo, 'nessun-clone')];
  const corsa = async (argv) => {
    const n = s.corpi.length;
    const esito = await M.main([...argv, ...opz], { env: CHIAVE.env, root: repo });
    return { esito, deposito: s.corpi.slice(n).filter((c) => c.op === 'schede').map((c) => c.dati.deposito === true) };
  };
  const contesto = await corsa(['contesto']);
  assert.deepEqual(contesto, { esito: 0, deposito: [true] });
  assert.match(s.out.join('\n'), /2900/, 'il mattino vede l\'aperto del deposito');
  assert.deepEqual(await corsa(['chat', '--stampa']), { esito: 0, deposito: [true] });
  assert.deepEqual((await corsa(['novita'])).deposito, [true], 'le novità leggono le schede di tutti gli aperti');
  assert.deepEqual(await corsa(['sveglia']), { esito: 0, deposito: [false] });
  assert.deepEqual(await corsa(['ordine']), { esito: 0, deposito: [false] });
});

test('#2338: l5, l4, bilanci e passa chiamano le operazioni del server coi campi loro, e gli storti non partono', async (t) => {
  const s = serverFinto(t, {
    'l5.elenco': [200, { ok: true, richieste: [{ id: 'r1', numero: '#900', repo: 'server', ramo: 'worker/x', sha: 'a'.repeat(40), controlli: ['guard_the_guards'], file: ['functions/src/routine/deliver.js'], allOwner: ['.github/workflows/deploy.yml (le automazioni di filo-security)'] }], nonFidate: 2 }],
    'l5.approva': [200, { ok: true, numero: '#900', repo: 'app', result: 'merged' }],
    'l4.elenco': [200, { ok: true, bocciature: [{ num: '#901', sha: 'b'.repeat(40), titolo: 'Un titolo', motivo: 'Riga uno.\nRiga due.' }], soloFatti: [{ num: '#903', branch: 'worker/y', nonFidato: true }] }],
    'l4.salta': [200, { ok: true, numero: '901', esito: 'attesa_unit' }],
    bilanci: (b) => [200, { ok: true, bilanci: Object.assign({ cap3: 3, cap2: 1, cap1: 0, tettoVerifiche: 6 }, b.dati), ...(Object.keys(b.dati || {}).length ? { cambi: Object.keys(b.dati) } : {}) }],
    passa: [200, { ok: true, numero: '902', figli: ['#902.1'] }],
  });
  assert.equal(await M.main(['l5'], CHIAVE), 0);
  assert.equal(await M.main(['l5', 'approva', 'r1'], CHIAVE), 0);
  assert.equal(await M.main(['l4'], CHIAVE), 0);
  assert.equal(await M.main(['l4', 'salta', '901', 'b'.repeat(40)], CHIAVE), 0);
  assert.equal(await M.main(['bilanci'], CHIAVE), 0);
  assert.equal(await M.main(['bilanci', '--cap3', '4', '--tetto', '8'], CHIAVE), 0);
  assert.equal(await M.main(['passa', '902', 'resta', 'un', 'caso', 'raro'], CHIAVE), 0);
  assert.deepEqual(s.corpi.map((c) => [c.op, c.dati]), [
    ['l5.elenco', {}], ['l5.approva', { id: 'r1' }], ['l4.elenco', {}], ['l4.salta', { numero: '901', sha: 'b'.repeat(40) }],
    ['bilanci', {}], ['bilanci', { cap3: 4, tettoVerifiche: 8 }], ['passa', { numero: '902', testo: 'resta un caso raro' }],
  ]);
  const out = s.out.join('\n');
  assert.match(out, /r1 {2}#900 \(server\) aaaaaaaaaaaa worker\/x: guard_the_guards\n {4}functions\/src\/routine\/deliver\.js\n {4}resta all'owner: \.github/);
  assert.match(out, /\(2 su lavori non fidati o a catena sporca: restano all'owner\)/);
  assert.match(out, /#901 b{40} «Un titolo»\n {4}Riga uno\.\n {4}Riga due\./);
  // Una bocciatura con la nota di un controllo non fidato: il fatto soltanto, e decide l'owner.
  assert.match(out, /#903 worker\/y: bocciato, nota scritta da un controllo non fidato, decide l'owner/);
  assert.match(out, /Bilanci: 3 → 4, 2 → 1, 1 → 0; tetto totale delle verifiche 8\. Cambiati: cap3, tettoVerifiche \(scritto nel recap\)\./);
  assert.match(out, /#902 passa al controllo di sicurezza; quello che resta va in #902\.1\./);
  const n = s.corpi.length;
  assert.equal(await M.main(['l5', 'approva'], CHIAVE), 1);
  assert.equal(await M.main(['l4', 'salta', '901'], CHIAVE), 1);
  assert.equal(await M.main(['bilanci', '--tetto', 'tanti'], CHIAVE), 1);
  assert.equal(await M.main(['passa'], CHIAVE), 1);
  assert.equal(s.corpi.length, n);
});

test('#2921: l4 rimanda manda numero, sha e cosa correggere da stdin; senza sha o senza testo non parte', async (t) => {
  const s = serverFinto(t, { 'l4.rimanda': [200, { ok: true, numero: '901', sha: 'b'.repeat(40) }] });
  const { Readable } = await import('node:stream');
  const stdin = Object.getOwnPropertyDescriptor(process, 'stdin');
  const conStdin = (testo) => Object.defineProperty(process, 'stdin', { configurable: true, value: Object.assign(Readable.from([Buffer.from(testo)]), { isTTY: false }) });
  t.after(() => Object.defineProperty(process, 'stdin', stdin));
  conStdin('Controlla il mittente prima di scrivere.\n');
  assert.equal(await M.main(['l4', 'rimanda', '#901', 'b'.repeat(40), '-'], CHIAVE), 0);
  assert.deepEqual(s.corpi.map((c) => [c.op, c.dati]), [['l4.rimanda', { numero: '901', sha: 'b'.repeat(40), testo: 'Controlla il mittente prima di scrivere.' }]]);
  assert.match(s.out.join('\n'), /#901: rimandato in correzione/);
  conStdin('   \n');
  assert.equal(await M.main(['l4', 'rimanda', '901', 'b'.repeat(40), '-'], CHIAVE), 1);
  assert.equal(await M.main(['l4', 'rimanda', '901', '-'], CHIAVE), 1);
  assert.equal(s.corpi.length, 1);
  assert.match(s.err.join('\n'), /l4 rimanda <N> <sha del commit bocciato> -/);
});

test('i comandi scrivono le operazioni del server coi campi suoi', async (t) => {
  const s = serverFinto(t, {
    ordine: (b) => [200, { ok: true, ...b.dati, parallelismoEffettivo: 4 }],
    attesa: [200, { ok: true, numero: '815', aspetta: '812' }],
    sveglia: [200, { ok: true, sveglia: { alle: '2026-11-01T07:00:00.000Z' } }],
    account: [200, { ok: true, primo: 'B', spenti: { A: true, B: false } }],
    routine: [200, { ok: true, accese: false }],
  });
  assert.equal(await M.main(['accendi', '812,815'], CHIAVE), 0);
  assert.equal(await M.main(['parallelo', '4'], CHIAVE), 0);
  assert.equal(await M.main(['attesa', '815', '812'], CHIAVE), 0);
  assert.equal(await M.main(['sveglia-tra', '15', '--perche', 'il deploy'], CHIAVE), 0);
  assert.equal(await M.main(['account', 'A', 'spento'], CHIAVE), 0);
  assert.equal(await M.main(['account', 'primo', 'B'], CHIAVE), 0);
  assert.equal(await M.main(['routine', 'spente'], CHIAVE), 0);
  assert.deepEqual(s.corpi.map((c) => [c.op, c.dati]), [
    ['ordine', { ordine: ['812', '815'] }], ['ordine', { parallelismo: 4 }], ['attesa', { numero: '815', aspetta: '812' }],
    ['sveglia', { traMinuti: 15, perche: 'il deploy' }], ['account', { spegni: 'A' }], ['account', { primo: 'B' }], ['routine', { accese: false }],
  ]);
  // Gli storti non partono: niente chiamata.
  const n = s.corpi.length;
  assert.equal(await M.main(['sveglia-tra', '2'], CHIAVE), 1);
  assert.equal(await M.main(['parallelo', 'tanti'], CHIAVE), 1);
  assert.equal(await M.main(['taccuino', 'scrivi', '-'], CHIAVE), 1);
  assert.match(s.err.join('\n'), /--versione <V>/);
  assert.equal(s.corpi.length, n);
});

test('#2014: compito con «non prima di», modello e sforzo: il corpo per il server e i rifiuti prima di chiamare', async (t) => {
  const { richiestaCompito, rigaCompito } = await import('../../scripts/lib/manutentore-compito.mjs');
  const ADESSO = Date.UTC(2026, 11, 17, 21, 0);
  const H = 60 * 60 * 1000;
  const dati = (argv) => { const q = richiestaCompito(['compito', 'x', '-', ...argv], { titolo: 'x', istruzioni: 'y', adessoMs: ADESSO }); assert.equal(q.ok, true, q.motivo); return q.dati; };
  assert.deepEqual(dati(['--non-prima-di', '+2h', '--urgenza', '30', '--modello', 'opus', '--sforzo', 'high', '--ambito', 'server']), {
    titolo: 'x', istruzioni: 'y', urgenza: 30, alle: new Date(ADESSO + 2 * H).toISOString(), modello: 'opus', sforzo: 'high', ambito: 'server',
  });
  assert.equal(dati(['--non-prima-di=+1d']).alle, new Date(ADESSO + 24 * H).toISOString());
  assert.equal(dati(['--non-prima-di', '2026-12-20 09:00']).alle, '2026-12-20T08:00:00.000Z', 'senza zona è ora italiana, anche su una macchina in UTC');
  assert.equal(dati(['--alle', '2026-12-20T09:00:00Z']).alle, '2026-12-20T09:00:00.000Z', 'il nome di prima vale ancora');
  assert.deepEqual(dati([]), { titolo: 'x', istruzioni: 'y' }, 'senza opzioni parte al suo turno, col modello dell’agente');
  for (const [argv, motivo] of [
    [['--non-prima-di', 'domani'], /^--non-prima-di: «domani» non è una data e ora/],
    [['--non-prima-di', '2026-02-30 10:00'], /non è un giorno o un'ora che esiste/],
    [['--alle', '2026-12-01T09:00Z'], /^--alle: .*già passato/],
    [['--non-prima-di', '+2h', '--alle', '2026-12-20T09:00Z'], /scrivine una/],
    [['--modello', 'gpt-5'], /^--modello fra opus/], [['--sforzo', 'tanto'], /^--sforzo fra low/], [['--urgenza', 'alta'], /intero da 0 a 99/],
  ]) {
    const q = richiestaCompito(['compito', 'x', '-', ...argv], { adessoMs: ADESSO });
    assert.equal(q.ok, false, argv.join(' '));
    assert.match(q.motivo, motivo, argv.join(' '));
  }
  const conOra = { titolo: 'x', istruzioni: 'y', alle: new Date(ADESSO + 2 * H).toISOString() };
  assert.match(rigaCompito({ compito: 'C-14', fiducia: 'fidato', alle: conOra.alle }, conOra), /^Aperto il compito C-14 \(fidato\), non prima di ven 18\/12 00:00: mettilo nell'ordine/);
  assert.match(rigaCompito({ compito: 'C-14', fiducia: 'fidato' }, conOra), /\nATTENZIONE: il server non ha confermato «non prima di ven 18\/12 00:00»: il compito parte al suo turno\./);
  assert.doesNotMatch(rigaCompito({ compito: 'C-15' }, { titolo: 'x' }), /non prima|ATTENZIONE/);

  // Dal comando: le opzioni non finiscono nel titolo, e una data storta non parte.
  const s = serverFinto(t, { compito: (b) => [200, { ok: true, compito: 'C-16', fiducia: 'fidato', ...(b.dati.alle ? { alle: b.dati.alle } : {}) }] });
  const { Readable } = await import('node:stream');
  const stdin = Object.getOwnPropertyDescriptor(process, 'stdin');
  t.after(() => Object.defineProperty(process, 'stdin', stdin));
  const conStdin = () => Object.defineProperty(process, 'stdin', { configurable: true, value: Object.assign(Readable.from([Buffer.from('Rileggi i canali.\n')]), { isTTY: false }) });
  conStdin();
  const prima = Date.now();
  assert.equal(await M.main(['compito', 'Revisione', 'di', 'sicurezza', '-', '--non-prima-di', '+2h', '--modello', 'opus', '--sforzo', 'high'], CHIAVE), 0, s.err.join('\n'));
  const corpo = s.corpi.pop().dati;
  assert.deepEqual([corpo.titolo, corpo.istruzioni, corpo.modello, corpo.sforzo], ['Revisione di sicurezza', 'Rileggi i canali.', 'opus', 'high']);
  const alle = Date.parse(corpo.alle);
  assert.ok(alle >= prima + 2 * H && alle <= Date.now() + 2 * H, corpo.alle);
  assert.match(s.out.join('\n'), /Aperto il compito C-16 \(fidato\), non prima di /);
  conStdin();
  assert.equal(await M.main(['compito', 'x', '-', '--non-prima-di', '31/02/2027 10:00'], CHIAVE), 1);
  assert.match(s.err.join('\n'), /--non-prima-di: «31\/02\/2027 10:00» non è un giorno/);
  assert.equal(s.corpi.length, 0);
});

test('#2269: l\'ordine e le attese portano gli id dei compiti, e compito ne apre uno con le istruzioni da stdin', async (t) => {
  const s = serverFinto(t, {
    ordine: (b) => [200, { ok: true, ...b.dati, parallelismoEffettivo: 2, pronti: { pronti: ['812'], servono: 4 } }],
    attesa: [200, { ok: true, numero: '815', aspetta: 'C-12' }],
    compito: [200, { ok: true, compito: 'C-13', fiducia: 'non_fidato' }],
  });
  assert.equal(await M.main(['accendi', '812,c-12,815'], CHIAVE), 0);
  assert.match(s.out.join('\n'), /compito C-12.*\nORDINE CORTO: pronti 1, ne servono almeno 4/);
  assert.equal(await M.main(['attesa', '815', 'C-12'], CHIAVE), 0);
  assert.match(s.out.join('\n'), /#815 aspetta il compito C-12: parte quando il compito chiude\./);
  const { Readable } = await import('node:stream');
  const stdin = Object.getOwnPropertyDescriptor(process, 'stdin');
  Object.defineProperty(process, 'stdin', { configurable: true, value: Object.assign(Readable.from([Buffer.from('Rivedi tutti gli hover.\n')]), { isTTY: false }) });
  t.after(() => Object.defineProperty(process, 'stdin', stdin));
  assert.equal(await M.main(['compito', 'Revisione', 'degli', 'hover', '-', '--urgenza', '30'], CHIAVE), 0);
  assert.deepEqual(s.corpi.map((c) => [c.op, c.dati]), [
    ['ordine', { ordine: ['812', 'C-12', '815'] }], ['attesa', { numero: '815', aspetta: 'C-12' }],
    ['compito', { titolo: 'Revisione degli hover', istruzioni: 'Rivedi tutti gli hover.', urgenza: 30 }],
  ]);
  assert.match(s.out.join('\n'), /Aperto il compito C-13 \(non_fidato\): mettilo nell'ordine/);
  // Gli storti non partono.
  const n = s.corpi.length;
  assert.equal(await M.main(['compito', 'x', '-', '--urgenza', 'alta'], CHIAVE), 1);
  assert.equal(await M.main(['compito', '-'], CHIAVE), 1);
  assert.equal(await M.main(['attesa', '815', 'C-0'], CHIAVE), 1);
  assert.equal(await M.main(['pacchetto', '812,C-12'], CHIAVE), 1, 'un compito non sta in un pacchetto');
  assert.equal(s.corpi.length, n);
});

test('senza chiave né biglietto del manutentore non si chiama il server, e si dice come averla', async (t) => {
  const s = serverFinto(t, {});
  assert.equal(await M.main(['stato'], { env: {}, root: cartellaTemporanea('manutentore-senza') }), 1);
  assert.match(s.err.join('\n'), /routine-keys\.mjs crea <nome> manutentore/);
  assert.equal(s.corpi.length, 0);
});

test('il giorno del contesto è quello italiano', () => {
  assert.match(M.giornoDi(Date.parse('2026-10-31T23:30:00Z')), /^2026-11-01$/);
});

test('indicazione con la sola chiave: la manda al server, senza riscrivere il taccuino, e dice canale e fiducia (#2340.3, #3016)', async (t) => {
  const s = serverFinto(t, { 'taccuino.indicazione': () => [200, { ok: true, id: 'I-5', canale: 'chiave', fiducia: 'non_fidato', taccuinoFidato: true }] });
  assert.equal(await M.main(['indicazione', 'meno', 'riallineamenti'], CHIAVE), 0);
  assert.deepEqual(s.corpi.map((c) => [c.op, c.dati]), [['taccuino.indicazione', { testo: 'meno riallineamenti' }]]);
  assert.match(s.out.join('\n'), /Indicazione I-5 nell'elenco, con una chiave, NON fidata.*Il testo del taccuino è rimasto fidato\./);
  assert.equal('conIndicazione' in M, false, 'il formato dell\'indicazione non ha una copia nello strumento');
});

test('il redattore: una promessa su un lavoro che non è nell\'ordine né a 3 si rifiuta, come un link nuovo (#2269)', () => {
  const blocco = { version: '0.2.255', features: ['Le schede si trascinano. Guida su https://filo.app/guida'], fixes: ['Il menu si apre.'] };
  const schede = [schedaServer(812, 1), schedaServer(813, 0), schedaServer(900, 2), schedaServer(950, 3)];
  const ordine = ['813', 'C-4', '812'];
  const base = { versione: '0.2.255', features: [{ testo: 'Le schede si trascinano (guida su https://filo.app/guida).', da: [1] }], fixes: ['Il menu si apre.'] };
  assert.equal(M.controllaNovita(base, { blocco, schede, ordine }).ok, true);
  const fuori = M.controllaNovita({ ...base, features: [...base.features, 'Altri formati in arrivo.'], promesse: [{ numero: '900', riga: 'Altri formati in arrivo.' }] }, { blocco, schede, ordine });
  assert.equal(fuori.ok, false);
  assert.match(fuori.errori.join('\n'), /promessa su #900, che non è nell'ordine né a priorità 3/, 'una 2 fuori ordine non è più la rosa');
  const taciuta = M.controllaNovita({ ...base, features: [...base.features, 'Il supporto per i PDF è in arrivo.'] }, { blocco, schede, ordine });
  assert.match(taciuta.errori.join('\n'), /non dice da quali righe dei worker nasce/);
  for (const n of ['812', '813', '950']) {
    assert.equal(M.controllaNovita({ ...base, features: [...base.features, 'Altri formati in arrivo.'], promesse: [{ numero: n, riga: 'Altri formati in arrivo.' }] }, { blocco, schede, ordine }).ok, true, `#${n}`);
  }
  const link = M.controllaNovita({ ...base, fixes: ['Il menu si apre: vedi www.altro.example/x'] }, { blocco, schede, ordine });
  assert.match(link.errori.join('\n'), /link che le righe dei worker non avevano: www\.altro\.example\/x/);
  assert.match(M.controllaNovita({ ...base, versione: '0.2.254' }, { blocco, schede, ordine }).errori[0], /il blocco in cima è 0\.2\.255/);
  const ctx = M.contestoRedattore({ blocco, capacita: '• Trascinare', schede, ordine });
  assert.match(ctx, /## I lavori nell'ordine\n\n#813 .*\n#812 /, 'nella sequenza dell\'ordine');
  assert.match(ctx, /## Priorità 3 in corso\n\n#950 /);
  assert.doesNotMatch(ctx, /#900|rosa/);
});

test('il redattore: una riga tiene la segnalazione delle righe lette, e la consegna porta le impronte di quelle righe', async () => {
  const { impronta } = await import('../../scripts/release-novita.mjs');
  const blocco = { version: '0.2.255', features: [{ testo: 'Le novità in una pagina.', segnalazione: 1956 }, 'Il menu si apre.'], fixes: ['Download più veloci.'] };
  const base = { versione: '0.2.255', features: [{ testo: 'Tutte le novità in una pagina, e il menu si apre.', segnalazione: 1956, da: [1, 2] }], fixes: ['Download più veloci.'] };
  const buona = M.controllaNovita(base, { blocco, schede: [] });
  assert.equal(buona.ok, true, (buona.errori || []).join('\n'));
  assert.deepEqual(buona.novita.features, [{ testo: 'Tutte le novità in una pagina, e il menu si apre.', segnalazione: 1956 }]);
  assert.deepEqual(buona.novita.originali, ['Le novità in una pagina.', 'Il menu si apre.', 'Download più veloci.'].map(impronta));
  const estranea = M.controllaNovita({ ...base, features: [{ testo: 'Altro.', segnalazione: 42 }] }, { blocco, schede: [] });
  assert.match(estranea.errori.join('\n'), /la segnalazione 42 non sta fra le righe dei worker/);
  const senzaNumero = M.controllaNovita({ ...base, features: [{ testo: 'Altro.', segnalazione: 'tanti' }] }, { blocco, schede: [] });
  assert.match(senzaNumero.errori.join('\n'), /segnalazione è il numero intero/);
  assert.equal(M.controllaNovita({ ...base, features: [{ testo: '   ', segnalazione: 1956 }] }, { blocco, schede: [] }).ok, false);
  assert.match(M.contestoRedattore({ blocco, schede: [] }), /1\. \[segnalazione 1956\] Le novità in una pagina\./);
  // Dimenticata dal redattore, la segnalazione viene dalle righe d'origine (citate in da, o copiate uguali).
  const dimenticata = M.controllaNovita({ ...base, features: [{ testo: 'Novità e menu.', da: [1, 2] }, 'Le novità in una pagina.'] }, { blocco, schede: [] });
  assert.deepEqual(dimenticata.novita.features, [{ testo: 'Novità e menu.', segnalazione: 1956 }, { testo: 'Le novità in una pagina.', segnalazione: 1956 }]);
  const due = { version: '0.2.255', features: [{ testo: 'A.', segnalazione: 1956 }, { testo: 'B.', segnalazione: 1960 }], fixes: [] };
  // #2270: da righe con segnalazioni diverse la riga le tiene tutte, come la riga di un pacchetto.
  assert.deepEqual(M.controllaNovita({ versione: '0.2.255', features: [{ testo: 'A e B.', da: [1, 2] }] }, { blocco: due, schede: [] }).novita.features, [{ testo: 'A e B.', segnalazione: [1956, 1960] }]);
  assert.equal(M.controllaNovita({ versione: '0.2.255', features: [{ testo: 'A e B.', da: [1, 2], segnalazione: 1960 }] }, { blocco: due, schede: [] }).ok, true);
  const elenco = M.controllaNovita({ versione: '0.2.255', features: [{ testo: 'A e B.', da: [1, 2], segnalazione: [1956, 1960] }] }, { blocco: due, schede: [] });
  assert.deepEqual(elenco.novita.features, [{ testo: 'A e B.', segnalazione: [1956, 1960] }]);
  assert.match(M.controllaNovita({ versione: '0.2.255', features: [{ testo: 'A.', segnalazione: [1956, 42] }] }, { blocco: due, schede: [] }).errori.join('\n'), /la segnalazione 42 non sta/);
  assert.match(M.controllaNovita({ versione: '0.2.255', features: [{ testo: 'A.', segnalazione: [1956, 1956] }] }, { blocco: due, schede: [] }).errori.join('\n'), /l'elenco dei numeri/);
  assert.match(M.contestoRedattore({ blocco: { version: '0.2.255', features: [{ testo: 'A e B.', segnalazione: [1956, 1960] }], fixes: [] }, schede: [] }), /1\. \[segnalazioni 1956, 1960\] A e B\./);
});

test('il ruolo nomina solo sottocomandi che lo script accetta, e lo script li elenca tutti nel ruolo', () => {
  const nominati = [...RUOLO.matchAll(/npm run manutentore -- ([a-z0-9-]+)/g)].map((m) => m[1]);
  const fuori = nominati.filter((c) => !M.SOTTOCOMANDI.includes(c));
  assert.deepEqual([...new Set(fuori)], [], 'sottocomandi nel ruolo che lo script non conosce');
  const strumenti = RUOLO.slice(RUOLO.indexOf('## Gli strumenti'));
  const mancanti = M.SOTTOCOMANDI.filter((c) => !new RegExp(`(?:-- |\\| |\\b)${c}\\b`).test(strumenti));
  assert.deepEqual(mancanti, [], 'sottocomandi che il ruolo non dice');
});

test('la chat parte col file del contesto intero e dice dove vanno le indicazioni', () => {
  const m = M.primoMessaggioChat('/tmp/x/contesto.md');
  assert.match(m, /\/tmp\/x\/contesto\.md: leggilo tutto/);
  assert.match(m, /npm run manutentore -- indicazione/);
  assert.doesNotMatch(m, /"/, 'niente virgolette: su Windows passa da una shell');
});

// #1787: la spesa del manutentore dice anche quanto resta, le ultime 24 ore, le accensioni e se i freni sono spenti.
test('la spesa per account porta quanto resta, le ultime 24 ore e le accensioni; un numero mancante non compare', () => {
  const settimana = Date.parse('2026-10-27T17:00:00Z');
  const rinnovo = Date.parse('2026-11-03T17:00:00Z');
  const righe = M.righeSpesa({
    ok: true, freni: 'attivi',
    accounts: {
      B: { usdSettimana: 1620, pct: 81, limite: 80, settimanaDaMs: settimana, rinnovoAtMs: rinnovo, fermo: 'riserva', accensioni24h: 0 },
      A: { usdSettimana: 800, pct: 40, limite: 90, usd24h: 95, accensioniSettimana: 12, accensioni24h: 4, settimanaDaMs: settimana, rinnovoAtMs: rinnovo },
    },
  });
  assert.deepEqual(righe, [
    '- A: 800.00 $ dal 2026-10-27 17:00, 40% della quota, resta 50%, ultime 24 ore 95.00 $, accensioni: 12 in settimana, 4 nelle ultime 24 ore, rinnovo 2026-11-03 17:00.',
    '- B: 1620.00 $ dal 2026-10-27 17:00, 81% della quota, resta 0%, accensioni: 0 nelle ultime 24 ore, rinnovo 2026-11-03 17:00, fermo: riserva.',
  ]);
  const senzaFreni = M.righeSpesa({ ok: true, freni: 'numeri_assenti', accounts: { A: { usdSettimana: 5, pct: 1, usd24h: null, accensioniSettimana: null } } });
  assert.doesNotMatch(senzaFreni[0], /ultime 24 ore|accensioni|resta/);
  assert.match(senzaFreni[1], /non frenano: dosa tu sulla settimana/);
});

// #2884: oltre la stima, la prova, la taratura misurata e il reset si leggono anche nella spesa del manutentore.
test('la spesa dice oltre la stima, un lavoro alla volta, la taratura misurata e il reset', () => {
  const t = Date.parse('2026-12-05T14:00:00Z');
  const [riga] = M.righeSpesa({ ok: true, freni: 'attivi', accounts: {
    B: { usdSettimana: 2613, pct: 99, oltreStima: true, pctStimata: 100.5, prova: true, limite: 100, settimanaDaMs: t, rinnovoAtMs: t, resetAtMs: t, misura: { usd: 2667, atMs: t } },
  } });
  assert.equal(riga, '- B: 2613.00 $ dal 2026-12-05 14:00, oltre la stima (101% contato), un lavoro alla volta, rinnovo 2026-12-05 14:00, resettato il 2026-12-05 14:00, taratura misurata 2667.00 $ il 2026-12-05 14:00.');
  assert.equal(M.controlliLocali('reset', ['reset', 'B']), '');
  assert.equal(M.controlliLocali('reset', ['reset', 'B', 'annulla']), '');
  assert.match(M.controlliLocali('reset', ['reset', 'C']), /reset <A\|B> \[annulla\]/);
});

// #3043 (SPEC-FILA § 3.8): il mattino non censisce più le schede, le scrive l'agente che legge; guarda i numeri della fila.
test('la decisione del mattino guarda i numeri della fila, senza il censimento delle schede, e sa fare la prova a secco (#1786, #3043)', () => {
  const mattino = RUOLO.slice(RUOLO.indexOf('- **`mattino`**'), RUOLO.indexOf('- **gli altri motivi**')).replace(/\s+/g, ' ');
  for (const p of ['`stato --fila`', '`giro`', '`fermi`', 'N e i giri', 'il recap', 'il taccuino']) assert.ok(mattino.includes(p), p);
  assert.doesNotMatch(mattino, /feedback:schede|censimento|`rileggi`|--da-zero/);
  assert.match(mattino, /a secco .*nel recap come proposta, senza lanciarne nessuno/);
});

// La prova a secco è dell'intera giornata: un battito che riscrivesse ordine e N la renderebbe bagnata un'ora dopo.
test('l\'indicazione a secco vale per ogni accensione e la decisione a secco non la toglie (#1786)', () => {
  const inizio = RUOLO.indexOf('- **`mattino`**');
  const fine = RUOLO.indexOf('- **gli altri motivi**');
  const fuori = (RUOLO.slice(0, inizio) + RUOLO.slice(fine)).replace(/\s+/g, ' ');
  const regola = fuori.slice(fuori.indexOf('**A secco.**'));
  assert.ok(fuori.includes('**A secco.**'), 'la regola a secco fuori dalla voce del mattino');
  assert.match(regola, /ogni accensione finché sta nel taccuino, battiti e sveglie compresi/);
  for (const v of ['giri', 'N', 'priorità', 'pacchetti', 'attese', 'migrazione', 'sblocchi']) assert.ok(regola.includes(v), v);
  assert.match(regola, /lascia l'indicazione al suo posto/);
  assert.doesNotMatch(RUOLO.replace(/\s+/g, ' '), /togli l'indicazione dal taccuino/);
  const spec = readFileSync(risolvi(RADICE, 'docs/SPEC-MANUTENTORE.md'), 'utf8').replace(/\s+/g, ' ');
  assert.doesNotMatch(spec, /censimento delle schede parte da lui/);
  assert.match(spec, /\*\*A secco\.\*\*.*nessuna accensione \(mattino, battito, sveglia\) cambia il lavoro/);
});

// #3431: coi giudici fermi il server sveglia subito; che lo faccia lo prova functions/test/allarme-chiave-3431.test.js.
test('il ruolo mette la chiave dei modelli fra i segnali che svegliano subito, non fra quelli che aspettano la raccolta', () => {
  const ruolo = RUOLO.replace(/\s+/g, ' ');
  const raccolta = /e dopo la loro raccolta ([^.]*)\./.exec(ruolo);
  assert.ok(raccolta, 'la frase dei segnali raccolti non c\'è più');
  assert.deepEqual(raccolta[1].match(/`[a-z_]+`/g), ['`fermo_owner`', '`costi`', '`rilettura`']);
  assert.ok(ruolo.slice(0, raccolta.index).includes('la chiave dei modelli che rifiuta per soldi (`chiave_modelli`)'));
});

// #3043 (SPEC-FILA § 3.8): dal ruolo escono le regole dell'ordine; restano la fila fra 150 e 200, i giri, la migrazione.
test('il ruolo non ha più regole dell\'ordine: la fila fra 150 e 200 coi giri di lettura, la migrazione e il passo dopo (#3043)', () => {
  const piatto = (t) => t.replace(/\s+/g, ' ');
  const ruolo = piatto(RUOLO);
  // La ricerca che la segnalazione chiede: nessuna di queste parole nel ruolo nuovo.
  for (const parola of [/2×N/, /\brosa\b/i, /ordine corto/i, /Le regole dell'ordine/, /censimento delle schede/, /L'ordine è l'unica condizione/, /ORDINE CORTO/]) {
    assert.doesNotMatch(ruolo, parola, String(parola));
  }
  const fila = piatto(RUOLO.slice(RUOLO.indexOf('## La fila'), RUOLO.indexOf('## Cosa puoi')));
  assert.match(fila, /tenere la fila \*\*fra 150 e 200 lavori\*\* \(numeri in configurazione\)/);
  assert.match(fila, /conti i lavori in fila .*senza rileggere i feedback; se sono pochi lanci giri di lettura .*uno dopo l'altro, finché la fila torna nella fascia o non resta niente da giudicare\. Quanti e quando lo decidi tu\./);
  assert.match(fila, /niente da giudicare, lanci un giro sul catalogo \(`giro lancia --catalogo`\)/);
  assert.match(fila, /doppioni e unioni su tutta la fila/);
  // La migrazione nell'ordine di § 4: prova a secco e domanda, lotti dopo il sì, giri, accensione, ritorno e passo 5.
  const passi = ['`fila migrazione secco`', '`{ "tipo": "migrazione_fila" }`', '`fila migrazione applica`', '`giro lancia --migrazione`', '`fila migrazione accendi`', '`fila migrazione ritorno`', 'Una settimana dopo l\'accensione senza ritorni apri il feedback che toglie dal server e dagli strumenti l\'ordine scritto a mano']
    .map((p) => fila.indexOf(p));
  assert.ok(passi.every((p) => p >= 0), `passi mancanti: ${passi}`);
  assert.deepEqual([...passi].sort((a, b) => a - b), passi);
  // Gli incagliati e il recap restano suoi; i rilievi messi da parte li giudica il giro.
  assert.match(ruolo, /\*\*I lavori incagliati\.\*\*/);
  assert.match(ruolo, /Un interno messo da parte nasce a 1 «da giudicare», a ogni livello: lo giudica il giro di lettura/);
  const spec = piatto(readFileSync(risolvi(RADICE, 'docs/SPEC-MANUTENTORE.md'), 'utf8'));
  for (const parola of [/2×N/, /\brosa\b/i, /L'ordine non resta mai corto/, /Il criterio dell'ordine/]) assert.doesNotMatch(spec, parola, String(parola));
  assert.match(spec, /\*\*La fila fra 150 e 200 lavori\*\*/);
});

// Il segno «lavoro server» non aspetta l'owner (#2269 punto 6): neanche lo strumento lo deve far chiedere a lui.
test('un segno «lavoro server» non confermato non si chiede all\'owner: un fidato entra nell\'ordine lo stesso (#2269)', () => {
  const riga = M.rigaSegnoServer(true, { ok: true, numero: '900' });
  assert.match(riga, /^SEGNO NON MESSO/);
  assert.match(riga, /non chiedere il segno all'owner/);
  assert.match(riga, /mettilo nell'ordine lo stesso: il primo giro consegna «design --reason locale» e il server lo segna da sé/);
  assert.doesNotMatch(riga, /chiedi all'owner/);
});

// Il segno lo mette il server alla consegna design + locale: aspettarlo dall'owner tiene fuori un fidato per giorni (#2261).
test('un fidato che tocca il server entra in fila senza il segno, e il segno non è una cosa dell\'owner (#2261, #3043)', () => {
  const sezione = RUOLO.slice(RUOLO.indexOf('## Spesa, account e compiti'), RUOLO.indexOf('## Guasti')).replace(/\s+/g, ' ');
  const regola = sezione.slice(sezione.indexOf('**Il segno «lavoro server».**'));
  assert.ok(sezione.includes('**Il segno «lavoro server».**'), 'la regola sta accanto a spesa e compiti');
  assert.match(regola, /Un feedback fidato che tocca il server entra in fila anche senza il segno/);
  assert.match(regola, /consegna `design --reason locale`, e il server gli mette il segno da sé e lo passa ai lavori server/);
  assert.match(regola, /non va fra le sue cose da fare, né nel recap né nelle domande/);
  const piatto = RUOLO.replace(/\s+/g, ' ');
  assert.doesNotMatch(piatto, /(chiedi|chiedere|domanda)[^.]*all'owner[^.]*segno «lavoro server»/);
  assert.doesNotMatch(piatto, /segno «lavoro server»[^.]*(lo mette|lo chiedi a|aspetta) l'owner/);
});

test('lo stato elenca le corse in coda senza lavori: repository, workflow, sha, da quanto e chi le aspetta (#2417)', () => {
  const corseFerme = {
    sogliaMin: 20,
    corse: [
      { repo: 'server', workflow: 'suite.yml', sha: 'd2e2bd6'.padEnd(40, '0'), id: 43097094859, minuti: 37, feedback: '2258', url: 'https://github.com/x/actions/runs/43097094859' },
      { repo: 'app', workflow: 'verifica-linux.yml', sha: 'f'.repeat(40), id: 43097090341, minuti: 41, feedback: '', url: '' },
    ],
    errori: ['app corsa 9: lavori illeggibili (github_502)'],
  };
  const righe = M.righeStato({ ...STATO, corseFerme });
  const da = righe.indexOf('Corse in coda senza lavori da più di 20 minuti (2):');
  assert.ok(da > 0, righe.join('\n'));
  assert.deepEqual(righe.slice(da + 1), [
    '- server suite.yml d2e2bd600000 corsa 43097094859, in coda da 37 min, la aspetta #2258 https://github.com/x/actions/runs/43097094859',
    '- app verifica-linux.yml ffffffffffff corsa 43097090341, in coda da 41 min, nessun feedback la aspetta',
    '- non lette: app corsa 9: lavori illeggibili (github_502)',
  ]);
  assert.ok(M.righeStato({ ...STATO, corseFerme: { sogliaMin: 20, corse: [], errori: [] } }).includes('Corse in coda senza lavori da più di 20 minuti (0):'));
  assert.ok(M.righeStato(STATO).includes('Corse in coda senza lavori: il server non le elenca ancora.'), 'un server vecchio non si scambia per nessuna corsa ferma');
  // Un campo con un a capo non apre una sezione nel contesto.
  const sporco = M.righeCorseFerme({ sogliaMin: 20, corse: [{ repo: 'app\n## Spesa', workflow: 'x', sha: '', id: 1, minuti: 30, feedback: '' }], errori: [] });
  assert.ok(sporco.every((r) => !r.includes('\n')));
  // #3007: la corsa del finish sul PC non è di nessuno, e il server non la annulla.
  const delPc = M.righeCorseFerme({ sogliaMin: 20, corse: [{ repo: 'app', workflow: 'unit-fusione.yml', sha: '', id: 2, minuti: 30, feedback: '', pc: true }], errori: [] });
  assert.match(delPc[1], /la aspetta il finish sul PC dell'owner/);
  // #3023: accanto alla corsa di nessuno, dove sta il suo annullamento.
  const ORA = Date.parse('2026-12-08T13:34:09Z');
  const ferma = (annullo) => M.righeCorseFerme({ sogliaMin: 20, corse: [{ repo: 'app', workflow: 'unit-fusione.yml', sha: '101915449c16', id: 47900319795, minuti: 1233, feedback: '', annullo }], errori: [] })[1];
  assert.match(ferma({ tentativi: 3, tetto: 3, inCorso: false, riprovaMs: ORA - 10 * 60000 + 86400000, ultimo: { ms: ORA, esito: 'failure', url: 'https://github.com/x/actions/runs/48071567401' } }),
    /nessun feedback la aspetta; annullamento tentato 3 volte nelle ultime 24 ore, l'ultimo fallito il 2026-12-08 13:34 UTC https:\/\/github\.com\/x\/actions\/runs\/48071567401; al tetto di 3, si riprova dopo il 2026-12-09 13:24 UTC$/);
  assert.match(ferma({ tentativi: 1, tetto: 3, inCorso: false, ultimo: { ms: ORA, esito: 'failure', url: '' } }), /tentato 1 volta .*; il server lo chiede al prossimo giro$/);
  assert.match(ferma({ tentativi: 0, tetto: 3, inCorso: true, ultimo: null }), /annullamento non ancora tentato nelle ultime 24 ore; l'azione ci sta riprovando adesso$/);
  assert.match(ferma({ nonDaQui: 'accesa da push: l\'annullamento automatico prende solo quelle accese dal server, va annullata a mano' }), /; non si annulla da sé: accesa da push/);
  assert.match(ferma({ illeggibile: 'le corse dell\'annullamento non si leggono (github_502)' }), /; annullamento: le corse dell'annullamento non si leggono \(github_502\)$/);
  assert.ok(!ferma({ nonDaQui: 'riga\n## Spesa' }).includes('\n'));
  // #3081: il motivo dell'ultimo tentativo fallito, coi messaggi di GitHub, accanto al suo link; o perché non si è letto.
  const BLOCCATA = 'mai avviata da GitHub, che non la lascia né annullare né cancellare: la toglie solo il supporto di GitHub; '
    + 'cancel: 409 «Cannot cancel a workflow run that has not been queued yet.», delete: 403 «Could not delete the workflow run»';
  const url = 'https://github.com/x/actions/runs/48314481352';
  assert.match(ferma({ tentativi: 3, tetto: 3, inCorso: false, ultimo: { ms: ORA, esito: 'failure', url, esitoCorsa: 'bloccata', messaggio: BLOCCATA } }),
    new RegExp(`l'ultimo fallito il 2026-12-08 13:34 UTC ${url.replace(/[./]/g, '\\$&')}: «${BLOCCATA.replace(/[.()]/g, '\\$&')}»; al tetto di 3`));
  assert.match(ferma({ tentativi: 1, tetto: 3, ultimo: { ms: ORA, esito: 'failure', url, senzaMessaggio: 'registro dell\'azione illeggibile (github_410)' } }),
    /48314481352 \(motivo non letto: registro dell'azione illeggibile \(github_410\)\); il server/);
  const lunga = ferma({ tentativi: 1, tetto: 3, ultimo: { ms: ORA, esito: 'failure', url: '', messaggio: `${'x'.repeat(500)}\n## Spesa` } });
  assert.ok(!lunga.includes('\n'));
  assert.match(lunga, /: «x{400}…»; il server/, 'accorciato, e si vede');
  assert.match(M.testoPiccolo({ ruolo: RUOLO, stato: { ...STATO, corseFerme }, taccuino: { testo: '', versione: 0 }, schede: [] }).testo || '', /la aspetta #2258/);
});

test('lo stato dice quante richieste a GitHub restano al server, su quante e quando ripartono (#3536)', () => {
  const github = { restano: 1200, su: 5000, riparteAlle: '2026-12-22T16:07:31.000Z' };
  const riga = 'Richieste a GitHub del server: ne restano 1200 su 5000, il conto riparte alle 16:07 UTC.';
  assert.ok(M.righeStato({ ...STATO, github }).includes(riga));
  assert.ok(M.righeStato({ ...STATO, github: { ...github, restano: 0 } }).some((r) => /ne restano 0 su 5000/.test(r)), 'finite: è il caso che conta');
  assert.ok(M.righeStato({ ...STATO, github: { nonLette: true } }).includes('Richieste a GitHub del server: non lette.'));
  assert.ok(!M.righeStato(STATO).some((r) => /Richieste a GitHub/.test(r)), 'un server di prima non le manda');
  assert.ok((M.testoPiccolo({ ruolo: RUOLO, stato: { ...STATO, github }, taccuino: { testo: '', versione: 0 }, schede: [] }).testo || '').includes(riga));
});

test('lo stato dice quale limite di GitHub ha preso ogni identità, da quando a quando, e le chiamate vere dell\'ora (#3620)', () => {
  const github = {
    restano: 3982, su: 5000, riparteAlle: '2026-12-23T04:40:00.000Z',
    identita: [
      { chi: 'cancello', restano: 3982, su: 5000, riparteAlle: '2026-12-23T04:40:00.000Z', limiti: [
        { tipo: 'secondario', presoAlle: '2026-12-23T04:02:00.000Z', finoAlle: '2026-12-23T04:03:32.000Z' },
        { tipo: 'rimandata', presoAlle: '2026-12-23T01:45:00.000Z', finoAlle: '2026-12-23T02:35:00.000Z' }] },
      { chi: 'lavori', restano: 0, su: 5000, riparteAlle: '2026-12-23T04:50:00.000Z', limiti: [{ tipo: 'conto', presoAlle: '2026-12-23T04:01:00.000Z', finoAlle: '2026-12-23T04:50:02.000Z' }] },
    ],
    ora: { daAlle: '2026-12-23T03:10:00.000Z', chiamate: 1045, voci: Array.from({ length: 10 }, (_, i) => ({ chi: 'cancello', operazione: `op${i}`, chiamate: 109 - i, gratis: 0, ricordate: 0 })) },
  };
  const righe = (g) => M.righeStato({ ...STATO, github: g }).join('\n');
  const t = righe(github);
  assert.match(t, /«cancello»: ne restano 3982 su 5000, riparte alle 04:40; ultimi limiti: limite secondario [^;]* preso il 2026-12-23 alle 04:02, fino alle 04:03; letture rimandate da noi [^;]* alle 01:45, fino alle 02:35\./);
  assert.match(t, /«lavori»: ne restano 0 su 5000, riparte alle 04:50; ultimi limiti: conto finito preso il 2026-12-23 alle 04:01/);
  assert.match(t, /chiamate vere dalle 03:10 UTC: 1045\. Per operazione: op0 \(cancello\) 109, .*op7 \(cancello\) 102; altre 2 voci 201\./);
  assert.match(righe({ ...github, identita: [{ chi: 'lavori', restano: null, su: null, riparteAlle: null, limiti: [] }], ora: null }), /«lavori»: conto mai letto \(—\); nessun limite preso\./);
  assert.match(righe({ ...github, identita: [], ora: null, registroNonLetto: true }), /il registro del server non si legge/);
  assert.ok(M.testoPiccolo({ ruolo: RUOLO, stato: { ...STATO, github }, taccuino: { testo: '', versione: 0 }, schede: [] }).testo.includes('limite secondario'));
});

// #2340, decisione dell'owner dell'08/11: lavori server in parallelo, battito a 2 ore, contesto e taccuino a pezzi.
// Dal #3043 i file in comune li guarda il server a ogni giro della fila (SPEC-FILA § 2.5), app e server insieme.
test('i lavori server non vanno uno alla volta: chi parte lo decide la fila coi file dei lavori in corso (#2340, #3043)', () => {
  const ruolo = RUOLO.replace(/\s+/g, ' ');
  assert.doesNotMatch(ruolo, /lavori del server[^.]*alla volta/);
  assert.match(ruolo, /Chi parte lo decide il server a ogni giro, coi posti liberi sotto N e i file dei lavori in corso/);
});

test('battito a 2 ore, contesto piccolo per differenze e taccuino aggiornato a sezioni, nel ruolo e nelle spec (#2340)', () => {
  const testi = { ruolo: RUOLO, spec: readFileSync(risolvi(RADICE, 'docs/SPEC-MANUTENTORE.md'), 'utf8'),
    stati: readFileSync(risolvi(RADICE, 'FEEDBACK-STATES.md'), 'utf8'), domande: readFileSync(risolvi(RADICE, 'SPEC-DOMANDE.md'), 'utf8') };
  for (const [nome, t] of Object.entries(testi)) assert.doesNotMatch(t.replace(/\s+/g, ' '), /ogni 55 minuti/, nome);
  const ruolo = RUOLO.replace(/\s+/g, ' ');
  assert.match(ruolo, /al \*\*battito\*\*, ogni 2 ore al più/);
  assert.match(ruolo, /Il contesto piccolo porta solo quello che è cambiato dall'accensione prima/);
  assert.match(ruolo, /Porta tutto alla prima accensione del giorno e dopo un'accensione nata morta/);
  assert.match(ruolo, /`taccuino sezione <nome> - --versione <V>`/);
  assert.doesNotMatch(ruolo, /riscrivi il taccuino intero|Il taccuino riscritto, intero/);
  // L'indicazione dell'owner arriva in coda: la sezione delle indicazioni è l'ultima, o finirebbe nelle misure.
  const sezioni = [...RUOLO.matchAll(/^- `## ([a-z]+)`/gm)].map((m) => m[1]);
  assert.deepEqual(sezioni, ['stato', 'problemi', 'esperimenti', 'misure', 'indicazioni']);
  const spec = testi.spec.replace(/\s+/g, ' ');
  assert.match(spec, /L'operazione `taccuino\.sezione` \(`sezione`, `testo`, `versione`\) riscrive il corpo di una sola sezione e lascia il resto del taccuino identico byte per byte/);
  assert.match(spec, /battito\*\* ogni due ore al massimo/);
});

test('stato mostra le pause di ogni voce e il perché dell’ultimo giro, e un server vecchio non sembra «nessuna pausa» (#2488)', () => {
  const fino = Date.parse('2026-11-14T15:24:00Z');
  const pause = { serverB: { finoMs: fino, perche: 'dead_round', dettaglio: '', strikes: 1, account: 'B', oggi: 3 } };
  const voci = {
    normale: { perche: 'accounts_paused', percheMs: Date.parse('2026-11-14T14:04:00Z') },
    server: { perche: 'server_paused', percheMs: Date.parse('2026-11-14T12:35:00Z') },
    reteAperta: { perche: '', percheMs: 0 },
    riservati: { perche: 'no_riservati_work', percheMs: Date.parse('2026-11-14T10:00:00Z') },
  };
  const righe = M.righeStato({ ...STATO, pause, voci });
  const da = righe.indexOf('Pause in corso (1):');
  assert.ok(da > 0, righe.join('\n'));
  assert.equal(righe[da + 1], '- serverB fino a 2026-11-14T15:24:00.000Z, perché dead_round, fallimenti di fila 1');
  assert.equal(righe[da + 2], 'Ultimo giro per voce: normale accounts_paused dal 2026-11-14T14:04:00.000Z; '
    + 'server server_paused dal 2026-11-14T12:35:00.000Z; riservati no_riservati_work dal 2026-11-14T10:00:00.000Z.');
  assert.ok(M.righeStato({ ...STATO, pause: {}, voci: {} }).includes('Pause in corso (0):'));
  assert.ok(M.righeStato({ ...STATO, pause: null, voci: null }).includes('Pause in corso (stato del pacemaker non letto):'));
  assert.ok(M.righeStato(STATO).includes('Pause delle voci: il server non le elenca ancora.'));
  // Il messaggio di claude.ai di un rifiuto arriva in una riga sola: un a capo non apre una sezione nel contesto.
  const sporco = M.righePause({ A: { finoMs: fino, perche: 'rejected_429', dettaglio: 'limite\n## Spesa', strikes: 2 } }, {});
  assert.ok(sporco.every((r) => !r.includes('\n')));
  assert.match(sporco[1], /^- A fino a .*perché rejected_429, fallimenti di fila 2: limite ## Spesa$/);
  assert.match(M.testoPiccolo({ ruolo: RUOLO, stato: { ...STATO, pause, voci }, taccuino: { testo: '', versione: 0 }, schede: [] }).testo || '', /serverB fino a/);
  assert.match(RUOLO.replace(/\s+/g, ' '), /accensione nata morta di qualunque voce/);
});

// #2995.1: la dichiarazione di una nata morta arriva al manutentore intera, sotto la pausa e sotto il segnale.
const FIRE_2995 = Date.parse('2026-12-08T01:22:00Z');
const ERRORE_LUNGO = `http_400: ${'la routine ha rifiutato la creazione perché '.repeat(12)}FINE-ERRORE`;
const SESSIONI_2995 = [
  { voce: 'riservatiA', minuti: 20, creazione: 'id', sessione: 'session_01MORTA', stato: 'mai_arrivata' },
  { voce: 'riservatiB', minuti: 20, creazione: 'id', sessione: 'session_01LENTA', stato: 'biglietto_preso', richiestaDopoMin: 22, risposta: 'biglietto', allaDichiarazione: 'mai_arrivata' },
  { voce: 'A', minuti: 20, creazione: 'id', sessione: 'session_01BREVE', stato: 'biglietto_preso', richiestaDopoMin: 3, risposta: 'niente:sessione_finita', bigliettoDopoMin: 3 },
  { voce: 'B', minuti: 20, creazione: 'errore', errore: ERRORE_LUNGO, stato: 'mai_creata' },
  { voce: 'serverA', minuti: 20, creazione: 'senza_id', stato: 'non_rintracciabile' },
];

test('stato mostra sotto la pausa per nata morta ogni sessione del giro, una per riga, con avvio lento e biglietto preso (#2995.1)', () => {
  const fino = Date.parse('2026-12-08T02:22:00Z');
  const pause = { riservatiA: { finoMs: fino, perche: 'dead_round', dettaglio: '', strikes: 1, nataMorta: { fireMs: FIRE_2995, minuti: 20, sessioni: SESSIONI_2995 } } };
  const righe = M.righeStato({ ...STATO, pause, voci: {} });
  const da = righe.indexOf('- riservatiA fino a 2026-12-08T02:22:00.000Z, perché dead_round, fallimenti di fila 1');
  assert.ok(da > 0, righe.join('\n'));
  assert.deepEqual(righe.slice(da + 1, da + 7), [
    '  sessioni del giro (accese 2026-12-08T01:22:00.000Z, lette 20 min dopo): 5',
    '  - riservatiA, sessione session_01MORTA: mai_arrivata',
    '  - riservatiB, sessione session_01LENTA: biglietto_preso, prima richiesta 22 min dopo l\'accensione, ultima risposta biglietto, '
      + 'alla dichiarazione era mai_arrivata: avvio lento, non una morta',
    '  - A, sessione session_01BREVE: biglietto_preso, prima richiesta 3 min dopo l\'accensione, biglietto 3 min dopo, ultima risposta niente:sessione_finita',
    `  - B, creazione respinta «${ERRORE_LUNGO}»: mai_creata`,
    '  - serverA, creazione senza id della sessione: non_rintracciabile',
  ]);
  // Nel contesto piccolo del manutentore ci sono anche loro.
  assert.match(M.testoPiccolo({ ruolo: RUOLO, stato: { ...STATO, pause, voci: {} }, taccuino: { testo: '', versione: 0 }, schede: [] }).testo || '', /session_01LENTA: biglietto_preso/);
  // Chi legge fuori dai riservati non ha il testo del rifiuto: la riga resta, senza testo.
  const senzaTesto = M.righeSessioniDelGiro([{ voce: 'B', creazione: 'errore', stato: 'mai_creata' }]);
  assert.equal(senzaTesto[1], '  - B, creazione respinta: mai_creata');
});

test('il segnale di nata morta non perde sessioni né errori a 400 caratteri: una riga per sessione (#2995.1)', () => {
  const segnale = { id: 'sg1', tipo: 'nata_morta', atMs: FIRE_2995 + 20 * 60 * 1000,
    dettaglio: { voce: 'riservatiA', account: 'A', strikes: 1, finoMs: 0, causa: 'non_quota', pct: 40, minuti: 20, sessioni: SESSIONI_2995 } };
  const righe = M.righeStato({ ...STATO, segnali: [segnale] });
  const da = righe.indexOf('Segnali non letti (1):');
  assert.match(righe[da + 1], /^- sg1 nata_morta 2026-12-08T01:42:00.000Z \{"voce":"riservatiA".*"minuti":20\}$/);
  assert.ok(!righe[da + 1].includes('session_01'), 'le sessioni non stanno nella riga del dettaglio');
  assert.equal(righe[da + 2], '  sessioni del giro (lette 20 min dopo): 5');
  for (const id of ['session_01MORTA', 'session_01LENTA', 'session_01BREVE']) assert.ok(righe.some((r) => r.includes(id)), id);
  assert.ok(righe.some((r) => r.includes('FINE-ERRORE')), 'l\'errore della creazione respinta arriva intero');
  // Un dettaglio oltre il tetto dice quanto resta fuori, invece di sparire.
  const grosso = M.righeSegnale({ id: 'sg2', tipo: 'guasto', atMs: 0, dettaglio: { testo: 'x'.repeat(2000) } });
  assert.equal(grosso.length, 1);
  assert.match(grosso[0], /… \(altri \d+ caratteri non mostrati\)$/);
  // Un segnale senza dettaglio resta una riga come prima.
  assert.deepEqual(M.righeSegnale({ id: 'sg3', tipo: 'battito', atMs: 0 }), ['- sg3 battito ']);
});

test('una taratura scesa di oltre la metà in una volta si nota fra i segnali, una discesa normale no (#3388)', () => {
  const segnale = (id, extra) => ({ id, tipo: 'taratura', atMs: FIRE_2995, dettaglio: { account: 'A', verso: 'giu', usd: 760.06, prima: 2600, variazionePct: -70.8, ...extra } });
  const righe = M.righeStato({ ...STATO, segnali: [segnale('sg1', { crollo: true }), segnale('sg2')] });
  const da = righe.indexOf('Segnali non letti (2):');
  assert.match(righe[da + 1], /^- sg1 taratura .*"usd":760\.06/);
  assert.match(righe[da + 2], /^ {2}ATTENZIONE: la taratura è scesa di oltre la metà/);
  assert.match(righe[da + 3], /^- sg2 taratura /);
  assert.ok(!righe.slice(da + 3).some((r) => r.includes('ATTENZIONE')));
});

test('una sessione mai arrivata resta non letta: il ruolo non apre al manutentore le letture delle sessioni remote (#2995.1)', () => {
  const ruolo = RUOLO.replace(/\s+/g, ' ');
  const i = ruolo.indexOf('Una `mai_arrivata` che resta tale');
  assert.ok(i > 0 && ruolo.indexOf('mai_arrivata') < i, 'la regola sta accanto agli stati della dichiarazione');
  assert.match(ruolo.slice(i, i + 400), /da qui non si legge/);
  // Titoli e riassunti di una sessione nascono dal testo dei feedback: il manutentore è fidato perché non li riceve.
  assert.doesNotMatch(RUOLO, /get_session|list_sessions|list_events|Claude_Code_Remote/);
  assert.match(ruolo, /`preso` vale anche quando l'ultima richiesta ha avuto «niente» dopo il biglietto/);
});

test('#2770: accanto al perché di una voce lo stato dice i numeri che lo decidono, e chi tiene i posti', () => {
  const ms = (hhmm) => Date.parse(`2026-11-28T${hhmm}:00Z`);
  const conto = {
    alLavoro: 1, traBiglietti: 1, inViaggio: 1, rilascioMs: ms('13:24'), n: 2, postiN: 0, urgenti: 0, urgentiVive: 0, tetto: 9,
    chi: [{ risorsa: '', numero: '#2769', ruolo: 'new-work', battitoMs: ms('13:15') }],
    attese: [{ account: 'server', numero: '2769', ms: ms('12:50') }], oltre: 0,
  };
  const voci = {
    normale: { perche: 'parallelismo_pieno', percheMs: ms('11:13'), conto, contoMs: ms('13:24') },
    server: { perche: 'normal_work_first', percheMs: ms('13:03') },
  };
  const righe = M.righeStato({ ...STATO, pause: {}, voci });
  const da = righe.findIndex((r) => r.startsWith('Ultimo giro per voce:'));
  assert.equal(righe[da], 'Ultimo giro per voce: normale parallelismo_pieno dal 2026-11-28T11:13:00.000Z; server normal_work_first dal 2026-11-28T13:03:00.000Z.');
  assert.equal(righe[da + 1], '- normale, i numeri del perché dal 2026-11-28T13:24:00.000Z: '
    + 'al lavoro 1 (#2769 new-work, battito 2026-11-28T13:15:00.000Z); fra due biglietti 1 (rilascio 2026-11-28T13:24:00.000Z); '
    + 'in viaggio 1 (server #2769 accesa 2026-11-28T12:50:00.000Z); N 2, posti di N 0 (priorità 3 pronte 0, passano N al lavoro o in viaggio 0); tetto 9.');
  assert.ok(!righe.some((r) => r.startsWith('- server, i numeri')), 'una voce senza numeri non ne inventa');
  // Senza N i posti di N non si sanno: trattino, non zero. Un testo del server con un a capo resta su una riga.
  const senzaN = M.rigaPostiDellaVoce('server', { alLavoro: 0, traBiglietti: 0, inViaggio: 0, n: null, postiN: null, tetto: 9, chi: [{ risorsa: 'probe:ab\n## x', ruolo: '' }], attese: [], oltre: 3 }, ms('13:00'));
  assert.match(senzaN, /N -, posti di N - .*; altre 3 non elencate\.$/);
  assert.ok(!senzaN.includes('\n'));
});

test('#2774: lo stato dice i conti di ogni tratto da quando vale il perché, non solo dell’ultimo giro', () => {
  const ms = (hhmm) => Date.parse(`2026-11-29T${hhmm}:00Z`);
  const riga = (alLavoro, attese) => ({ alLavoro, traBiglietti: 0, inViaggio: attese.length, n: 2, postiN: 0, urgenti: 0, urgentiVive: 0, tetto: 9, chi: ['#2555 fixer'], attese, oltre: 0 });
  const voci = {
    normale: {
      perche: 'parallelismo_pieno', percheMs: ms('02:15'),
      storia: [
        { ms: ms('02:15'), finoMs: ms('02:15'), conto: riga(1, [{ account: 'riservati', numero: '', ms: ms('02:15') }]) },
        { ms: ms('02:25'), finoMs: ms('03:35'), conto: riga(1, [{ account: 'riservati', numero: '', ms: ms('02:25') }]) },
      ],
      storiaTolte: 4,
    },
    server: { perche: 'normal_work_first', percheMs: ms('00:25'), conto: Object.assign(riga(1, []), { postiN: 1, postiNormali: 1 }), contoMs: ms('03:43') },
  };
  const righe = M.righeStato({ ...STATO, pause: {}, voci });
  const da = righe.indexOf('- normale, i conti dei giri da quando vale il perché:');
  assert.ok(da > 0, righe.join('\n'));
  assert.equal(righe[da + 1], '  (4 tratti più vecchi non tenuti dal server)');
  assert.equal(righe[da + 3], '  - 2026-11-29T02:25:00.000Z → 2026-11-29T03:35:00.000Z: al lavoro 1 (#2555 fixer); fra due biglietti 0; '
    + 'in viaggio 1 (riservati accesa 2026-11-29T02:25:00.000Z); N 2, posti di N 0 (priorità 3 pronte 0, passano N al lavoro o in viaggio 0); tetto 9');
  assert.ok(righe.some((r) => r.startsWith('- server, i numeri del perché') && r.includes('posti di N 1 (priorità 3 pronte 0, passano N al lavoro o in viaggio 0), la normale ne prende 1; tetto 9.')), righe.join('\n'));
  assert.deepEqual(M.righeStoriaDellaVoce('server', undefined), [], 'un server che non la manda non ne inventa');
});

test('#2768: ordine e stato dicono perché ogni voce dell’ordine non parte, come lo scrive il pacemaker', () => {
  const atMs = Date.parse('2026-11-28T11:36:00Z');
  const attese = { atMs, oltre: 0, generale: '', voci: [
    { numero: '2555', motivo: 'è pronto, ma il parallelismo del manutentore è pieno' },
    { numero: '2756', motivo: 'è pronto, ma il pacemaker lascia i posti liberi a 1 lavoro normale che viene prima nella sequenza dell’ordine (#2555)' },
  ] };
  assert.deepEqual(M.righeAttese(attese), [
    'Perché non partono (dal giro delle 2026-11-28T11:36:00.000Z):',
    '- #2555 è pronto, ma il parallelismo del manutentore è pieno',
    '- #2756 è pronto, ma il pacemaker lascia i posti liberi a 1 lavoro normale che viene prima nella sequenza dell’ordine (#2555)',
  ]);
  assert.match(M.righeAttese(Object.assign({}, attese, { oltre: 4 })).at(-1), /^- e altre 4 voci, oltre le prime 2$/);
  assert.deepEqual(M.righeAttese({ atMs, voci: [], oltre: 0, generale: 'nessuna voce ha letto la coda in questo giro: la normale perché le sessioni sono al tetto dell’owner' }),
    ['Perché non partono (dal giro delle 2026-11-28T11:36:00.000Z): nessuna voce ha letto la coda in questo giro: la normale perché le sessioni sono al tetto dell’owner.']);
  assert.match(M.righeAttese({ atMs, voci: [], oltre: 0, generale: '' })[0], /niente, ogni voce aperta dell'ordine è al lavoro o accesa/);
  assert.match(M.righeAttese(null)[0], /il pacemaker non l'ha ancora scritto/);
  assert.match(M.righeAttese(undefined)[0], /il server non lo dice ancora/, 'un server vecchio non si scambia per nessun fermo');
  // Un motivo su più righe resta una riga: un a capo non apre una sezione nel contesto.
  assert.equal(M.righeAttese({ atMs, voci: [{ numero: '1', motivo: 'a\n## b' }] })[1], '- #1 a ## b');
  const righe = M.righeStato({ ...STATO, attese });
  assert.ok(righe.includes('- #2555 è pronto, ma il parallelismo del manutentore è pieno'), righe.join('\n'));
  assert.ok(!M.righeStato({ ...STATO, ordine: [], attese }).some((r) => r.startsWith('Perché non partono')), 'senza ordine non c’è niente da dire');
});

test('un ordine con chi aspetta un feedback aperto fuori dall\'ordine si rifiuta prima di scrivere, col rimedio', async (t) => {
  const indice = [
    { id: 'a', num: '812', stato: 'todo', attese: [] }, { id: 'b', num: '815', stato: 'todo', attese: ['700'] },
    { id: 'c', num: '700', stato: 'todo', attese: [] }, { id: 'd', num: '920', stato: 'todo', attese: ['950'] },
    { id: 'e', num: '950', stato: 'todo', attese: [], unisce: ['920', '921'] }, { id: 'f', num: '930', stato: 'todo', attese: ['600'] },
  ];
  assert.deepEqual(M.bloccatiNellOrdine(['812', '815', '920', '930'], indice), [
    { num: '815', attesi: ['700'], chiusi: [], pacchetto: '' },
    { num: '920', attesi: ['950'], chiusi: [], pacchetto: '950' },
    { num: '930', attesi: [], chiusi: ['600'], pacchetto: '' },
  ], '#930 aspetta #600, fuori dall\'indice: l\'indice tiene solo le attese che fermano, quindi è chiuso senza fusione');
  assert.deepEqual(M.bloccatiNellOrdine(['700', '815'], indice), [], 'con l\'aspettato nell\'ordine il primo si sblocca da sé');
  assert.match(M.rigaBloccato({ num: '815', attesi: ['700'], pacchetto: '' }), /#815 aspetta #700, ancora aperto e fuori dall'ordine: metti anche lui, o togli #815/);
  assert.match(M.rigaBloccato({ num: '920', attesi: ['950'], pacchetto: '950' }), /#920 è unita nel pacchetto #950, che non è nell'ordine: al suo posto metti #950/);
  assert.match(M.rigaOrdine(['815', '700'], indice), /#815 \(todo\), #700 \(todo\)/);
  const r = M.rigaOrdine(['815'], indice);
  assert.match(r, /#815 \(todo, non parte: aspetta #700\)/);
  assert.match(r, /Non possono partire 1: #815 aspetta #700/);
  // Senza credenziale lo strumento rifiuta col solo indice: niente scritto.
  const dir = cartellaTemporanea('manutentore-ordine');
  const err = [];
  const e = console.error;
  console.error = (...a) => err.push(a.join(' '));
  t.after(() => { console.error = e; togliCartella(dir); });
  writeFileSync(join(dir, 'indice.json'), JSON.stringify(indice));
  assert.equal(await M.main(['accendi', '812,815,920', '--cartella', dir], { root: dir, env: {} }), 1);
  assert.match(err.join('\n'), /RIFIUTATO: nell'ordine ci sono feedback che non possono partire/);
  assert.match(err.join('\n'), /- #815 aspetta #700/);
  assert.match(err.join('\n'), /- #920 è unita nel pacchetto #950/);
  assert.match(err.join('\n'), /Non ho scritto niente/);
});

// #1680.10: chi si muove lo dice il server; l'indice locale dava per fermo un numero in mano a una sessione che aspetta
// un feedback fuori dall'ordine, e il rifiuto divergeva dalla regola che il server usa per dire se l'ordine vale.
test('il rifiuto di «accendi» chiede al server chi si muove: un numero che lui muove non si rifiuta, uno fermo sì', async (t) => {
  const indice = [{ id: 'a', num: '812', stato: 'todo', attese: [] }, { id: 'b', num: '815', stato: 'todo', attese: ['700'] },
    { id: 'c', num: '700', stato: 'todo', attese: [] }];
  assert.deepEqual(M.rifiutatiNellOrdine([{ num: '815' }], ['#815']), []);
  assert.deepEqual(M.rifiutatiNellOrdine([{ num: '815' }], []), [{ num: '815' }]);
  assert.deepEqual(M.rifiutatiNellOrdine([{ num: '815' }], null), [{ num: '815' }], 'senza risposta vale l\'indice');
  const dir = cartellaTemporanea('manutentore-ordine-server');
  t.after(() => togliCartella(dir));
  writeFileSync(join(dir, 'indice.json'), JSON.stringify(indice));
  let muove = ['812', '815'];
  const s = serverFinto(t, {
    stato: (b) => [200, { ok: true, viviDellaProva: b.dati.provaOrdine.filter((n) => muove.includes(n)) }],
    ordine: (b) => [200, { ok: true, ordine: b.dati.ordine, ordineVivi: b.dati.ordine, parallelismoEffettivo: 2 }],
  });
  assert.equal(await M.main(['accendi', '812,815', '--cartella', dir], CHIAVE), 0, s.err.join('\n'));
  assert.deepEqual(s.corpi.map((c) => c.op), ['stato', 'ordine'], 'prima la prova, poi la scrittura');
  assert.deepEqual(s.corpi[0].dati, { provaOrdine: ['812', '815'] });
  muove = ['812'];
  assert.equal(await M.main(['accendi', '812,815', '--cartella', dir], CHIAVE), 1);
  assert.match(s.err.join('\n'), /- #815 aspetta #700/);
  assert.deepEqual(s.corpi.map((c) => c.op), ['stato', 'ordine', 'stato'], 'rifiutato: niente scritto');
});

test('incroci dice «non so» quando non lo può sapere: senza file, con percorsi fuori dal repo, o coi rami del server non visti', () => {
  const rami = [
    { ramo: 'claude/menu', feedback: ['44', '45'], file: ['src/content/menu.js', 'src/pages/manage/a.js'] },
    { ramo: 'worker/Abc-20261101T000000Z', repo: 'server', feedback: ['1512'], file: ['functions/src/routine/accensioni.js'] },
  ];
  const radice = '/casa/Filo';
  assert.equal(M.testoIncroci(scheda(12, { file_probabili: ['src/pages/manage'] }), rami, { radice }),
    'claude/menu (#44, #45): src/pages/manage/a.js', 'una cartella senza la barra in fondo vale come cartella, e il ramo dice tutti i suoi feedback');
  assert.equal(M.testoIncroci(scheda(12, { file_probabili: ['/casa/Filo/src/content/menu.js'] }), rami, { radice }), 'claude/menu (#44, #45): src/content/menu.js');
  assert.equal(M.testoIncroci(scheda(12, { file_probabili: ['C:\\Users\\agenti AI\\Filo\\src\\content\\menu.js'] }), rami, { radice: 'C:\\Users\\agenti AI\\Filo' }),
    'claude/menu (#44, #45): src/content/menu.js', 'un percorso di Windows dentro la radice si riconosce');
  assert.match(M.testoIncroci(scheda(12, { file_probabili: [] }), rami, { radice }), /^Non so se un ramo in corso tocca #12: la scheda non ha file probabili\./);
  assert.match(M.testoIncroci(scheda(12, { file_probabili: ['/altrove/x.js'] }), rami, { radice }), /^Non so se un ramo in corso tocca #12: \/altrove\/x\.js non è un percorso del repo/);
  assert.match(M.testoIncroci(scheda(12, { file_probabili: ['src/x.js'] }), rami, { radice }), /^Nessun ramo in corso dell'app né del server tocca/);
  assert.equal(M.testoIncroci(scheda(12, { area: 'server-filo-security', file_probabili: ['filo-security/functions/src/routine/'] }), rami, { radice }),
    'worker/Abc-20261101T000000Z sul server (#1512): filo-security:functions/src/routine/accensioni.js');
  assert.match(M.testoIncroci(scheda(12, { area: 'server-filo-security', file_probabili: ['filo-security/functions/src/x.js'] }), [], { radice, motivoServer: 'manca il checkout' }),
    /^Nessun ramo in corso dell'app tocca .*; ma i rami del server non li vedo \(manca il checkout\)\.$/);
});

test('il titolo dei rami dice quanti sono del server, o che quelli del server mancano e perché', () => {
  const rami = [{ ramo: 'worker/Abc123-20261101T000000Z', repo: 'server', feedback: ['1512'], file: ['functions/src/a.js'] }];
  assert.deepEqual(M.titoloRami(rami, ''), ['## Rami in corso (1: 0 dell\'app, 1 del server)']);
  assert.deepEqual(M.titoloRami([], 'nessun clone di filo-security in /x'),
    ['## Rami in corso dell\'app (0)', '', 'I rami del server non li vedo: nessun clone di filo-security in /x.']);
});

test('il contesto vero dice quanto è grosso, e si divide per priorità e a turni', () => {
  const schede = Array.from({ length: 9 }, (_, i) => scheda(i + 1, i === 8 ? { urgente: true } : {}));
  const indice = schede.map((s, i) => ({ num: s.numero, stato: 'todo', priorita: i < 2 ? 2 : 0 }));
  const delServer = indice.map((f) => ({ num: f.num, stato: f.stato, priorita: f.priorita }));
  const intero = (extra) => M.testoIntero({ ruolo: '# R', stato: {}, taccuino: { testo: '', versione: 1 }, schede: delServer, locali: schede, ...extra });
  const piccolo = intero({});
  assert.match(piccolo, /Misura del contesto: [\d.,\s]+ caratteri, circa [\d.,\s]+ token\./);
  assert.doesNotMatch(piccolo, /conviene dividerlo/, 'piccolo: niente consiglio');
  const grosso = intero({ ruolo: `# R\n${'x'.repeat(M.TOKEN_DA_DIVIDERE * 4)}` });
  assert.match(grosso, /conviene dividerlo: --priorita 2 .* e --turno 1\/3/);
  const alte = intero({ filtro: { priorita: 2 } });
  assert.match(alte, /## Schede \(3 su 9:/);
  assert.match(alte, /Giro ridotto: 3 schede su 9 \(3 da priorità 2 in su o urgenti\); fuori da questo giro 6\./);
  assert.ok(alte.includes('#1 ·') && alte.includes('#2 ·') && alte.includes('#9 ·') && !alte.includes('#3 ·'), 'l\'urgente della scheda locale entra');
  const turno = M.schedeDelGiro(schede, new Map(indice.map((f) => [f.num, f])), { priorita: 2, turno: { i: 2, n: 3 } });
  assert.deepEqual(turno.scelte.map((s) => s.numero), ['1', '2', '5', '6', '9'], 'le alte sempre, e il secondo terzo delle altre');
  assert.match(turno.nota, /2 delle altre, turno 2 di 3 \(da #5 a #6\).*Gli altri turni: --turno 1\/3, 3\/3\./);
  const tutti = [1, 2, 3].flatMap((i) => M.schedeDelGiro(schede, new Map(), { turno: { i, n: 3 } }).scelte.map((s) => s.numero));
  assert.deepEqual([...new Set(tutti)].sort((a, b) => a - b), schede.map((s) => s.numero), 'i turni insieme le danno tutte');
  assert.deepEqual(M.filtroDaArgomenti(['contesto', '--priorita', '2', '--turno', '1/3']), { ok: true, filtro: { priorita: 2, turno: { i: 1, n: 3 } } });
  assert.equal(M.filtroDaArgomenti(['contesto', '--turno', '4/3']).ok, false);
  assert.equal(M.filtroDaArgomenti(['contesto', '--priorita', 'alta']).ok, false);
  assert.equal('testoContesto' in M, false, 'una versione sola del contesto, quella che i comandi usano');
});

test('incroci e scheda usano la stessa regola: un file probabile che non si confronta con git non dà mai «nessun ramo»', async () => {
  const S = await import('../../scripts/schede.mjs');
  const { trovaInGit } = await import('../../scripts/lib/su-main.mjs');
  const rami = [
    { ramo: 'claude/lavoro', feedback: ['44'], file: ['src/pages/manage/a.js'] },
    { ramo: 'claude/srv', repo: 'server', feedback: ['46'], file: ['functions/src/routine/acc.js'] },
  ];
  const opz = { radice: '/radice/Filo', motivoServer: '' };
  for (const f of ['src/**/*.js', 'src/pages/*', 'src/pages/manage/{a,b}.js', 'src/pages/manage/a.js:12']) {
    assert.ok(S.validaScheda(scheda(9, { file_probabili: [f] }), '9').length > 0, `la scheda si rifiuta: ${f}`);
    assert.match(M.testoIncroci(scheda(9, { file_probabili: [f] }), rami, opz), /^Non so se un ramo in corso tocca #9: .* non è un percorso del repo/, f);
  }
  // Senza git da interrogare: le maiuscole non contano, e un file del server senza prefisso vale per i rami del server.
  assert.equal(M.testoIncroci(scheda(9, { file_probabili: ['SRC/Pages/manage/a.js'] }), rami, opz), 'claude/lavoro (#44): src/pages/manage/a.js');
  assert.equal(M.testoIncroci(scheda(9, { area: 'server-filo-security', file_probabili: ['functions/src/routine/acc.js'] }), rami, opz),
    'claude/srv sul server (#46): filo-security:functions/src/routine/acc.js');
  // Con git: le maiuscole si correggono, il file del server prende il prefisso, quello che non c'è è «non so».
  const trova = trovaInGit(['src/pages/manage/a.js', 'functions/x.js'], ['functions/src/routine/acc.js', 'package.json']);
  assert.equal(trova('SRC/Pages/manage/a.js'), 'src/pages/manage/a.js');
  assert.equal(trova('src/pages/manage'), 'src/pages/manage');
  assert.equal(trova('functions/src/routine/acc.js'), 'filo-security/functions/src/routine/acc.js');
  assert.equal(trova('filo-security/package.json'), 'filo-security/package.json');
  assert.equal(trova('src/nuovo.js'), '');
  assert.equal(M.testoIncroci(scheda(9, { file_probabili: ['functions/src/routine/acc.js'] }), rami, { ...opz, trova }),
    'claude/srv sul server (#46): filo-security:functions/src/routine/acc.js');
  assert.match(M.testoIncroci(scheda(9, { file_probabili: ['src/nuovo.js', 'src/pages/manage/b.js'] }), [], { ...opz, trova: trovaInGit(['src/pages/manage/b.js'], []) }),
    /^Non so se un ramo in corso tocca #9: src\/nuovo\.js non c'è fra i file di git dell'app né del server\. Di src\/pages\/manage\/b\.js nessun ramo in corso\./);
  const senzaServer = trovaInGit(['src/a.js'], null);
  assert.equal(senzaServer('functions/src/routine/acc.js'), '', 'senza il checkout del server un file che l\'app non ha è «non so»');
  assert.equal(senzaServer('filo-security/functions/x.js'), 'filo-security/functions/x.js', 'col prefisso resta: lo dice il motivo del server');
});
