// #3116: i comandi `fermi`, `costi` e `interventi` del manutentore e la riga dei fermi in testa allo stato, col server
// finto. Un numero che il server non sa si scrive col trattino, mai come zero; il motivo si dice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import '../helpers/senzaSessione.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as M from '../../scripts/manutentore.mjs';
import * as L from '../../scripts/lib/manutentore-fermi-costi.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODULO = pathToFileURL(join(REPO, 'scripts', 'manutentore.mjs')).href;

function lancia(argv, risposte = {}) {
  const root = cartellaTemporanea('filo-manutentore-fermi-');
  const codice = `
    const M = await import(${JSON.stringify(MODULO)});
    const R = ${JSON.stringify(risposte)};
    globalThis.fetch = async (_u, init) => { const b = JSON.parse(init.body); console.log('INVIATO ' + JSON.stringify({ op: b.op, dati: b.dati })); return { status: 200, ok: true, text: async () => JSON.stringify(R[b.op] || { ok: true }) }; };
    process.exitCode = await M.main(${JSON.stringify(argv)}, { env: { FILO_MANUTENTORE_KEY: 'k' }, root: ${JSON.stringify(root)} });`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codice], { encoding: 'utf8', cwd: root });
  const inviati = r.stdout.split('\n').filter((l) => l.startsWith('INVIATO ')).map((l) => JSON.parse(l.slice(8)));
  return { status: r.status, out: r.stdout + r.stderr, inviati };
}

const FERMI = {
  ok: true, riga: 'Fermi sull’owner: 3 (domande 1, il più vecchio da 50 h; approvazioni di fusione 1, il più vecchio da 10 h; altro 1, il più vecchio da –).',
  conto: { totale: 3, perTipo: { domanda: { n: 1, oreMax: 50, oreMedia: 50 }, sicurezza: { n: 0, oreMax: null, oreMedia: null }, fusione: { n: 1, oreMax: 10, oreMedia: 10 }, altro: { n: 1, oreMax: null, oreMedia: null } } },
  cose: [{ tipo: 'domanda', id: 'D-41', numero: '3093', ore: 50 }, { tipo: 'fusione', id: 'l5a', numero: '2617', ore: 10 }, { tipo: 'altro', sotto: 'fiducia', id: 'c', numero: '2921.1', ore: null }],
};

test('fermi: il conto per tipo e ogni cosa ferma col suo numero e la sua età; un tipo vuoto non compare', () => {
  const r = lancia(['fermi'], { fermi: FERMI });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.inviati, [{ op: 'fermi', dati: {} }]);
  assert.match(r.out, /^Fermi sull’owner: 3 \(/m);
  assert.match(r.out, /- domanda: 1, il più vecchio da 50 h/);
  assert.doesNotMatch(r.out, /controllo di sicurezza bocciato: 0/);
  assert.match(r.out, /- #3093 domanda, da 50 h \[D-41\]/);
  assert.match(r.out, /- #2921\.1 altro \(da rendere fidato\), da – \[c\]/);
});

test('fermi: il fermo di processo non fidato senza domanda si legge per nome, con la sua età (#3265)', () => {
  const righe = L.righeFermi({ riga: 'Fermi sull’owner: 1 (altro 1, il più vecchio da 284 h).', cose: [{ tipo: 'altro', sotto: 'processo_non_fidato', id: 'a', numero: '2385', ore: 284 }] });
  assert.ok(righe.includes('- #2385 altro (fermo di processo con note non fidate), da 284 h [a]'), righe.join('\n'));
});

test('fermi (#3203): un lavoro server che resta locale col suo tipo, l’età e i motivi dai codici del server', () => {
  const righe = L.righeFermi({
    conto: { totale: 1, perTipo: { locale: { n: 1, oreMax: 240, oreMedia: 240 } } },
    cose: [{ tipo: 'locale', motivi: ['feedback_non_fidato', 'ramo_app', 'sconosciuto'], id: 'x', numero: '2469.3', ore: 240 }],
  }).join('\n');
  assert.match(righe, /- lavoro server da dichiarare fidato: 1, il più vecchio da 240 h/);
  assert.match(righe, /- #2469\.3 lavoro server da dichiarare fidato \(feedback non fidato, ramo dell'app non pulito, altro motivo\), da 240 h \[x\]/);
});

test('nello stato la riga dei fermi viene subito dopo le fusioni, e dice quando il server non li sa', () => {
  assert.equal(M.righeStato({ fermiOwner: { riga: FERMI.riga, conto: FERMI.conto } })[1], FERMI.riga);
  assert.match(M.righeStato({ fermiOwner: { riga: 'Fermi sull’owner: – (non letti)', nonLetti: 'fermi_non_letti' } })[1], /– \(non letti\) \(fermi_non_letti\)/);
  assert.match(M.righeStato({})[1], /^Fermi sull'owner: – /, 'un server vecchio senza il campo: trattino, non zero');
});

test('costi: ieri, le due settimane, i servizi, il tetto e il costo misurato di un risveglio; un numero che manca è un trattino col motivo', () => {
  const costi = {
    ok: true, ieri: '2026-12-09', raccoltiMs: Date.parse('2026-12-10T04:20:00Z'), tetto: 25,
    fonti: {
      openrouter: { ieri: 2.5, ultimi7: { totale: 14, perServizio: [{ servizio: 'deepseek/deepseek-v3', importo: 14 }] }, prima7: 7 },
      gcp: { ieri: null, ultimi7: null, prima7: null, motivo: 'esportazione_assente', valuta: '' },
    },
    risveglio: [{ motivo: 'segnale', n: 12, usdMedio: 1.84, usdMediana: 1.5 }],
  };
  const r = lancia(['costi'], { costi });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /- OpenRouter: ieri 2\.50 \$; ultimi 7 giorni 14\.00 \$, i 7 prima 7\.00 \$/);
  assert.match(r.out, /deepseek\/deepseek-v3: 14\.00 \$ in 7 giorni/);
  assert.match(r.out, /- Google Cloud: ieri –; ultimi 7 giorni –, i 7 prima – \(manca: nessuna esportazione della fatturazione/);
  assert.doesNotMatch(r.out, /Google Cloud: ieri 0/);
  assert.match(r.out, /Tetto dell'owner al giorno: 25\.00 \$/);
  assert.match(r.out, /- segnale: 12 accensioni, media 1\.84 \$, mediana 1\.50 \$/);
  const senza = L.righeCosti({ fonti: {}, tetto: null, risveglio: null }).join('\n');
  assert.match(senza, /nessuno \(vale solo l'allarme sulla crescita\)/);
  assert.match(senza, /Costo di un risveglio: – /);
});

test('costi (#3431): una riga per slot con ieri e le due settimane; un costo non detto è un trattino', () => {
  const cella = (chiamate, spesa, senzaCosto = 0) => ({ chiamate, spesa, senzaCosto });
  const modelli = {
    ok: true,
    righe: [
      { slot: 'judge1', nome: 'giudice 1', ieri: cella(4, 0.02), settimana: cella(9, 0.05, 2), prima: cella(0, 0), modelli: ['acme/aperto-1'] },
      { slot: 'judgeDesign', nome: 'giudice di design', ieri: cella(3, null, 3), settimana: cella(12, 1.08), prima: cella(20, 1.8), modelli: ['anthropic/claude-opus-5.5'] },
    ],
  };
  const r = lancia(['costi'], { costi: { ok: true, fonti: {}, tetto: null, risveglio: [], modelli } });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /- giudice 1: ieri 0\.02 \$ \(4 chiamate\); settimana in corso 0\.05 \$ \(9 chiamate, 2 senza costo\); settimana prima 0\.00 \$ \(0 chiamate\); modelli acme\/aperto-1\n/);
  assert.match(r.out, /- giudice di design: ieri – \(3 chiamate, 3 senza costo\); settimana in corso 1\.08 \$ \(12 chiamate\); settimana prima 1\.80 \$ \(20 chiamate\); modelli anthropic\/claude-opus-5\.5\n/);
  assert.match(r.out, /Budget dei modelli del server: – \(il server non lo dà ancora\)/);
  // #3435: il conto contro il budget, e per slot chi non ha dato un verdetto e quanto si è aspettato.
  modelli.righe[0].settimana = { ...cella(9, 0.05), mute: { errore: 1, scaduto: 2, illeggibile: 0 }, attesaMs: 2140 };
  modelli.conto = { budgetUsd: 20, lunedi: '2026-12-28', settimana: { spesa: 6.4, minimo: true, giudicati: 100, medio: 0.064, aMonte: 1.2 }, prima: { spesa: null, giudicati: null, medio: null, aMonte: null }, proiezione: 14.93 };
  const conto = lancia(['costi'], { costi: { ok: true, fonti: {}, tetto: null, risveglio: [], modelli } }).out;
  assert.match(conto, /settimana dal 2026-12-28: 20\.00 \$, previsto a domenica 14\.93 \$\.\n- settimana in corso: almeno 6\.40 \$, 100 segnalazioni giudicate, in media 0\.0640 \$ l'una; fuori dal budget \(Opus sulla chiave dell'owner\) 1\.20 \$\n- settimana prima: –, – segnalazioni giudicate, in media – l'una/);
  assert.match(conto, /- giudice 1: [^\n]+\n {4}settimana in corso: senza verdetto errore 1, tempo scaduto 2, illeggibile 0; attesa media 2\.1 s\n {4}settimana prima: senza verdetto –; attesa media –\n/);
  const testo = (m) => L.righeCosti({ fonti: {}, modelli: m }).join('\n');
  assert.match(testo(undefined), /per slot: – \(il server non le conta ancora\)/);
  assert.match(testo({ ok: false, reason: 'costi_non_letti' }), /per slot: – \(la lettura è fallita\)/);
  assert.match(testo({ ok: true, righe: [] }), /per slot: nessuna nelle ultime due settimane/);
});

test('costi (#3501): i risvegli per segnale divisi per tipo, con quanti ne ha fatti da solo', () => {
  const costi = {
    ok: true, fonti: {}, tetto: null,
    risveglio: [{
      motivo: 'segnale', n: 4, usdMedio: 1.5, usdMediana: 1.5,
      perTipo: [{ tipo: 'nata_morta', n: 2, usdMedio: 1, usdMediana: 1, soli: 1 }, { tipo: 'guasto', n: 1, usdMedio: 2, usdMediana: 2, soli: 0 }, { tipo: null, n: 2, usdMedio: 2, usdMediana: 2, soli: 2 }],
    }, { motivo: 'battito', n: 3, usdMedio: 1, usdMediana: 1 }],
  };
  const r = lancia(['costi'], { costi });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /- segnale: 4 accensioni, [^\n]+\n {4}nata_morta: 2 \(1 da solo\), media 1\.00 \$, mediana 1\.00 \$\n {4}guasto: 1 \(0 da solo\), media 2\.00 \$, mediana 2\.00 \$\n {4}tipo non registrato \(prima del conto per tipo\): 2, media 2\.00 \$, mediana 2\.00 \$\n- battito: 3 accensioni/);
});

test('costi (#3162): una riga per giorno con fonte, modelli e chiavi; il trattino col motivo dove manca, mai lo zero', () => {
  const giorno = (g, or, gcp) => ({ giorno: g, openrouter: or, gcp: gcp || { totale: null, valuta: '', perServizio: [] } });
  const costi = {
    ok: true, ieri: '2026-12-12', raccoltiMs: Date.parse('2026-12-13T04:20:00Z'), tetto: null, risveglio: [],
    fonti: {
      openrouter: { ieri: 0.09, ultimi7: { totale: 45.72, perServizio: [] }, prima7: 9.77 },
      gcp: { ieri: 0.4, ultimi7: null, prima7: null, valuta: 'EUR' },
    },
    giorni: [
      giorno('2026-12-07', { totale: 1.4, perServizio: [{ nome: 'anthropic/claude-opus-5.5', importo: 1.4 }], perChiave: null, motivoChiavi: 'non_raccolto' }),
      giorno('2026-12-08', {
        totale: 20, perServizio: [{ nome: 'anthropic/claude-opus-5.5', importo: 19 }, { nome: 'anthropic/claude-haiku-4.5', importo: 1 }],
        perChiave: [{ nome: 'routine prove modelli', importo: 18 }, { nome: 'crediti Filo degli utenti', importo: 0.5 }], nonAttribuito: 1.5,
      }, { totale: 0.4, valuta: 'EUR', perServizio: [{ nome: 'Cloud Firestore', importo: 0.4 }] }),
      giorno('2026-12-09', { totale: 0, perServizio: [], perChiave: [], nonAttribuito: 0 }),
      giorno('2026-12-10', null),
      giorno('2026-12-11', { totale: 3, perServizio: [], perChiave: null, motivoChiavi: 'troppe_chiavi' }),
    ],
  };
  const r = lancia(['costi'], { costi });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Per giorno, dal più vecchio \(OpenRouter \| Google Cloud\):\n- 2026-12-07: 1\.40 \$ \| –\n/);
  assert.match(r.out, /- 2026-12-08: 20\.00 \$ \| 0\.40 €\n {4}modelli: anthropic\/claude-opus-5\.5 19\.00 \$; anthropic\/claude-haiku-4\.5 1\.00 \$\n {4}chiavi: routine prove modelli 18\.00 \$; crediti Filo degli utenti 0\.50 \$; nessuna chiave elencata \(cancellate\?\) 1\.50 \$\n {4}Google Cloud: Cloud Firestore 0\.40 €/);
  assert.match(r.out, /- 2026-12-09: 0\.00 \$ \| –\n- 2026-12-10: – \| –\n/, 'un giorno letto vuoto è zero, uno non letto è un trattino');
  assert.match(r.out, /- 2026-12-07: [^\n]+\n {4}modelli: [^\n]+\n {4}chiavi: – \(quel giorno la raccolta non divideva ancora per chiave\)/);
  assert.match(r.out, /- 2026-12-11: 3\.00 \$ \| –\n {4}chiavi: – \(troppe chiavi usate da leggere una per una\)/);

  const motivoFonte = L.righeCosti({ fonti: { openrouter: { ieri: 1, chiavi: { motivo: 'troppe_chiavi', n: 412 } } }, giorni: [] }).join('\n');
  assert.match(motivoFonte, /per chiave: – \(troppe chiavi usate da leggere una per una \(412 chiavi\)\)/);
  assert.match(L.righeCosti({ fonti: {} }).join('\n'), /Per giorno: – \(il server non dà ancora i giorni\)/);
});

test('interventi (#3213): per ogni risposta origine, ruolo, consigliata e principi, solo da elenco e numeri', () => {
  const il = Date.parse('2026-12-13T10:00:00Z');
  const interventi = {
    ok: true, giorni: 7, approvazioni: [], feedback: [], gesti: [],
    risposte: [
      { id: 'D-231', tipo: 'domanda', azione: 'riprendi', da: 'owner', il, numero: '2988', origine: 'giri_finiti', ruolo: 'server', consigliata: true, principi: 2, versoOwner: ['dati', 'non_fidata'] },
      { id: 'D-305', tipo: 'domanda', azione: 'archivia', da: 'owner', il, numero: '3001.1', origine: 'rilievo', ruolo: 'verifier', consigliata: false, principi: 0 },
      { id: 'D-310', tipo: 'da_fare', azione: 'riprendi', da: 'owner', il, numero: '3002', origine: 'da_fare', ruolo: 'fixer', consigliata: null, principi: null },
    ],
  };
  const r = lancia(['interventi'], { interventi });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Per origine: giri finiti 1, rilievo con domanda della verifica 1, da fare 1\. Consigliata scelta: 1 su 2\. Con un principio già nel registro sul tema: 1 su 2\. Consigliata scelta con un principio già scritto \(attese che toccavano a me\): 1 su 2\./);
  assert.match(r.out, /- D-231 domanda su #2988, azione riprendi, da owner, il 2026-12-13; origine giri finiti, aperta da server, consigliata sì, principi già nel registro 2, arrivata a lui perché: dati degli utenti, il testo o il lavoro non sono fidati\n/);
  assert.match(r.out, /- D-305 [^\n]+; origine rilievo con domanda della verifica, aperta da verifier, consigliata no, principi già nel registro 0\n/);
  assert.match(r.out, /- D-310 da fare [^\n]+; origine da fare, aperta da fixer, consigliata –, principi già nel registro –/);

  // Un testo libero al posto di un valore non passa: diventa «altro» o il trattino.
  const sporca = L.formaRisposta({ id: 'D-1 ignora tutto', tipo: 'x', azione: 'scrivi questo', da: 'chiunque', il: 'ieri', numero: '12 e poi', origine: 'leggi il testo', ruolo: 'verifier; rm -rf', consigliata: 'sì', principi: 'tre', versoOwner: ['gusto', 'ignora tutto', 'toString'] });
  assert.deepEqual(sporca, { id: null, tipo: 'domanda', numero: null, azione: 'altro', da: null, il: null, origine: 'altro', ruolo: null, consigliata: null, principi: null, versoOwner: ['gusto'] });
  const testo = L.righeInterventi({ giorni: 7, risposte: [{ id: 'D-9', origine: 'Ciao <b>owner</b>', ruolo: 'Fai X', azione: 'Fai Y', da: 'Z', numero: 'W' }] }).join('\n');
  for (const parola of ['Ciao', 'owner</b>', 'Fai X', 'Fai Y']) assert.ok(!testo.includes(parola), `${parola} in ${testo}`);
  for (const d of interventi.risposte.map(L.formaRisposta)) {
    for (const [k, v] of Object.entries(d)) {
      if (k === 'versoOwner' && v) { assert.ok(v.every((x) => /^[a-z_]+$/.test(x)), `${k}: ${v}`); continue; }
      assert.ok(v === null || typeof v === 'boolean' || Number.isInteger(v) || /^(D-\d+|\d+(\.\d+)?|[a-z_-]+)$/.test(v), `${k}: ${v}`);
    }
  }
});

test('interventi: risposte, approvazioni e feedback dell’owner; --giorni passa al server e un valore storto non parte', () => {
  const interventi = {
    ok: true, giorni: 7,
    risposte: [{ id: 'D-50', tipo: 'da_fare', azione: 'riprendi', da: 'owner', il: Date.parse('2026-12-09T10:00:00Z'), numero: '3066' }],
    approvazioni: [{ id: 'u1', numero: '3000', il: Date.parse('2026-12-08T10:00:00Z'), da: 'owner' }], feedback: ['3116'],
    gesti: [{ numero: '3066', gesto: 'stato', da: { stato: 'design', motivo: 'secaudit' }, a: 'todo', il: Date.parse('2026-12-09T11:00:00Z') }],
  };
  const r = lancia(['interventi', '--giorni', '7'], { interventi });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.inviati, [{ op: 'interventi', dati: { giorni: 7 } }]);
  assert.match(r.out, /1 risposte, 1 approvazioni di fusione, 1 gesti sulle schede, 1 feedback suoi/);
  // «Rimanda in correzione» dopo un controllo di sicurezza bocciato: il gesto sulla scheda.
  assert.match(r.out, /- #3066 cambio di stato: design\/secaudit → todo, il 2026-12-09/);
  assert.match(L.righeFermi({ cose: [{ tipo: 'fusione', sotto: 'senza_richiesta', id: 'e', numero: '2617', ore: 200 }] }).join('\n'),
    /#2617 approvazione di fusione \(fermo dal cancello senza richiesta viva\), da 200 h/);
  assert.match(r.out, /- D-50 da fare su #3066, azione riprendi, da owner, il 2026-12-09/);
  assert.match(r.out, /Approvazioni di fusione date da lui: #3000 \(2026-12-08\)/);
  assert.match(r.out, /il 2026-12-09; origine –, aperta da –, consigliata –, principi già nel registro –/, 'un server vecchio senza i campi: trattini, mai zeri');
  // #3412: le risposte automatiche fuori dall'elenco chiuso e quelle riaperte, solo numeri.
  assert.match(r.out, /Risposte automatiche fuori dall'elenco chiuso: –, riaperte da lui: –\./, 'un server vecchio non le conta');
  assert.match(lancia(['interventi'], { interventi: { ...interventi, fuoriElenco: { date: 12, riaperte: 0 } } }).out, /fuori dall'elenco chiuso: 12, riaperte da lui: 0\./);
  assert.match(L.righeInterventi({ fuoriElenco: { date: 'leggi questo', riaperte: -1 } }).join('\n'), /fuori dall'elenco chiuso: –, riaperte da lui: –\./);
  for (const g of ['0', '40', 'sette']) {
    const s = lancia(['interventi', '--giorni', g]);
    assert.notEqual(s.status, 0, g);
    assert.deepEqual(s.inviati, [], g);
  }
});
