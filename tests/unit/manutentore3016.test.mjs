// #3016: il criterio dell'ordine nel ruolo, l'indicazione che parte dal canale dell'owner, il taccuino messo da parte
// e la priorità letta dal feedback quando manca la scheda. Niente modello; la rete è finta (fetch sostituito).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const M = await import('../../scripts/manutentore.mjs');
const leggiDoc = (nome) => readFileSync(fileURLToPath(new URL(`../../${nome}`, import.meta.url)), 'utf8');
const RUOLO = leggiDoc('routines/roles/manutentore.md');
const SPEC = leggiDoc('docs/SPEC-MANUTENTORE.md');
const piatto = (t) => t.replace(/\s+/g, ' ');

function serverFinto(t, risposte) {
  const corpi = [];
  const prima = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    corpi.push({ url: String(url), ...b });
    const r = typeof risposte[b.op] === 'function' ? risposte[b.op](b) : risposte[b.op];
    const [status, body] = r || [400, { ok: false, reason: 'malformed', detail: `op ${b.op}` }];
    return { status, ok: status < 300, text: async () => JSON.stringify(body) };
  };
  const out = []; const err = [];
  const [l, e] = [console.log, console.error];
  console.log = (...a) => out.push(a.join(' ')); console.error = (...a) => err.push(a.join(' '));
  t.after(() => { globalThis.fetch = prima; console.log = l; console.error = e; });
  return { corpi, out, err };
}

const root = cartellaTemporanea('manutentore-3016');
const CHIAVE = { FILO_MANUTENTORE_KEY: 'chiave-di-prova' };
const TOKEN = { FILO_ADMIN_REFRESH_TOKEN: 'token-di-prova' };
function ownerFinto(risposte) {
  const chiamate = [];
  const fn = async (data, opts) => {
    chiamate.push({ data, funzione: opts && opts.funzione });
    const r = risposte[data.op];
    if (r instanceof Error) throw r;
    return typeof r === 'function' ? r(data) : r;
  };
  return { fn, chiamate };
}

test('il ruolo non ha più la classe come criterio, e l\'obiettivo del mese sta in una riga sola (#3016)', () => {
  assert.doesNotMatch(RUOLO, /La classe è il primo criterio/);
  assert.doesNotMatch(RUOLO, /scala delle classi|classe ereditata|allunghi l'ordine/);
  const obiettivo = RUOLO.split('\n').filter((r) => /tester che usano Filo/.test(r));
  assert.equal(obiettivo.length, 1, 'l\'obiettivo si cambia in un posto solo');
  assert.match(obiettivo[0], /^\*\*Obiettivo di dicembre: tester che usano Filo\. Oggi manca un motivo per usare Filo al posto di Chrome\. Servono funzioni che impressionano e che si raccontano in una frase\.\*\*$/);
  assert.doesNotMatch(SPEC, /tester che usano Filo/, 'la spec rimanda alla riga del ruolo, non la copia');
  const ordine = piatto(RUOLO.slice(RUOLO.indexOf('## Le regole dell\'ordine'), RUOLO.indexOf('1. **Le priorità 3 partono da sole.**')));
  assert.match(ordine, /L'ordine si sceglie guardando tutti gli aperti, non allungando quello di ieri\./);
  assert.match(ordine, /a\) Prima ciò che blocca altri lavori e gli efficientamenti che si ripagano presto o tolgono lavoro all'owner\./);
  assert.match(ordine, /b\) Poi le funzioni che danno un motivo per usare Filo e per parlarne\. Lo sforzo serve solo a scegliere fra due lavori di effetto simile: un lavoro grosso che un tester racconta viene prima di dieci piccoli che nessuno nota\./);
  assert.match(ordine, /c\) Una cosa chiesta dall'owner di persona è un indizio forte\./);
  assert.match(ordine, /d\) Il resto dopo, uno ogni tanto: irrobustimenti, casi rari, residui dei lavori fusi, sicurezza senza danno possibile oggi\./);
  assert.match(ordine, /Un lavoro che prima del codice ha bisogno di decisioni dell'owner non è pronto: apri la domanda, e resta fuori dall'ordine/);
  const spec = piatto(SPEC);
  assert.match(spec, /a\) Prima ciò che blocca altri lavori.*b\) Poi le funzioni che danno un motivo per usare Filo.*c\) Una cosa chiesta dall'owner di persona.*d\) Il resto dopo, uno ogni tanto/);
});

test('il recap ha in testa il taccuino arrivato vuoto e la funzione ferma, poi «In programma» coi lavori scartati (#3016)', () => {
  const recap = piatto(RUOLO.slice(RUOLO.indexOf('## Il recap del mattino'), RUOLO.indexOf('## La chat con l\'owner')));
  assert.match(recap, /\*\*In testa\*\*, in quest'ordine: se il taccuino ti è arrivato vuoto perché non fidato, una riga che lo dice; poi una funzione del tipo b\) ferma su una decisione o un'approvazione/);
  assert.match(recap, /\*\*In programma\*\*: i prossimi lavori nell'ordine in cui partono, una riga ciascuno con cosa cambia per chi usa Filo e perché sta lì; per ognuno dei primi dieci, quale lavoro rimasto fuori hai scartato per lui\. Sotto, cosa è fermo e perché\./);
  assert.match(recap, /Prima di scrivere che un lavoro aspetta l'owner lo controlli sullo strumento in quel momento/);
  const taccuino = piatto(RUOLO.slice(RUOLO.indexOf('## Il taccuino'), RUOLO.indexOf('## Dati ed esperimenti')));
  assert.match(taccuino, /quando ne arriva una che supera una vecchia, togli la vecchia subito/);
  assert.match(taccuino, /`indicazione togli <id>`/);
});

test('l\'indicazione parte con la chiave; dal canale dell\'owner solo se lui lo chiede (#3016)', () => {
  const cred = M.credenziale({ env: CHIAVE });
  assert.ok(cred && cred.passphrase, 'la chiave c\'è');
  assert.equal(M.canaleIndicazione({ cred }), 'manutentore');
  assert.equal(M.canaleIndicazione({ owner: true, cred }), 'owner');
  assert.equal(M.canaleIndicazione({ cred: null }), '');
  assert.deepEqual(M.richiestaIndicazione(['togli', 'i-3']), { togli: 'I-3' });
  assert.deepEqual(M.richiestaIndicazione(['togli', 'le', 'grafiche']), { testo: 'togli le grafiche' }, 'un testo che comincia con «togli» resta un testo');
});

// Il token dell'owner «sul disco»: findAdminRefreshToken lo prende dall'ambiente del processo prima che dal file dei test.
function tokenSulDisco(t) {
  const prima = process.env.FILO_ADMIN_REFRESH_TOKEN;
  process.env.FILO_ADMIN_REFRESH_TOKEN = 'token-sul-disco';
  t.after(() => { if (prima === undefined) delete process.env.FILO_ADMIN_REFRESH_TOKEN; else process.env.FILO_ADMIN_REFRESH_TOKEN = prima; });
}

test('chiave e token dell\'owner sul disco insieme: l\'indicazione esce col segno del manutentore (#3016)', async (t) => {
  tokenSulDisco(t);
  const s = serverFinto(t, {
    'taccuino.indicazione': [200, { ok: true, id: 'I-7', canale: 'chiave', fiducia: 'non_fidato', taccuinoFidato: true }],
    'taccuino.indicazione.togli': [200, { ok: true, id: 'I-7' }],
  });
  const o = ownerFinto({ indicazione: new Error('il canale dell\'owner non va toccato') });
  const ambiente = { ...process.env, ...CHIAVE };
  assert.equal(await M.main(['indicazione', 'priorità', 'a', '#1817'], { root, env: ambiente, chiamaOwner: o.fn }), 0);
  assert.equal(await M.main(['indicazione', 'togli', 'I-7'], { root, env: ambiente, chiamaOwner: o.fn }), 0);
  assert.equal(o.chiamate.length, 0, 'il canale dell\'owner non parte');
  assert.deepEqual(s.corpi.map((c) => [c.op, c.dati, c.passphrase]), [
    ['taccuino.indicazione', { testo: 'priorità a #1817' }, 'chiave-di-prova'],
    ['taccuino.indicazione.togli', { id: 'I-7' }, 'chiave-di-prova'],
  ]);
  assert.ok(s.corpi.every((c) => !/securetoken/.test(c.url)), 'nessun token dell\'owner coniato');
  assert.match(s.out.join('\n'), /Indicazione I-7 nell'elenco, con una chiave, NON fidata/);
});

test('senza chiave il token sul disco non basta: nessun ripiego sul canale dell\'owner (#3016)', async (t) => {
  tokenSulDisco(t);
  const s = serverFinto(t, {});
  const o = ownerFinto({ indicazione: { ok: true, id: 'I-8', canale: 'owner', fiducia: 'fidato' } });
  const senzaChiave = { ...process.env };
  delete senzaChiave.FILO_MANUTENTORE_KEY; delete senzaChiave.FILO_OWNER_NON_FIDATO_KEY;
  assert.equal(await M.main(['indicazione', 'priorità', 'a', '#1817'], { root, env: senzaChiave, chiamaOwner: o.fn, stdin: async () => 'non letto' }), 1);
  assert.equal(o.chiamate.length + s.corpi.length, 0);
  assert.match(s.err.join('\n'), /Dal canale dell'owner solo con --owner e il suo token sullo standard input/);
});

test('con --owner il token passa a mano sullo standard input, e senza non parte niente (#3016)', async (t) => {
  tokenSulDisco(t);
  const s = serverFinto(t, {});
  const chiamate = [];
  const fn = async (data, opts) => { chiamate.push({ data, opts }); return { ok: true, id: 'I-9', canale: 'owner', fiducia: 'fidato', taccuinoFidato: true }; };
  assert.equal(await M.main(['indicazione', '--owner', 'agire', 'nelle', 'pagine'], { root, env: CHIAVE, chiamaOwner: fn, stdin: async () => '  \n' }), 1);
  assert.match(s.err.join('\n'), /con --owner il token dell'owner arriva a mano sullo standard input, e non c'è/);
  assert.equal(chiamate.length + s.corpi.length, 0, 'il token sul disco non lo sostituisce');
  assert.equal(await M.main(['indicazione', '--owner', 'agire', 'nelle', 'pagine'], { root, env: CHIAVE, chiamaOwner: fn, stdin: async () => 'token-a-mano\n' }), 0);
  assert.deepEqual(chiamate, [{ data: { op: 'indicazione', testo: 'agire nelle pagine' }, opts: { funzione: 'ownerManutentore', refreshToken: 'token-a-mano' } }]);
  assert.equal(s.corpi.length, 0, 'la chiave non parla col server');
  assert.match(s.out.join('\n'), /Indicazione I-9 nell'elenco, dal canale dell'owner, fidata/);
});

test('lo strumento del manutentore non legge il testo non fidato né cerca il token dell\'owner (#3016)', async (t) => {
  const sorgente = leggiDoc('scripts/manutentore.mjs');
  assert.doesNotMatch(sorgente, /taccuino\.messoDaParte|findAdminRefreshToken|FILO_ADMIN_REFRESH_TOKEN/);
  assert.doesNotMatch(RUOLO, /messo-da-parte|taccuino\.messoDaParte/);
  const s = serverFinto(t, {});
  assert.equal(await M.main(['taccuino', 'messo-da-parte'], { root, env: CHIAVE }), 1);
  assert.equal(s.corpi.length, 0);
  assert.match(s.err.join('\n'), /taccuino non conosce «messo-da-parte»/);
});

test('il taccuino letto dal manutentore: le indicazioni accanto al testo, e il conto di quelle che non vede (#3016)', () => {
  const r = M.righeIndicazioni({ indicazioni: [{ id: 'I-3', giorno: '2026-12-08', canale: 'owner', fiducia: 'fidato', testo: 'agire\ndentro le pagine' }], indicazioniNonFidate: 2 });
  assert.match(r.join('\n'), /## Indicazioni dell'owner \(1; .*indicazione togli <id>/);
  assert.match(r.join('\n'), /- I-3 \(2026-12-08, dal canale dell'owner\): agire dentro le pagine/);
  assert.match(r.join('\n'), /2 indicazioni mandate con una chiave non fidata che non vedi/);
  assert.deepEqual(M.righeIndicazioni({ indicazioni: [] }), []);
});

test('archivia senza scheda: la priorità si legge dal feedback, e una 3 resta protetta (#3016)', async (t) => {
  const s = serverFinto(t, {
    schede: [200, { ok: true, schede: [] }],
    leggi: (b) => [200, { ok: true, scheda: { num: b.dati.numero, priorita: b.dati.numero === '3000' ? 3 : 1 } }],
    archivia: (b) => [200, { ok: true, numero: b.dati.numero, doppioneDi: b.dati.doppioneDi }],
  });
  const env = { root, env: CHIAVE };
  assert.equal(await M.main(['archivia', '2999', '700'], env), 0, 'scritta 1 sul feedback: si archivia');
  assert.equal(await M.main(['archivia', '3000', '700'], env), 1, 'scritta 3: no');
  assert.match(s.err.join('\n'), /#3000: un feedback a priorità 3 non si archivia/);
  assert.deepEqual(s.corpi.filter((c) => c.op === 'archivia').map((c) => c.dati), [{ numero: '2999', doppioneDi: '700' }]);
  assert.deepEqual(s.corpi.filter((c) => c.op === 'leggi').map((c) => c.dati.numero), ['2999', '700', '3000', '700']);
});
