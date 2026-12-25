// #1202.4: nella verifica locale un 2 col «?» corretto con la consigliata non diventa un feedback che una routine rifà.
// La sua domanda arriva all'owner sul lavoro fuso, e non lo ferma.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { avviaConfigRoutinesFinto } from '../helpers/server-finto.mjs';
import { faiLaLettura } from '../helpers/letturaDiff.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const VL = await import('../../scripts/verify-local.mjs');
const L = await import('../../scripts/lib/domande-locali.mjs');
const { leggiDomandaJson } = await import('../../scripts/domanda.mjs');
const { apriDerivatiDi, apriTuttoDi, derivatiDaAprire, nuovaPratica } = await import('../../scripts/lib/orchestratore.mjs');

const CAPS = { cap3: 5, cap2: 5, cap1: 2 };
const SHA = 'a'.repeat(40);
const FINTO = await avviaConfigRoutinesFinto({ FINTO_CAPS: JSON.stringify(CAPS) });
process.on('exit', () => FINTO.kill());

const domanda = (titolo, feedbackId = 'LAVORO') => ({
  titolo, priorita: 'quando_puoi',
  opzioni: [
    { testo: 'Bordo caldo', pro: 'Come il resto.', contro: 'Un giro.', azione: { tipo: 'riprendi', feedbackId } },
    { testo: 'Lasciarlo grigio', pro: 'Niente lavoro.', contro: 'Stona.', azione: { tipo: 'archivia', feedbackId } },
  ],
  consiglio: { opzione: 0, perche: 'Filo è caldo.' },
});
const DOMANDE = [domanda('Bordo caldo o freddo?'), domanda('Indice per il menu?')];
const CRITICA = 'Provato tutto con calma, dal menu e dalla tastiera, con il tema chiaro e con quello scuro.\n[2i?] Il bordo è grigio: caldo? Consiglio caldo.\n[1i?] Il menu è lento: un indice?';

/** Il codice del rilievo che ha la domanda con quel titolo, come lo stampa la critica. */
const codice = (entry, titolo) => L.chiaveRilievo(entry.derived.find((f) => f.domanda && f.domanda.titolo === titolo));

function fileCon(contenuto) {
  const f = join(cartellaTemporanea('domande-locali-'), 'domande.json');
  writeFileSync(f, JSON.stringify(contenuto));
  return f;
}
async function critica(testo = CRITICA, domande = DOMANDE, prima = {}) {
  const s = VL.withRequest(prima, 'r', { request: 'x', sha: SHA, feedbackId: 'fid7', feedbackNum: 7 });
  return VL.withCritique(s, 'r', { critique: testo, sha: SHA, caps: CAPS, aggancia: await L.aggancioDalFile(domande ? fileCon(domande) : '') });
}
/** Il registro del ramo in memoria, e domanda.mjs finta: `esito(domanda)` → { code, out }. */
function registro(stato, esito = () => ({ code: 0, out: 'OK: domanda D-9 aperta (fidata).' })) {
  const x = { stato, mandate: [], righe: [], errori: [] };
  x.con = {
    ramo: 'r', root: '/x', leggi: () => x.stato, scrivi: (s) => { x.stato = s; },
    lancia: (d) => { x.mandate.push(d); return esito(d); }, log: (r) => x.righe.push(r), errore: (r) => x.errori.push(r),
  };
  return x;
}

test('critica: un «?» senza la sua domanda, o con una che non riprende il lavoro, non si registra', async () => {
  const senza = await critica(CRITICA, null);
  assert.equal(senza.ok, false);
  assert.match(senza.reason, /i rilievi 1, 2 col «\?» non hanno la sua domanda/);
  assert.equal(senza.state.r.verdict, undefined);
  assert.match((await critica(CRITICA, [DOMANDE[0], domanda('Indice?', 'abc123')])).reason, /«Indice\?» nomina il feedback «abc123».*"feedbackId": "LAVORO"/);
  assert.match((await critica(CRITICA, [DOMANDE[0], domanda('Indice?', '#812')])).reason, /non ha un'opzione che riprende il lavoro/);
  assert.equal((await critica('Provato.\n[2i] rotto', null)).outcome, 'fix', 'senza «?» il file non serve');
});

test('chi corregge legge le scelte e la consigliata; per il 2 già corretto nessun feedback, per l\'altro il comando', async () => {
  const r = await critica();
  assert.equal(r.outcome, 'fix');
  const coda = VL.codaText({ findings: r.decision.fix, derived: r.decision.derived, external: [], budgets: null, branch: 'r', instructions: 'CODA' });
  assert.match(coda, /Scelte per «Bordo caldo o freddo\?»:\n {2}1\. Bordo caldo \(pro: Come il resto\.; contro: Un giro\.\)/);
  assert.match(coda, /Consigliata: la 1\. Filo è caldo\./);
  assert.doesNotMatch(coda, /come feedback a parte/);
  const testo = VL.derivatiText(r.state.r.derived);
  assert.match(testo, /grigio.*\n {2}→ nessun feedback: è corretto con la consigliata/);
  assert.match(testo, /un indice\?.*\n {2}→ feedback a parte.*\n {4}poi la sua domanda: node scripts\/verify-local\.mjs domande <numero del feedback> [0-9a-f]{10}$/);
});

test('un lavoro fermato porta all\'owner le scelte insieme al rilievo', async () => {
  const r = await critica('Provato.\n[3i?] Cancella i dati: si tiene?', [domanda('Tenere i dati?')]);
  assert.equal(r.outcome, 'stop');
  assert.match(r.state.r.critique, /\[3i\?\] Cancella i dati[\s\S]*Scelte per «Tenere i dati\?»:[\s\S]*2\. Lasciarlo grigio/);
});

test('un lavoro fermato perché nessuno ha corretto porta le stesse scelte, e la domanda non si riapre a lavoro fuso', async () => {
  const r = await critica(`${CRITICA}\n[1i] Manca un a capo.`);
  assert.equal(L.daAprire(r.state.r).corretti.length, 1);
  const f = VL.withFixed(r.state, 'r', { report: 'niente', sha: SHA });
  assert.equal(f.outcome, 'stop');
  assert.match(f.state.r.critique, /\[2i\?\] Il bordo è grigio[\s\S]*\[1i\] Manca un a capo[\s\S]*Scelte per «Bordo caldo o freddo\?»:[\s\S]*Consigliata: la 1/);
  assert.deepEqual(L.daAprire(f.state.r).corretti, [], 'l\'owner ha già davanti la scelta: nessuna opzione è stata applicata');
  assert.equal(L.daAprire(f.state.r).aParte.length, 1, 'la domanda del rilievo messo da parte resta');
  // Corretto davvero, invece, resta da chiedere.
  assert.equal(L.daAprire(VL.withFixed(r.state, 'r', { report: 'fatto', sha: 'b'.repeat(40) }).state.r).corretti.length, 1);
});

test('sul lavoro fuso la domanda non ferma e ogni scelta riprende; sul feedback a parte lo ferma; il server le accetta tutte e due', async () => {
  const { corretti, aParte } = L.daAprire((await critica()).state.r);
  assert.deepEqual([corretti, aParte].map((l) => l.map((f) => f.domanda.titolo)), [['Bordo caldo o freddo?'], ['Indice per il menu?']]);
  const sul = L.domandaSu(corretti[0], 'fid7');
  assert.equal(sul.blocca, false);
  assert.deepEqual(sul.opzioni.map((o) => o.azione), [{ tipo: 'riprendi', feedbackId: 'fid7' }, { tipo: 'riprendi', feedbackId: 'fid7' }]);
  const altro = L.domandaSu(aParte[0], '#1001');
  assert.equal(altro.blocca, true);
  assert.deepEqual(altro.opzioni.map((o) => o.azione), [{ tipo: 'riprendi', feedbackId: '#1001' }, { tipo: 'archivia', feedbackId: '#1001' }]);
  for (const d of [sul, altro]) {
    const letta = leggiDomandaJson(JSON.stringify(d));
    assert.equal(letta.errore, undefined);
    assert.equal(globalThis.SN_DOMANDE.controllaBlocca(letta.domanda), null);
  }
});

test('npm run finish: fuso tutto apre la domanda sul lavoro, una volta sola; prima dice soltanto come aprirla', async () => {
  const x = registro((await critica()).state);
  const fuso = { code: 0, reply: { outcome: 'merged' }, rif: 'fid7' };
  assert.equal(L.dopoIlFinish({ ...x.con, code: 10, reply: { outcome: 'pending' }, rif: 'fid7' }), 1);
  assert.equal(L.dopoIlFinish({ ...x.con, code: 0, reply: { outcome: 'merged', pending: [{ part: 'server', branch: 'r' }] }, rif: 'fid7' }), 1);
  assert.equal(x.mandate.length, 0, 'prima della fusione, server compreso, una scelta diversa si perderebbe');
  assert.match(x.righe.join('\n'), /node scripts\/verify-local\.mjs domande/);
  assert.equal(L.dopoIlFinish({ ...x.con, ...fuso }), 0);
  assert.deepEqual(x.mandate.map((d) => [d.titolo, d.blocca, d.opzioni[0].azione.feedbackId]), [['Bordo caldo o freddo?', false, 'fid7']]);
  assert.equal(L.dopoIlFinish({ ...x.con, ...fuso }), 0);
  assert.equal(x.mandate.length, 1);
  // Un altro giro sullo stesso ramo non la riapre.
  const dopo = VL.withRequest(x.stato, 'r', { request: 'x', sha: SHA });
  assert.deepEqual(L.daAprire(dopo.r).corretti, []);
});

test('una domanda non partita resta da aprire; una già aperta da un tentativo di prima vale come aperta', async () => {
  let rete = false;
  const x = registro((await critica()).state, () => (rete ? { code: 1, out: 'RIFIUTATO: D-31 è già aperta su questo feedback con lo stesso titolo' } : { code: 1, out: 'fetch failed' }));
  const domande = (...args) => L.comandoDomande({ ...x.con, args, fuori: () => '' });
  assert.equal(domande(), 1);
  assert.match(x.righe.join('\n'), /NON aperta: fetch failed/);
  rete = true;
  assert.equal(domande(), 0);
  assert.equal(x.stato.r.domandeAperte[0].id, 'D-31');
  assert.equal(domande(), 0);
  assert.equal(x.mandate.length, 2);
});

/** Il server come lo descrivono le regole delle domande: un titolo già visto sullo stesso feedback, anche solo simile, si rifiuta. */
function serverCheRiconosceITitoli(simili) {
  const aperte = [];
  return (d) => {
    const su = d.opzioni[0].azione.feedbackId;
    const doppia = aperte.find((a) => a.su === su && simili(a.titolo, d.titolo));
    if (doppia) return { code: 1, out: `RIFIUTATO: ${doppia.id} è già aperta su questo feedback con lo stesso titolo: è la stessa domanda e vale quella` };
    aperte.push({ su, titolo: d.titolo, id: `D-${aperte.length + 31}` });
    return { code: 0, out: `OK: domanda ${aperte.at(-1).id} aperta (fidata).` };
  };
}

test('due rilievi corretti con titoli simili: arrivano tutte e due, la seconda col titolo suo e quello vero nel contesto', async () => {
  const r = await critica('Provato.\n[2i?] Il bordo è grigio.\n[2i?] Il bordo del menu è grigio.', [domanda('Bordo caldo o freddo?'), domanda('Bordo freddo o caldo?')]);
  const x = registro(r.state, serverCheRiconosceITitoli((a, b) => a === b || (/^Bordo/.test(a) && /^Bordo/.test(b))));
  assert.equal(L.comandoDomande({ ...x.con, fuori: () => '' }), 0);
  assert.deepEqual(x.stato.r.domandeAperte.map((d) => d.id), ['D-31', 'D-32']);
  const seconda = x.mandate.at(-1);
  assert.match(seconda.titolo, /^Altra scelta dello stesso lavoro, [0-9a-f]{10}$/);
  assert.match(seconda.contesto, /«Bordo freddo o caldo\?»/);
  assert.equal(leggiDomandaJson(JSON.stringify(seconda)).errore, undefined);
});

test('di un tentativo si è persa la risposta: la domanda già aperta è la nostra, salvo che sia di un altro rilievo', async () => {
  const r = await critica('Provato.\n[2i?] Il bordo è grigio.\n[2i?] Il bordo del menu è grigio.', [domanda('Bordo caldo?'), domanda('Bordo freddo?')]);
  const server = serverCheRiconosceITitoli((a, b) => a === b);
  let persa = true;
  const x = registro(r.state, (d) => { const e = server(d); return persa ? { code: null, out: '' } : e; });
  const domande = () => L.comandoDomande({ ...x.con, fuori: () => '' });
  assert.equal(domande(), 1);
  assert.equal(x.stato.r.domandeAperte, undefined);
  persa = false;
  assert.equal(domande(), 0);
  assert.deepEqual(x.stato.r.domandeAperte.map((d) => d.id), ['D-31', 'D-32']);
  assert.ok(x.mandate.every((d) => /^Bordo/.test(d.titolo)), 'nessun doppione col titolo di riserva');
});

test('lo stesso titolo su due rilievi messi da parte, e un titolo coi segni della shell: il codice li distingue e si incolla', async () => {
  const titolo = 'Il tasto "Salva" $(resta) qui?';
  const r = await critica('Provato.\n[1i?] Il tasto Salva resta?\n[1i?] Il tasto Salva, in basso, resta?', [domanda(titolo), domanda(titolo)]);
  const x = registro(r.state);
  const comandi = [...VL.derivatiText(r.state.r.derived).matchAll(/domande <numero del feedback> (\S+)$/gm)].map((m) => m[1]);
  assert.equal(new Set(comandi).size, 2);
  assert.ok(comandi.every((c) => /^[0-9a-f]{10}$/.test(c)), comandi.join());
  const domande = (...args) => L.comandoDomande({ ...x.con, args, fuori: () => '' });
  assert.equal(domande('1001'), 1);
  assert.match(x.errori.join('\n'), new RegExp(`${comandi[0]} {2}Il tasto`), 'chi non ha il codice lo legge qui');
  assert.equal(domande('1001', comandi[0]), 0);
  assert.equal(domande('1002', comandi[1]), 0);
  assert.deepEqual(x.mandate.map((d) => d.opzioni[0].azione.feedbackId), ['#1001', '#1002']);
});

test('lo stesso rilievo in due giri: conta com\'è andato l\'ultima volta', () => {
  const f = { level: 2, sede: 'i', decision: true, text: 'A o B?', domanda: domanda('A o B?') };
  const corretto = { ...f, inCorrezione: true };
  assert.deepEqual(['corretti', 'aParte'].map((k) => L.daAprire({ derived: [f, corretto] })[k].length), [1, 0]);
  assert.deepEqual(['corretti', 'aParte'].map((k) => L.daAprire({ derived: [corretto, f] })[k].length), [0, 1]);
});

test('il comando domande: rifiuta prima della fusione, e col numero apre quella del feedback a parte', async () => {
  const x = registro((await critica()).state);
  const domande = (...args) => L.comandoDomande({ ...x.con, args, fuori: () => 'Il lavoro non è ancora su main' });
  assert.equal(domande(), 1);
  assert.match(x.errori.join('\n'), /non è ancora su main/);
  assert.match(x.righe.join('\n'), /domande <numero del feedback> [0-9a-f]{10} {3}\(«Indice per il menu\?»\)/, 'quelle a parte non restano nascoste');
  assert.equal(domande('1001', '0123456789'), 1);
  assert.equal(domande('abc'), 1);
  assert.equal(x.mandate.length, 0);
  assert.equal(domande('1001', codice(x.stato.r, 'Indice per il menu?')), 0);
  assert.deepEqual(x.mandate.map((d) => [d.titolo, d.blocca, d.opzioni[0].azione.feedbackId]), [['Indice per il menu?', true, '#1001']]);
});

/** L'orchestratore finto: `domande(args)` risponde a verify-local.mjs domande e, se va, le segna nel registro. */
function orchestratore(entry, domande = () => true) {
  const x = { entry, comandi: [], p: nuovaPratica({ num: 7, slug: 'sette' }) };
  x.dep = {
    percorsi: { wt: (s) => `/r/${s}` },
    verifica: () => ({ entry: x.entry }),
    esegui: async (cmd, args) => {
      x.comandi.push(args);
      if (/claude-feedback/.test(args[0])) return { code: 0, out: 'Aperto #1001' };
      if (!domande(args)) return { code: 1, out: 'fetch failed' };
      const reg = registro({ r: x.entry });
      L.comandoDomande({ ...reg.con, args: args.slice(2), fuori: () => '' });
      x.entry = reg.stato.r;
      return { code: 0, out: '' };
    },
  };
  return x;
}

test('orchestratore: il 2 corretto non diventa un feedback; il «?» lasciato fuori sì, con la sua domanda', async () => {
  const x = orchestratore((await critica()).state.r);
  assert.deepEqual(derivatiDaAprire(x.p, x.entry.derived).map((d) => d.titolo), ['Il menu è lento: un indice?']);
  assert.equal(await apriDerivatiDi(x.dep, x.p), 0);
  assert.deepEqual(x.comandi.map((a) => a.slice(0, 4)), [
    ['scripts/claude-feedback.mjs', 'Il menu è lento: un indice?', '-', '--non-locale'],
    ['scripts/verify-local.mjs', 'domande', '1001', codice(x.entry, 'Indice per il menu?')],
  ]);
  assert.equal(await apriTuttoDi(x.dep, x.p), 0);
  assert.deepEqual(x.comandi.at(-1), ['scripts/verify-local.mjs', 'domande']);
  assert.equal(await apriTuttoDi(x.dep, x.p), 0);
  assert.equal(x.comandi.length, 3, 'aperte tutte: non si rilancia');
});

test('orchestratore: una domanda non aperta conta fra le mancanti e si riprova, senza riaprire il feedback', async () => {
  let rete = false;
  const x = orchestratore((await critica()).state.r, () => rete);
  assert.equal(await apriDerivatiDi(x.dep, x.p), 1);
  assert.equal(await apriTuttoDi(x.dep, x.p), 2);
  assert.match(x.p.avvisi.join('\n'), /domanda per l’owner non aperta \(«Indice per il menu\?», #1001\): fetch failed/);
  rete = true;
  assert.equal(await apriDerivatiDi(x.dep, x.p), 0);
  assert.equal(await apriTuttoDi(x.dep, x.p), 0);
  assert.equal(x.comandi.filter((a) => /claude-feedback/.test(a[0])).length, 1);
});

test('orchestratore: un «?» il cui feedback non ha detto il suo numero conta fra i mancanti, non si perde in silenzio', async () => {
  const x = orchestratore((await critica()).state.r);
  const vera = x.dep.esegui;
  x.dep.esegui = async (cmd, args) => { const r = await vera(cmd, args); return /claude-feedback/.test(args[0]) ? { code: 0, out: 'Aperto.' } : r; };
  assert.equal(await apriTuttoDi(x.dep, x.p), 1);
  assert.match(x.p.avvisi.join('\n'), new RegExp(`domande <numero del feedback> ${codice(x.entry, 'Indice per il menu?')}`));
  assert.equal(await apriTuttoDi(x.dep, x.p, { derivati: 'nessuno' }), 0, 'chi non vuole i feedback non resta bloccato');
});

test('riga di comando: critica --domanda registra, e domande prima della fusione rifiuta', () => {
  const casa = cartellaTemporanea('domande-locali-cli-');
  const g = (...a) => execFileSync('git', a, { cwd: casa, encoding: 'utf8' });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
  writeFileSync(join(casa, '.gitignore'), '.claude/\n');
  g('add', '-A'); g('commit', '-qm', 'init'); g('update-ref', 'refs/remotes/origin/main', 'HEAD');
  g('checkout', '-q', '-b', 'claude/prova');
  writeFileSync(join(casa, 'a.txt'), 'x');
  g('add', '-A'); g('commit', '-qm', 'lavoro');
  const env = { ...process.env, FILO_REPO_ROOT: casa, FILO_ROUTINE_CONFIG_URL: FINTO.url, FILO_ADMIN_ID_TOKEN: 'finto' };
  const vl = (...a) => { const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'verify-local.mjs'), ...a], { cwd: casa, encoding: 'utf8', env }); return { code: r.status, out: `${r.stdout}${r.stderr}` }; };
  const avvio = vl('start', 'richiesta');
  assert.equal(avvio.code, 0, avvio.out);
  assert.match(avvio.out, /--domanda <file\.json>[\s\S]*"feedbackId": "LAVORO"/, 'chi verifica sa come si scrive');
  faiLaLettura(casa);
  const senza = vl('critica', CRITICA);
  assert.equal(senza.code, 1);
  assert.match(senza.out, /non hanno la sua domanda/);
  const con = vl('critica', CRITICA, '--domanda', fileCon(DOMANDE));
  assert.equal(con.code, 0, con.out);
  assert.match(con.out, /Scelte per «Bordo caldo o freddo\?»/);
  const f = join(casa, '.claude', 'verify-local.json');
  const s = JSON.parse(readFileSync(f, 'utf8'));
  s['claude/prova'].feedbackId = 'fid7';
  writeFileSync(f, JSON.stringify(s));
  const presto = vl('domande');
  assert.equal(presto.code, 1);
  assert.match(presto.out, /Il lavoro non è ancora su main/);
});
