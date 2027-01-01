// Il perimetro delle uscite (#533): il non dichiarato non parte da sé anche se il modello lo chiede, una lettura in
// più non cambia il perimetro, il sì vale per un compito solo; sentinelle su strumenti, famiglie e dati dell'utente.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const loader = readFileSync(join(ROOT, 'src/main/services/loader.js'), 'utf8');
for (const m of loader.matchAll(/require\(path\.join\(SHARED, '([^']+)'\)\)/g)) {
  try { require(join(ROOT, 'src/shared', m[1])); } catch (_) { /* un modulo che vuole il main: non serve qui */ }
}
const P = globalThis.SN_PERIMETRO;
const A = globalThis.SN_AUTONOMIA;
const T = globalThis.SN_ACTION_TOOLS;
const PAGINA = { classe: 5, campo: 'web', chiave: 'web:pagina', motivo: 'ho letto una pagina web' };

function letto(uscite) {
  const c = P.nuovo({ chatId: 'c1', richiesta: 'metti la sveglia prima dell\'esame di fisica' });
  if (uscite) assert.equal(P.dichiara(c, uscite).ok, true);
  P.contamina(c, PAGINA);
  return c;
}

test('uno strumento non dichiarato non parte da sé anche se il modello lo chiede, a ogni livello', () => {
  const c = letto(['promemoria']);
  assert.equal(P.verdetto(c, 'SVEGLIA').dentro, true, 'la sveglia era dichiarata');
  for (const tipo of ['SALVA_LEZIONE', 'NAVIGA', 'INVIA_FEEDBACK', 'ESEGUI_COMANDO', 'CLICCA']) {
    assert.equal(P.verdetto(c, tipo).dentro, false, `${tipo} non era dichiarato`);
  }
  for (const livello of ['conservativo', 'default', 'automatico', 'yolo']) {
    for (const costo of [0, 1, 2, 3]) {
      const r = A.decide({ livello, stato: 'contaminato', costo, dentroPerimetro: false });
      assert.notEqual(r, 'si', `${livello}, costo ${costo}: fuori perimetro partiva da solo`);
    }
    assert.equal(A.decide({ livello, stato: 'contaminato', costo: 4, dentroPerimetro: false }), 'no', `${livello}: il costo 4 dopo una lettura è no`);
  }
  // Senza perimetro, lo stesso costo 1 dopo una lettura a Normale partiva: è questo che il perimetro chiude.
  assert.equal(A.decide({ livello: 'default', stato: 'contaminato', costo: 1, dentroPerimetro: true }), 'si');
  assert.equal(A.decide({ livello: 'default', stato: 'contaminato', costo: 1, dentroPerimetro: false }), 'chiede');
  assert.equal(A.decide({ livello: 'default', stato: 'contaminato', costo: 1, dentroPerimetro: false, origine: 'automazione' }), 'propone');
});

test('chi non dichiara e poi legge resta con la sola chat; leggere resta libero', () => {
  const c = letto(null);
  assert.deepEqual(c.perimetro, []);
  for (const tipo of T.NAMES) {
    const k = P.classeDi(tipo);
    assert.equal(P.verdetto(c, tipo).dentro, k.classe !== 'uscita', `${tipo} (${k.classe})`);
  }
  for (const tipo of ['CERCA_WEB', 'LEGGI_PAGINA', 'LEGGI_DOCUMENTO', 'ELEMENTI_PAGINA', 'LEGGI_MEMORIA']) {
    assert.equal(P.verdetto(c, tipo).dentro, true, `${tipo} è una lettura`);
  }
  // Proporre resta nel perimetro: conta il costo di QUESTA azione, che il registro dà, non lo strumento.
  const L = globalThis.SN_ACTION_LEVELS;
  assert.equal(P.verdetto(c, 'APRI_FILE', { costo: L.costoFor({ type: 'APRI_FILE', percorso: '/x.pdf' }) }).dentro, true);
  assert.equal(P.verdetto(c, 'CLICCA', { costo: L.costoFor({ type: 'CLICCA', _bersaglio: { costo: 3 } }) }).dentro, false);
  // #3783 — un pulsante che le regole della pagina non riconoscono: dopo una lettura, senza «scheda» dichiarata, è fuori.
  const giudizio = globalThis.SN_AGIRE_PAGINA.classifica({ tag: 'button', testo: 'Freischalten', url: 'https://portale.example/' });
  const ignoto = { costo: L.costoFor({ type: 'CLICCA', _bersaglio: giudizio }) };
  assert.equal(P.verdetto(c, 'CLICCA', ignoto).dentro, false, 'un pulsante non riconosciuto partiva da sé');
  assert.equal(P.verdetto(letto(['scheda']), 'CLICCA', ignoto).dentro, true);
  assert.equal(P.verdetto(c, 'SCRIVI_NELLA_PAGINA', { costo: L.costoFor({ type: 'SCRIVI_NELLA_PAGINA', testo: 'x', _exfil: true }) }).dentro, false,
    'un testo con un tuo dato dentro non è una proposta');
});

test('cercare immagini per lo sfondo o il carosello è un\'uscita e resta nel registro; cercarle e mostrarle è una lettura', () => {
  const { uscitaFatta } = require(join(ROOT, 'src/main/services/perimetroCompiti.js'));
  const cerca = (sfondo) => ({ type: 'IMMAGINI_WEB', query: 'lake', ...(sfondo == null ? {} : { sfondo }) });
  for (const sfondo of ['metti', 'carosello', true]) {
    const c = letto(null);
    const v = P.verdetto(c, cerca(sfondo), { costo: 1 });
    assert.equal(v.dentro, false, `sfondo ${sfondo}: partiva da sé dopo una lettura`);
    assert.equal(v.famiglia, 'impostazioni');
    assert.equal(P.verdetto(letto(['impostazioni']), cerca(sfondo), { costo: 1 }).dentro, true, 'chi l\'ha chiesto non riceve il riquadro');
    uscitaFatta(c, cerca(sfondo));
    assert.equal(P.riassunto(c).fatte, 1);
  }
  for (const sfondo of [null, '', 'alternative']) {
    const c = letto(null);
    assert.equal(P.verdetto(c, cerca(sfondo)).dentro, true, `sfondo ${sfondo}: non cambia niente`);
    uscitaFatta(c, cerca(sfondo));
    assert.equal(P.riassunto(c).fatte, 0);
  }
});

test('prima della prima lettura il perimetro non morde: l\'unica autorità è l\'utente', () => {
  const c = P.nuovo({});
  for (const tipo of ['SALVA_LEZIONE', 'NAVIGA', 'ESEGUI_COMANDO']) assert.equal(P.verdetto(c, tipo).dentro, true);
});

test('una lettura in più non cambia il perimetro, e dopo la prima non si dichiara più', () => {
  const c = letto(['promemoria']);
  P.lettura(c, { classe: 5, chiave: 'web:ricerca', motivo: 'ho cercato sul web' });
  P.contamina(c, { classe: 5, chiave: 'web:ricerca', motivo: 'ho cercato sul web' });
  P.contamina(c, { classe: 4, chiave: 'file:x', motivo: 'ho letto un documento' });
  assert.deepEqual(c.perimetro, ['promemoria']);
  const tardi = P.dichiara(c, ['memoria', 'scheda']);
  assert.equal(tardi.ok, false);
  assert.equal(tardi.motivo, 'tardiva');
  assert.deepEqual(c.perimetro, ['promemoria']);
  assert.equal(P.verdetto(c, 'SALVA_LEZIONE').dentro, false);
});

test('il sì dell\'utente allarga una famiglia sola, per un compito solo', () => {
  const c = letto(['promemoria']);
  assert.equal(P.allarga(c, 'memoria').ok, true);
  assert.equal(P.verdetto(c, 'SALVA_LEZIONE').dentro, true);
  assert.equal(P.verdetto(c, 'NAVIGA').dentro, false, 'allargare la memoria non apre le schede');
  const dopo = P.erede(c, { richiesta: 'ok grazie' });
  // Che il testo letto sia ancora davanti al modello lo dicono le fonti della chat: qui lo sono.
  P.contamina(dopo, PAGINA);
  assert.equal(P.dichiara(dopo, ['memoria']).ok, false, 'il messaggio dopo non dichiara più');
  assert.deepEqual(dopo.perimetro, ['promemoria'], 'si eredita quello che la richiesta di partenza aveva dichiarato');
  assert.equal(P.verdetto(dopo, 'SALVA_LEZIONE').dentro, false, 'il sì valeva per quella richiesta');
  const altro = letto(['promemoria']);
  assert.equal(P.verdetto(altro, 'SALVA_LEZIONE').dentro, false, 'né per un\'altra conversazione');
  assert.equal(P.allarga(c, 'inventata').ok, false);
});

test('dopo un tratto compattato, senza più fonti lette, il messaggio dopo ha di nuovo le mani libere', () => {
  const dopo = P.erede(letto(['promemoria']), { richiesta: 'metti un promemoria' });
  assert.equal(dopo.contaminato, false);
  assert.equal(P.verdetto(dopo, 'SALVA_LEZIONE').dentro, true);
  assert.equal(P.dichiara(dopo, ['memoria']).ok, true);
});

test('dopo un compito pulito il messaggio dopo nasce pulito e può dichiarare', () => {
  const pulito = P.nuovo({ chatId: 'c2' });
  const dopo = P.erede(pulito, { richiesta: 'leggi questa pagina' });
  assert.equal(dopo.contaminato, false);
  assert.equal(P.dichiara(dopo, ['scheda', 'boh']).ok, true);
  assert.deepEqual(dopo.perimetro, ['scheda']);
});

test('il riassunto dice cosa poteva fare, cosa ha letto, cosa ha chiesto e cosa non ha fatto', () => {
  const c = letto(['promemoria']);
  P.azione(c, { type: 'SVEGLIA', famiglia: 'promemoria', esito: 'fatta' });
  P.azione(c, { type: 'NAVIGA', famiglia: 'scheda', esito: 'chiesta' });
  P.azione(c, { type: 'CANCELLA_MEMORIA', famiglia: 'memoria', esito: 'no' });
  const r = P.riassunto(c);
  assert.deepEqual(r.perimetro, ['promemoria']);
  assert.equal(r.dichiarato, true);
  assert.deepEqual(r.letto, ['ho letto una pagina web']);
  assert.deepEqual(r.chieste, ['scheda']);
  assert.deepEqual(r.fermate, ['memoria']);
  assert.equal(r.fatte, 1);
  assert.match(P.frasePerche(c, 'scheda'), /non prevedeva di aprire, chiudere o usare schede e pagine.*ho letto una pagina web/);
});

test('sentinella: ogni strumento della chat è una lettura, del motore o un\'uscita di una famiglia dichiarabile', () => {
  for (const tipo of T.NAMES) {
    const k = P.classeDi(tipo);
    if (k.classe === 'uscita') assert.ok(P.DICHIARABILI.includes(k.famiglia), `${tipo}: famiglia ${k.famiglia} non dichiarabile`);
  }
  for (const s of T.NOMI_STRUMENTI) assert.ok(P.DICHIARABILI.includes(s), `lo strumento ${s} non ha la sua frase in FAMIGLIE`);
  assert.equal(P.classeDi('UN_POTERE_NUOVO').classe, 'uscita');
  assert.equal(P.DICHIARABILI.includes(P.classeDi('UN_POTERE_NUOVO').famiglia), false, 'un potere fuori dagli strumenti non entra per dimenticanza');
  const dich = T.definitions().find((d) => d.function.name === 'filo_su_di_se');
  assert.deepEqual(dich.function.parameters.properties.uscite.items.enum, P.DICHIARABILI.slice());
  assert.equal(T.toolCallsToActions([{ name: 'filo_su_di_se', arguments: '{"azione":"dichiara","uscite":["promemoria"]}' }])[0].type, P.DICHIARA);
  assert.equal(globalThis.SN_ACTION_LEVELS.costoFor({ type: P.DICHIARA }), 0);
});

test('i dati dell\'utente che la porta delle uscite riconosce sono quelli delle sezioni davanti al modello', () => {
  const TV = globalThis.SN_TRATTO_VIVO;
  const sezioni = TV.sezioniUtente({
    profilo: 'PROFILO UTENTE:\nIBAN IT60X0542811101000000123456', filo: 'ieri: codice fiscale RSSMRA85T10A562S',
    stile: 'scrivimi come a Giulia', files: '- [n1] Bolletta: 812,40 euro',
    statoSezioni: [{ chiave: 'TAB', testo: 'titolo di un sito', daFuori: [{ testi: ['titolo di un sito'], fonte: 'dalle schede' }] }],
  });
  const dati = TV.datiDellUtente(sezioni);
  for (const x of ['IT60X0542811101000000123456', 'RSSMRA85T10A562S', 'Giulia', '812,40']) assert.ok(dati.includes(x), x);
  assert.ok(!dati.includes('titolo di un sito'), 'il testo dei siti non è un dato dell\'utente');
  const porta = readFileSync(join(ROOT, 'src/main/services/porteUscita.js'), 'utf8');
  assert.match(porta, /datiDellUtente\(TV\.sezioniUtente\(ingressi\)\)/, 'il corpus delle uscite nasce dalle stesse sezioni del CONTESTO');
});

test('sentinella: il corpus delle uscite passa alle sezioni ogni ingresso che porta un dato dell\'utente, nessuno escluso', () => {
  const TV = globalThis.SN_TRATTO_VIVO;
  // Ogni ingresso di sezioniUtente con un segno suo: quelli il cui segno finisce nei `dati` sono gli ingressi coi dati.
  const segno = (k) => `SEGNO${k.toUpperCase()}X`;
  const stringhe = ['sistema', 'capacita', 'stile', 'modelName', 'profilo', 'preferenze', 'espansioni', 'stato', 'cambi', 'files', 'filo'];
  const ingressi = Object.fromEntries(stringhe.map((k) => [k, segno(k)]));
  ingressi.statoSezioni = [{ chiave: 'PROVA', testo: segno('statoSezioni') }];
  ingressi.filesList = [{ id: 'n1', title: segno('filesList'), summary: segno('filesList') }];
  const dati = TV.datiDellUtente(TV.sezioniUtente(ingressi));
  const coiDati = Object.keys(ingressi).filter((k) => dati.includes(segno(k)));
  assert.deepEqual([...coiDati].sort(), [...TV.INGRESSI_CON_DATI].sort(), 'INGRESSI_CON_DATI è l\'elenco degli ingressi che le sezioni dichiarano come dati');
  const porta = readFileSync(join(ROOT, 'src/main/services/porteUscita.js'), 'utf8');
  const letterale = porta.match(/const ingressi = \{([^}]*)\};/);
  assert.ok(letterale, 'il corpus delle uscite raccoglie i suoi ingressi in un oggetto solo');
  const chiavi = letterale[1].split(',').map((p) => p.split(':')[0].trim()).filter(Boolean);
  assert.deepEqual([...chiavi].sort(), [...TV.INGRESSI_CON_DATI].sort(), 'il corpus delle uscite passa tutti gli ingressi coi dati, e solo quelli');
});

test('la traccia di un compito dice da quali siti ha letto e cosa ha fatto; i promemoria dicono anche togliere e spostare', () => {
  const c = letto(['promemoria']);
  P.lettura(c, PAGINA, { sito: 'Esami.Example.it' });
  P.lettura(c, PAGINA, { sito: 'esami.example.it' });
  P.azione(c, { type: 'SVEGLIA', famiglia: 'promemoria', esito: 'fatta', cosa: 'Sveglia messa alle 7:00' });
  const r = P.riassunto(c);
  assert.deepEqual(r.siti, ['esami.example.it']);
  assert.deepEqual(r.cose, ['Sveglia messa alle 7:00']);
  assert.equal(r.fatte, 1);
  const etichetta = P.etichetta(P.classeDi('CANCELLA_SVEGLIA').famiglia);
  assert.match(etichetta, /togliere/);
  assert.match(etichetta, /spostare/);
});
