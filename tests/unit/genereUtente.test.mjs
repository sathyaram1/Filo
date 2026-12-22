// #1593 (D-65) — il genere di chi usa Filo si capisce da come parla di sé e si ricorda in Memoria; finché non si sa, i
// testi di Filo non lo chiedono. Qui: la regola arriva a ogni modello che si rivolge all'utente, il creatore di lezioni
// sa impararlo, e nessun testo fisso di Filo (ogni sorgente, pagina e documento) ha «-o/-a» rivolti all'utente.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { sorgenteHome } from '../helpers/home.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'onboarding.js'));
require(join(ROOT, 'src', 'shared', 'wallet.js'));
require(join(ROOT, 'src', 'shared', 'filoTrattoVivo.js'));
require(join(ROOT, 'src', 'shared', 'filoCompattazione.js'));
const C = globalThis.SN_CONST;
const P = C.PROMPTS;
const O = globalThis.SN_ONBOARDING;
const W = globalThis.SN_WALLET;

// La regola sola per ogni testo fisso rivolto all'utente (#1593, #2817): il saluto («il benvenuto» è il nome, non lui),
// un aggettivo che apre la frase, il tu con un participio o un aggettivo («sei entrato», «eri arrivato», «sei libero»),
// «essere/restare» dopo un verbo al tu («non vuoi essere profilato»: con un altro soggetto, «può essere salvato», è
// passivo e non parla dell'utente), «essere» senza soggetto dopo «dopo/prima di/senza/per» («dopo essere passato»;
// le frasi dove il soggetto è un'altra cosa stanno in ALTRO_SOGGETTO), i participi dell'accesso dopo «restare/essere»
// senza un soggetto davanti («il sito resta connesso» non è l'utente) e dopo un «resta» che apre la frase, «come appena
// arrivato», «da loggato».
const AGG = 'pront|sicur|stanc|liber|sol|brav|pien|conness|accolt|entrat|arrivat';
const ACCESSO = String.raw`(?:entrat|uscit|conness|loggat|sloggat|collegat|tornat|arrivat)[oa]\b`;
const NON_AGG = String.raw`(?!(?:sott|sopr|dentr|tant|quant|molt|tutt|soltant|spess|ancor|quest|quell|cert|cos)[oa]\b)`;
const PARTICIPIO = String.raw`${NON_AGG}(?:[a-zàèéìòù]+(?:at|it|ut|tt|ss|st|rs|rt|nt|s)|${AGG})[oa]\b`;
const INTANTO = String.raw`(?:(?:già|non|ancora|appena|più|sempre|davvero|stat[oa])\s+)?`;
const GENERATE = new RegExp([
  String.raw`(?<!\b(?:[Ii]l|[Dd]i|[Dd]el|[Aa]l|[Uu]n)\s)\b(?:[Bb]envenut|[Bb]entornat|[Bb]entrovat)[oa]\b(?![:_/-]\w)`,
  String.raw`(?:^|[.!?]\s+)(?:Pront|Sicur|Stanc|Entrat|Arrivat|Accolt|Conness)[oa](?=\s*[?!,]|\s+(?:a|ad|per|di)\b)`,
  String.raw`\b(?:[Ss]ei|[Ee]ri|[Ss]arai|[Ss]aresti|[Rr]esti|[Rr]imani|[Rr]estavi)\s+${INTANTO}${PARTICIPIO}`,
  String.raw`\b(?:[Vv]uoi|[Pp]uoi|[Dd]evi|[Pp]otresti|[Dd]ovresti|[Vv]orresti|[Pp]referisci|[Rr]ischi|[Ee]viti|[Ss]metti|[Ss]peri|[Tt]emi|[Aa]ccetti|[Ss]cegli)\s+(?:di\s+)?(?:non\s+)?(?:più\s+)?(?:essere|esser|restare|rimanere|stare|sentirti)\s+${INTANTO}${PARTICIPIO}`,
  String.raw`\b(?:[Dd]opo|[Pp]rima\s+di|[Ss]enza|[Pp]er)\s+(?:non\s+)?(?:essere|esser|esserti|esserci|restare|rimanere)\s+${INTANTO}${PARTICIPIO}`,
  String.raw`(?<!\b(?:Google|sito|siti|servizio|account|che)\s)\b(?:[Rr]estare|[Ee]ssere)\s+${ACCESSO}`,
  String.raw`(?:^|[.!?:;«(]\s*)(?:[Nn]on\s+)?[Rr]esta\s+${ACCESSO}`,
  String.raw`\bcome\s+appena\s+${ACCESSO}`,
  String.raw`\bda\s+(?:loggat|sloggat)[oa]\b`,
].join('|'));

test('la regola sul genere arriva alla chat (in fondo al CONTESTO), alle chat delle pagine e al messaggio della home', () => {
  assert.match(C.GENERE_UTENTE, /sono stanca/);
  assert.match(C.GENERE_UTENTE, /ti do il benvenuto/);
  assert.match(C.GENERE_UTENTE, /memoria/);
  const regola = C.GENERE_UTENTE.trimEnd();
  assert.ok(globalThis.SN_TRATTO_VIVO.parteUtente([{ testo: 'MEMORIA:\n(vuota)' }]).includes(regola), 'la chat non riceve la regola');
  assert.ok(P.explain({ selection: 'x', sentence: 'x' }).includes(regola), '«Spiega» non riceve la regola');
  const home = P.filoDashboard({ profilo: '', preferenze: '', espansioni: '', lezioni: '', stato: '', notifiche: '', appunti: '', salvati: '', ultimoMessaggio: '', tabAperte: 0 });
  assert.ok(home.includes(C.GENERE_UTENTE), 'il messaggio della home non riceve la regola');
});

// #1565: non c'è più un creatore di lezioni dopo il turno; il genere lo scrive la chat con memoria(scrivi), e la
// compattazione fa da rete. Che una riga tolta non torni da sola lo tiene il codice (azioni/memoria.js, somigliaATolta).
test('chi scrive la memoria sa imparare il genere da una parola dell\'utente, e una riga tolta non la riscrive da solo', () => {
  assert.match(P.filoChatRicorda(), /il genere quando parla di sé con una parola che lo mostra[^\n]*memoria\(scrivi\)/);
  assert.match(globalThis.SN_FILO_COMPATTAZIONE.ISTRUZIONI, /il genere con cui parla di sé quando lo mostra con una parola sua/);
  const azioni = readFileSync(join(ROOT, 'src', 'main', 'services', 'azioni', 'memoria.js'), 'utf8');
  assert.match(azioni, /!confirmed && !accoglienza && await FiloMem\.somigliaATolta\(l\.testo\)/);
});

test('i testi fissi di benvenuto non danno un genere all\'utente', () => {
  const testi = {
    WELCOME_MESSAGE: O.WELCOME_MESSAGE,
    RESUME_NOTE: O.RESUME_NOTE,
    RESUME_REPLY: O.RESUME_REPLY,
    CLOSING_MESSAGE: O.CLOSING_MESSAGE,
    'entrata con crediti': W.entryNoticeText({ credits: 5000 }),
    'entrata senza numero': W.entryNoticeText({}),
  };
  for (const [nome, t] of Object.entries(testi)) {
    assert.ok(t && t.length > 5, `${nome} vuoto`);
    assert.doesNotMatch(t, GENERATE, `${nome}: «${t}»`);
  }
  // Il titolo dell'avviso d'ingresso con un invito, nella home.
  const home = sorgenteHome();
  const titoli = [...home.matchAll(/title:\s*entrato\s*\?\s*'([^']+)'/g)].map((m) => m[1]);
  assert.equal(titoli.length, 1);
  assert.doesNotMatch(titoli[0], GENERATE);
});

test('la bacheca non dà un genere a chi ha fatto l\'accesso (#2778)', () => {
  const bacheca = ['board.js', 'board.html'].map((f) => readFileSync(join(ROOT, 'src', 'pages', 'board', f), 'utf8')).join('\n');
  const testi = [...bacheca.matchAll(/'((?:[^'\\\n]|\\.)*)'|"([^"\n]*)"|>([^<>\n]+)</g)].map((m) => m[1] ?? m[2] ?? m[3]);
  assert.ok(testi.some((t) => /vota i miglioramenti qui sotto/.test(t)), 'il messaggio dopo l\'accesso non c\'è più');
  for (const t of testi) assert.doesNotMatch(t, GENERATE, `«${t}»`);
});

// Fra «» scrive l'utente: lì il genere è il suo.
const senzaCitate = (t) => String(t || '').replace(/«[^»]*»/g, '«»');

// Frasi rivolte al modello, o che l'utente rivolge a Filo: il genere lì è quello di Filo. Ognuna deve esistere ancora.
const A_FILO = {
  'src/shared/chatErrors.js': ['da dove ti sei interrotto'],
  'src/content/popup.js': ['da dove ti sei interrotto'],
  'src/content/sidebar.js': ['da dove ti eri fermato'],
  'src/pages/dashboard/dashboard.js': ['da dove ti eri fermato'],
  'src/shared/promptsAiuto.js': ['anche se non sei sicuro'],
  'src/shared/promptsCorrettore.js': ['o non ne sei sicuro', 'solo se sei sicuro'],
};
// Frasi passive dove chi «è» qualcosa non è l'utente, valide in ogni testo. Ognuna deve esistere ancora.
const ALTRO_SOGGETTO = [
  'troppo lungo per essere salvato', 'serve per non essere più segnata', 'Sta per essere pubblicato',
  'interruttore per restare solo su quelli', 'prima di essere corretto, e', 'scritta per essere letta da chiunque',
  'per essere fermato più avanti', 'il problema passa sotto gli occhi senza essere visto',
  'solo dopo essere stato risolto',
];
const senzaAltroSoggetto = (t) => ALTRO_SOGGETTO.reduce((x, frase) => x.split(frase).join(' '), t);
// Le parole con cui l'utente chiede una cosa a Filo, riconosciute in ogni genere: sono sue, come fra «».
const PAROLE_DELL_UTENTE = /^(?:non )?resta(?:re)? conness[oa](?: su| qui)?$/;

// Ogni testo fisso dei sorgenti: le stringhe dei .js (una somma di pezzi letta intera, perché una frase spezzata su due
// righe resta una frase), il testo e gli attributi degli .html, le righe dei documenti, i paragrafi delle guide che
// accompagnano l'installazione (build/*.txt, una frase va a capo a metà).
function testiDeiSorgenti() {
  const file = [];
  const giu = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'vendor') giu(p); } else file.push(p);
    }
  };
  giu(join(ROOT, 'src'));
  giu(join(ROOT, 'transparency'));
  giu(join(ROOT, 'build'));
  const out = [];
  const daJs = (rel, sorgente, riga0 = 0) => {
    const sf = ts.createSourceFile(rel, sorgente, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
    const dove = (n) => `${rel}:${riga0 + sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
    const testo = (n) => (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) ? n.text
      : ts.isTemplateExpression(n) ? [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(' ') : null);
    const somma = (n) => (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken);
    const pezzi = (n) => (somma(n) ? [...pezzi(n.left), ...pezzi(n.right)] : ts.isParenthesizedExpression(n) && somma(n.expression) ? pezzi(n.expression) : [n]);
    const visita = (n) => {
      const parti = somma(n) ? pezzi(n) : [n];
      if (parti.some((x) => testo(x) != null)) {
        out.push([dove(n), rel, parti.map((x) => testo(x) ?? ' ').join('')]);
        for (const x of parti) {
          if (testo(x) == null) visita(x);
          else if (ts.isTemplateExpression(x)) for (const s of x.templateSpans) visita(s.expression);
        }
        return;
      }
      ts.forEachChild(n, visita);
    };
    visita(sf);
  };
  for (const p of file) {
    const rel = relative(ROOT, p).split('\\').join('/');
    const s = readFileSync(p, 'utf8');
    if (p.endsWith('.js')) daJs(rel, s);
    else if (p.endsWith('.html')) {
      const h = s.replace(/<!--[\s\S]*?-->/g, ' ');
      for (const m of h.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) daJs(rel, m[1], h.slice(0, m.index).split('\n').length - 1);
      const corpo = h.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ');
      for (const m of corpo.matchAll(/>([^<>]+)</g)) out.push([rel, rel, m[1]]);
      for (const m of corpo.matchAll(/\s[\w-]+="([^"]*)"/g)) out.push([rel, rel, m[1]]);
    } else if (p.endsWith('.md')) {
      s.split('\n').forEach((t, i) => out.push([`${rel}:${i + 1}`, rel, t]));
    } else if (p.endsWith('.txt')) {
      let riga = 1;
      for (const par of s.split(/\n[ \t]*\n/)) {
        out.push([`${rel}:${riga + (par.match(/^\s*\n/) || [''])[0].split('\n').length - 1}`, rel, par.replace(/\s+/g, ' ').trim()]);
        riga += par.split('\n').length + 1;
      }
    } else if (p.endsWith('.json')) {
      const tutte = (x) => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(tutte) : []);
      for (const t of tutte(JSON.parse(s))) out.push([rel, rel, t]);
    }
  }
  return out;
}

const DAI_SORGENTI = testiDeiSorgenti();

test('nessun testo fisso di Filo dà un genere all\'utente (#2817)', () => {
  for (const f of ['i18n.js', 'preferences.js', 'cambi.js', 'menuLinguetta.js', 'disposizioneIcone.js', 'capabilities.js']) {
    require(join(ROOT, 'src', 'shared', f));
  }
  const testi = [];
  const metti = (dove, t) => { if (typeof t === 'string') testi.push([dove, senzaAltroSoggetto(senzaCitate(t))]); };
  for (const [k, t] of Object.entries(globalThis.SN_I18N.STRINGS)) metti(`i18n ${k}`, t);
  for (const [k, x] of Object.entries(globalThis.SN_CAMBI.VOCI)) metti(`cambi ${k}`, x && x.nome);
  for (const s of globalThis.SN_PREF.PREF_SETTERS) { metti(`preferenza ${s.keys[0]}`, s.aiuto); metti(`preferenza ${s.keys[0]}`, s.risk); }
  for (const [k, x] of Object.entries(globalThis.SN_DISPOSIZIONE_ICONE.VERBI)) { metti(`verbo ${k}`, x.nome); metti(`verbo ${k}`, x.verbo); }
  for (const c of globalThis.SN_CAPABILITIES.all()) for (const p of ['title', 'desc', 'invoke', 'doesNot']) metti(`capacità ${c.id}`, c[p]);
  for (const fidato of [true, false]) {
    for (const g of globalThis.SN_MENU_LINGUETTA.voci({ id: 1, connesso: { fidato } })) {
      for (const v of Array.isArray(g) ? g : [g]) metti('menu della scheda', v && v.label);
    }
  }
  for (const [dove, rel, t] of DAI_SORGENTI) {
    if (!PAROLE_DELL_UTENTE.test(t)) metti(dove, (A_FILO[rel] || []).reduce((x, frase) => x.split(frase).join(' '), t));
  }
  const P = globalThis.SN_PREF;
  for (const k of ['siti_fidati_cookie', 'siti_con_accesso']) {
    const b = P.buildPreferencePartial(k, 'aggiungi esempio.it');
    metti(`preferenza ${k}`, b.label);
  }
  const sbagliati = testi.flatMap(([d, t]) => [...t.matchAll(new RegExp(GENERATE, 'g'))].map((m) => `${d}: «${m[0].trim()}»`));
  assert.deepEqual(sbagliati, []);
});

test('la sentinella del genere legge ogni sorgente, pagina e documento, e riconosce le forme che deve fermare', () => {
  assert.ok(DAI_SORGENTI.length > 50000, `letti solo ${DAI_SORGENTI.length} testi`);
  const letti = (rel, pezzo) => DAI_SORGENTI.some(([, r, t]) => r === rel && t.includes(pezzo));
  // Le due frasi di #2817.2 erano fuori dalla lettura: la riga della home in chat e la descrizione del cookie Automatico.
  assert.ok(letti('src/pages/dashboard/dashboard.turno.js', 'Leggo le tue impostazioni'), 'la home');
  assert.ok(letti('src/shared/i18n.js', 'chiede ai siti di non profilarti e carica i video YouTube'), 'una frase spezzata fra due pezzi');
  assert.ok(letti('src/pages/security/security.html', 'Categorie bloccate'), 'il testo di una pagina .html');
  assert.ok(letti('transparency/privacy.md', 'Filo'), 'un documento');
  assert.ok(DAI_SORGENTI.some(([, r]) => r.startsWith('src/main/')) && DAI_SORGENTI.some(([, r]) => r.startsWith('src/content/')));
  for (const [rel, frasi] of Object.entries(A_FILO)) {
    for (const f of frasi) assert.ok(letti(rel, f), `${rel}: «${f}» non c'è più, toglila da A_FILO`);
  }
  for (const f of ALTRO_SOGGETTO) assert.ok(DAI_SORGENTI.some(([, , t]) => t.includes(f)), `«${f}» non c'è più, toglila da ALTRO_SOGGETTO`);
  assert.ok(letti('build/Se-Filo-non-si-apre-Linux.txt', 'tieni quel file in una cartella tua (la home, o una cartella Applicazioni'),
    'la guida per Linux, letta per paragrafi');
  assert.ok(letti('build/Se Filo non si apre.txt', 'Apri comunque'), 'la guida per Mac');
  for (const t of ['Siti dove sei entrato', 'In questa tab non sarai loggato.', 'Resti connesso a x.', 'Vuoi restare connesso?',
    'sei passato a un\'altra conversazione', 'una pagina che vedi solo da loggato', 'non sa dirti se sei libero',
    'sa fin dove eri arrivato', 'Bentornato!', 'Pronto a cominciare?', 'dice ai siti che non vuoi essere profilato',
    'Leggo come sei impostato…', 'se te ne sei già occupato', 'così non resti bloccato', 'quando sei raggruppato per tag',
    'puoi sentirti sicura', 'sei stata brava', 'eri rimasto lì', 'Resta connesso qui', 'anche se ci sei appena tornato',
    'non ti tratta più come appena arrivato', 'solo dopo essere passato a un\'altra scheda', 'navighi senza essere tracciato',
    'per non essere profilato', 'prima di essere entrata', 'dopo esserti collegato', 'una cartella che ti sei fatto']) {
    assert.match(t, GENERATE, t);
  }
  for (const t of ['il file può essere salvato', 'deve essere spento', 'sei mesi fa', 'sei sotto il limite', 'sei in pausa',
    'il sito resta connesso', 'Google nelle schede resta collegato', 'l\'elenco mostra il sito che resta connesso',
    '[resta connesso] «no» non salvati', 'ti do il benvenuto', 'benvenuto:testo-di-altri', 'Pronto: aspetta il PC',
    'Arrivata dopo troppi salti', 'come appena detto', 'dopo essere usciti tutti e due', 'per essere sicuri che']) {
    assert.doesNotMatch(t, GENERATE, t);
  }
});

test('la funzione ha un nome senza genere e la richiesta di prima vale ancora, anche al femminile (#2802)', () => {
  const P = globalThis.SN_PREF;
  const voci = (k) => (P.buildPreferencePartial(k, 'aggiungi esempio.it').elenco || {});
  for (const k of ['tieni l\'accesso su', 'resta connesso su', 'resta connessa su', 'siti connessi']) {
    assert.equal(voci(k).percorso, 'security.cookies.trustedSites', k);
    assert.deepEqual(voci(k).voci, ['esempio.it'], k);
  }
  for (const k of ['non tenere l\'accesso', 'non restare connesso', 'non restare connessa']) {
    assert.equal((P.buildPreferencePartial(k, 'togli esempio.it').elenco || {}).percorso, 'security.cookies.trustedSites', k);
  }
  assert.equal((P.buildPreferencePartial('siti dove sono entrata', 'togli esempio.it').elenco || {}).percorso, 'security.cookies.loggedSites');
  const etichette = [true, false].map((fidato) => globalThis.SN_MENU_LINGUETTA.voci({ id: 1, connesso: { fidato } })
    .flat().map((v) => v && v.label).filter((l) => /accesso/i.test(l || '')));
  assert.deepEqual(etichette, [['Non tenere l\'accesso'], ['Tieni l\'accesso qui']]);
  assert.ok(globalThis.SN_DISPOSIZIONE_ICONE.VERBI.stayLogged.parole.includes('resta connesso'));
});
