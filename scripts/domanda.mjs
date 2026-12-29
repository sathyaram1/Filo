// domanda.mjs — le domande all'owner (#1149, SPEC-DOMANDE.md §3). Col biglietto delle routine passa dal canale; il resto
// col token admin a ownerDomande, o con la chiave owner-non-fidato a chiaveDomande (#2015), e chi stampa una non fidata
// si sporca. Le azioni di consenso e quelle `bulk:false` non partono da qui: solo dalla finestra di Filo.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { visibile } from './routine-domanda.mjs';
import { absolutizeOutput } from './lib/tools-pin.mjs';
import { CHIAVI, chiaveDallAmbiente, comeCrearla } from './lib/chiave-di-classe.mjs';
import { testoTestataDomande } from './lib/testata-feedback.mjs';
import { formattaPrimaIlManutentore, testoDelloSmistamento } from './lib/domanda-smistamento.mjs';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
require(join(HERE, '..', 'src', 'shared', 'domande.js'));
// Il numero del feedback atteso da `attendi` si legge con la regola delle attese.
require(join(HERE, '..', 'src', 'shared', 'feedbackAttese.js'));
const D = globalThis.SN_DOMANDE;

const INDIRIZZO = 'https://europe-west1-filo-8b9cb.cloudfunctions.net/ownerDomande';
const USO = [
  'Uso: node scripts/domanda.mjs <comando>',
  '  chiedi <file.json | ->                apre una domanda (JSON da file o da stdin): prima la smista un agente',
  '  registro <parole> [--titoli-non-fidati]   cerca fra i principi delle domande chiuse: da guardare prima di chiedere',
  '  mostra D-n                            la domanda intera, con le note per gli agenti',
  '  elenco [--tutte] [--titoli-non-fidati]   le domande aperte, in smistamento e in lavorazione, coi conteggi (--tutte: anche chiuse)',
  '                                        senza --titoli-non-fidati le domande e i principi non fidati escono senza testo,',
  '                                        e la sessione resta pulita; con l\'opzione escono interi, e la sporcano',
  '  elenco --testata [--tutte]            solo numero, stato, priorità e feedback legato: non sporca la sessione',
  '  rispondi D-n [--scelta N] [--testo "…" | --testo -]   --scelta applica l\'opzione N, numerata come in «mostra»;',
  '                                        il testo da solo resta parole e non applica niente',
  '  consiglio D-1 [D-2 …]                 applica l\'opzione consigliata',
  '  archivia D-n | riapri D-n             la toglie senza applicare niente, o la rimette aperta',
  'Senza biglietto delle routine parlano col token admin (FILO_ADMIN_REFRESH_TOKEN) o, da una sede non fidata, con la',
  'chiave owner-non-fidato (FILO_OWNER_NON_FIDATO_KEY): con lei le risposte nascono non fidate, e «chiedi» non parte.',
  '',
  'Col biglietto del compito che gestisce una risposta (la domanda la dice il biglietto):',
  '  mostra                                rilegge la domanda, coi feedback che nomina e il registro',
  '  chiarimento --testo "…" | --testo -   chiede all\'owner un chiarimento: la domanda torna aperta',
  '  note --testo "…" | --testo -          riscrive le note per gli agenti (vuote: le toglie)',
  '  principio --testo "…" | --testo -     la regola generale che la risposta stabilisce',
  '  azione \'{"tipo":…}\' [--testo …]     applica riprendi, priorita, archivia o attendi su un feedback della domanda',
  '  chiudi --testo "…" | --testo - [--principio "…"]   il resoconto per l\'owner: la domanda si chiude',
  '',
  'Col biglietto del compito che gestisce una domanda appena nata (la domanda la dice il biglietto):',
  '  smista mostra                         rilegge la domanda, il feedback da cui viene e il registro',
  '  smista guasto --chiave "<strumento>: <prima riga del rifiuto>" --titolo "…" --testo "…" | - --resoconto "…"',
  '                                        è un guasto, o un «da fare» che può fare un agente: feedback aperto o riusato, il lavoro fermo lo aspetta;',
  '                                        se ce ne sono di aperti nelle ultime 24 ore prima li elenca, e si rilancia con',
  '                                        --visti N,M (nessuno copre la causa) o come qui sotto',
  '  smista guasto --di N --resoconto "…"  la causa la copre già il feedback N: il lavoro fermo aspetta quello',
  '  smista doppione --di D-k --testo "…" | -   chiede la stessa scelta di D-k, ancora viva: si chiude lì',
  '  smista ricevuti --richiesta fiducia|permesso --testo "…" | -   serve l\'owner: il lavoro va nei Ricevuti',
  '  smista automatica --scelta N --principio D-k --testo "…" | -   risponde il principio di D-k con l\'opzione N',
  '  smista consiglio --testo "…" | - [--scelta N]   fuori dall\'elenco chiuso (SPEC-DOMANDE § 3.1): vale il consiglio; --scelta solo se manca',
  '  smista manutentore --testo "…" | - [--principio D-k]   c\'è già un principio sul tema, o è un rilievo: risponde il',
  '                                        manutentore. --principio lo nomina quando il server non ne ha trovato uno',
  `  smista pubblica <file.json | -> [--tocca ${Object.keys(D.TOCCA_OWNER).join(',')}]`,
  '                                        la domanda riscritta per l\'owner: da lì la vede lui. --tocca dice quale scelta',
  '                                        sua tocca (una o più), e serve quando il server la manderebbe al manutentore',
].join('\n');

// I comandi del compito «Gestisci la risposta» (#1152, SPEC-DOMANDE.md §3.5): passano dal canale delle routine.
const DEL_COMPITO = Object.freeze(['chiarimento', 'note', 'principio', 'azione', 'chiudi']);
const TESTO_SERVE = Object.freeze(['chiarimento', 'chiudi']);
// Quelli del compito «Gestisci la domanda» (#1790, §3.5): hanno un verbo loro, perché il biglietto non dice il ruolo.
const DELLO_SMISTAMENTO = Object.freeze({
  mostra: { ammesse: [], servono: [] },
  guasto: { ammesse: ['chiave', 'titolo', 'testo', 'resoconto', 'di', 'visti'], servono: ['chiave', 'titolo', 'testo', 'resoconto'] },
  doppione: { ammesse: ['di', 'testo'], servono: ['di', 'testo'] },
  ricevuti: { ammesse: ['richiesta', 'testo'], servono: ['richiesta', 'testo'] },
  automatica: { ammesse: ['scelta', 'principio', 'testo'], servono: ['scelta', 'principio', 'testo'] },
  consiglio: { ammesse: ['scelta', 'testo'], servono: ['testo'] },
  manutentore: { ammesse: ['testo', 'principio'], servono: ['testo'] },
  pubblica: { ammesse: ['tocca'], servono: [] },
});
const RICHIESTE = Object.freeze(['fiducia', 'permesso']);
// I tetti dei campi del compito sono quelli del server (D.TETTI_SMISTAMENTO): oltre si rifiuta col numero; il testo lungo va da stdin.
const tettoSmista = (op, k) => (k === 'testo' ? D.tettoTestoSmistamento(op) : D.TETTI_SMISTAMENTO[k]);
const nonUnaRiga = (op, testo) => op === 'consiglio' && typeof testo === 'string' && D.righeDi(testo) > 1;
export const MAX_PAROLE_REGISTRO = 200;
// I testi delle domande non fidate li stampa solo chi lo chiede (#2983); la seconda forma è per il registro, dove il
// testo è anche il principio.
const OPZIONE_TESTI = '--titoli-non-fidati';
const OPZIONI_TESTI = Object.freeze([OPZIONE_TESTI, '--testi-non-fidati']);

/** Le parole della riga di comando. PURA. @returns {{ cmd, … } | { errore }} */
export function leggiArgomenti(argv) {
  const a = (Array.isArray(argv) ? argv : []).map(String);
  const cmd = a[0] || '';
  const idOk = (v) => D.numeroDi(v) !== null;
  if (cmd === 'chiedi') {
    return a.length === 2 && a[1] ? { cmd, file: a[1] } : { errore: `chiedi vuole un file JSON, o «-» per leggerlo da stdin.\n${USO}` };
  }
  if (cmd === 'mostra' && a.length === 1) return { cmd, delCompito: true };
  if (cmd === 'mostra' || cmd === 'archivia' || cmd === 'riapri') {
    return a.length === 2 && idOk(a[1]) ? { cmd, id: a[1].trim() } : { errore: `${cmd} vuole una domanda nella forma D-12.\n${USO}` };
  }
  if (DEL_COMPITO.includes(cmd)) return argomentiDelCompito(cmd, a.slice(1));
  if (cmd === 'smista') return argomentiDelloSmistamento(a.slice(1));
  if (cmd === 'registro') {
    const resto = a.slice(1);
    const testiNonFidati = resto.some((x) => OPZIONI_TESTI.includes(x));
    const parole = resto.filter((x) => !OPZIONI_TESTI.includes(x)).join(' ').trim();
    if (!parole) return { errore: `registro vuole le parole da cercare fra i principi (per esempio: registro crediti dichiarati).\n${USO}` };
    if (parole.length > MAX_PAROLE_REGISTRO) return { errore: `le parole da cercare sono ${parole.length} caratteri, il massimo è ${MAX_PAROLE_REGISTRO}: bastano poche parole chiave.` };
    return { cmd, parole, testiNonFidati };
  }
  if (cmd === 'elenco') {
    const out = { cmd, tutte: false, testiNonFidati: false };
    for (const x of a.slice(1)) {
      if (x === '--tutte') out.tutte = true;
      else if (OPZIONI_TESTI.includes(x)) out.testiNonFidati = true;
      else if (x === '--testata') out.testata = true;
      else return { errore: `"${x.slice(0, 40)}" non vale qui.\n${USO}` };
    }
    if (out.testata && out.testiNonFidati) return { errore: `--testata stampa solo numero, stato, priorità e feedback legato: non va con ${OPZIONE_TESTI}.` };
    return out;
  }
  if (cmd === 'rispondi') {
    if (!idOk(a[1])) return { errore: `rispondi vuole prima la domanda, nella forma D-12.\n${USO}` };
    const out = { cmd, id: a[1].trim() };
    for (let i = 2; i < a.length; i++) {
      const m = /^--(scelta|testo)(?:=(.*))?$/s.exec(a[i]);
      if (!m) return { errore: `"${a[i].slice(0, 40)}" non vale qui.\n${USO}` };
      const v = m[2] !== undefined ? m[2] : a[++i];
      if (v === undefined) return { errore: `--${m[1]} vuole un valore.` };
      if (m[1] === 'scelta') {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1) return { errore: `--scelta vuole il numero dell'opzione (da 1), non "${String(v).slice(0, 20)}".` };
        out.scelta = n - 1;
      } else {
        out.testo = v;
      }
    }
    if (out.scelta === undefined && out.testo === undefined) return { errore: `rispondi vuole --scelta N, --testo "…" o tutti e due.\n${USO}` };
    return out;
  }
  if (cmd === 'consiglio') {
    const ids = a.slice(1);
    if (!ids.length) return { errore: `consiglio vuole almeno una domanda.\n${USO}` };
    const storti = ids.filter((x) => !idOk(x));
    if (storti.length) return { errore: `domande non valide: ${storti.map((x) => x.slice(0, 20)).join(', ')} (la forma è D-12).` };
    return { cmd, ids: [...new Set(ids.map((x) => x.trim()))] };
  }
  return { errore: USO };
}

/** Le opzioni di un comando del compito, controllate come le controlla il server. PURA. */
function argomentiDelCompito(cmd, resto) {
  const out = { cmd };
  const ammesse = cmd === 'chiudi' ? ['testo', 'principio'] : ['testo'];
  const lista = resto.slice();
  if (cmd === 'azione') {
    const json = lista.shift();
    if (json === undefined || json.startsWith('--')) return { errore: `azione vuole l'azione in JSON, per esempio '{"tipo":"riprendi","feedbackId":"…"}'.\n${USO}` };
    let azione;
    try { azione = JSON.parse(json); } catch (e) { return { errore: `l'azione non è JSON valido: ${String(e?.message || e).slice(0, 120)}.` }; }
    const vietata = D.vietataAlCompito(azione);
    if (vietata) return { errore: `${vietata.errore}: ${vietata.dettaglio}.` };
    out.azione = azione;
  }
  for (let i = 0; i < lista.length; i++) {
    const m = /^--([a-z]+)(?:=(.*))?$/s.exec(lista[i]);
    if (!m || !ammesse.includes(m[1])) return { errore: `"${lista[i].slice(0, 40)}" non vale con ${cmd}: ${ammesse.map((x) => `--${x}`).join(', ')}.\n${USO}` };
    const v = m[2] !== undefined ? m[2] : lista[++i];
    if (v === undefined) return { errore: `--${m[1]} vuole un valore (o «-» per leggerlo da stdin).` };
    out[m[1]] = v;
  }
  if (out.testo === undefined && cmd !== 'azione') return { errore: `${cmd} vuole --testo "…", o --testo - per leggerlo da stdin.\n${USO}` };
  if (out.principio === '-') return { errore: '--principio si scrive sulla riga: da stdin arriva solo --testo.' };
  return out;
}

/** Le opzioni di `smista <op>`, controllate prima del canale. PURA. */
function argomentiDelloSmistamento(resto) {
  const op = resto[0] || '';
  const spec = DELLO_SMISTAMENTO[op];
  if (!spec) return { errore: `smista vuole un'operazione fra ${Object.keys(DELLO_SMISTAMENTO).join(', ')}.\n${USO}` };
  const out = { cmd: 'smista', op };
  const lista = resto.slice(1);
  if (op === 'pubblica') {
    const i = lista.findIndex((x) => /^--tocca(=|$)/.test(x));
    if (i >= 0) {
      const [opzione, dopo] = lista.splice(i, lista[i] === '--tocca' ? 2 : 1);
      const scritto = opzione === '--tocca' ? dopo : opzione.slice('--tocca='.length);
      const tocca = [...new Set(String(scritto ?? '').split(',').map((x) => x.trim()).filter(Boolean))];
      if (!tocca.length || tocca.some((x) => !Object.hasOwn(D.TOCCA_OWNER, x))) {
        return { errore: `--tocca vuole una o più voci separate da virgola fra ${Object.entries(D.TOCCA_OWNER).map(([k, v]) => `${k} (${v})`).join(', ')}.` };
      }
      out.tocca = tocca;
    }
    if (lista.length !== 1 || !lista[0] || (lista[0] !== '-' && lista[0].startsWith('--'))) return { errore: `smista pubblica vuole il file JSON della domanda riscritta, o «-» per leggerlo da stdin.\n${USO}` };
    out.file = lista[0];
    return out;
  }
  for (let i = 0; i < lista.length; i++) {
    const m = /^--([a-z]+)(?:=(.*))?$/s.exec(lista[i]);
    if (!m || !spec.ammesse.includes(m[1])) {
      return { errore: `"${lista[i].slice(0, 40)}" non vale con smista ${op}${spec.ammesse.length ? `: ${spec.ammesse.map((x) => `--${x}`).join(', ')}` : ', che non vuole altro'}.\n${USO}` };
    }
    const v = m[2] !== undefined ? m[2] : lista[++i];
    if (v === undefined) return { errore: `--${m[1]} vuole un valore.` };
    out[m[1]] = v;
  }
  // Col feedback già scelto (#3737) non se ne apre uno: chiave, titolo e testo non servono.
  const sceltoGia = op === 'guasto' && out.di !== undefined;
  const mancano = (sceltoGia ? ['resoconto'] : spec.servono).filter((k) => out[k] === undefined || (out[k] !== '-' && !String(out[k]).trim()));
  if (mancano.length) return { errore: `smista ${op} vuole ${mancano.map((k) => `--${k}`).join(', ')}.\n${USO}` };
  const daStdin = Object.keys(out).filter((k) => out[k] === '-');
  if (daStdin.some((k) => k !== 'testo')) return { errore: 'da stdin arriva solo --testo: gli altri campi si scrivono sulla riga.' };
  for (const k of Object.keys(D.TETTI_SMISTAMENTO)) {
    const max = tettoSmista(op, k);
    if (typeof out[k] === 'string' && out[k] !== '-' && out[k].length > max) return { errore: `--${k} è lungo ${out[k].length} caratteri, il massimo è ${max}.` };
  }
  if (op === 'ricevuti' && !RICHIESTE.includes(out.richiesta)) return { errore: `--richiesta è ${RICHIESTE.join(' o ')}: la fiducia da dare al lavoro, o un permesso (anche una chiave) che solo l'owner scrive.` };
  if (nonUnaRiga(op, out.testo)) return { errore: '--testo di smista consiglio è una riga sola per l\'owner: togli gli a capo.' };
  if (out.scelta !== undefined) {
    const n = Number(out.scelta);
    if (!Number.isInteger(n) || n < 1) return { errore: `--scelta vuole il numero dell'opzione (da 1), non "${String(out.scelta).slice(0, 20)}".` };
    out.scelta = n - 1;
  }
  if (out.principio !== undefined) {
    if (D.numeroDi(out.principio) === null) return { errore: `--principio vuole la domanda chiusa da cui viene il principio, nella forma D-12.` };
    out.principio = out.principio.trim();
  }
  if (op === 'guasto') {
    const numero = (v) => globalThis.SN_FB_ATTESE.normalizzaNumero(v);
    if (sceltoGia) {
      if (!numero(out.di)) return { errore: '--di vuole il numero di uno dei feedback recenti, nella forma 3699 o 3699.2.' };
      if (out.visti !== undefined) return { errore: '--di e --visti non vanno insieme: --di se quel feedback copre la causa, --visti se non la copre nessuno.' };
      out.di = numero(out.di);
    }
    if (out.visti !== undefined) {
      const visti = String(out.visti).split(/[\s,]+/).filter(Boolean).map(numero);
      if (!visti.length || visti.some((n) => !n)) return { errore: '--visti vuole i numeri dei feedback recenti già guardati, separati da virgole: 3699,3700.' };
      out.visti = visti;
    }
  }
  if (op === 'doppione') {
    if (D.numeroDi(out.di) === null) return { errore: '--di vuole la domanda ancora viva che chiede la stessa scelta, nella forma D-12.' };
    out.di = out.di.trim();
  }
  return out;
}

/** Un rifiuto della validazione comune, col campo davanti: chi l'ha scritto sa dove guardare. PURA. */
function rifiutoDomanda(v) {
  return `${v.errore}${v.campo ? ` (campo «${v.campo}»)` : ''}: ${v.dettaglio}. Non ho mandato niente.`;
}

/** Il JSON di una domanda, controllato come lo controlla il server, prima di chiamarlo. PURA. */
export function leggiDomandaJson(testo, { conOrigine = true, formaOwner = false } = {}) {
  let grezza;
  try {
    grezza = JSON.parse(String(testo ?? ''));
  } catch (e) {
    return { errore: `JSON malformato: ${String(e?.message || e).slice(0, 200)}. Non ho mandato niente.` };
  }
  // La bozza qui è ancora un file su disco (la carica lib/bozze.mjs); chi riscrive nomina quella di un'opzione di partenza.
  const v = D.validaDomanda(grezza, { conOrigine, bozze: formaOwner ? 'numero' : 'file' });
  if (!v.ok) return { errore: rifiutoDomanda(v) };
  // La riscrittura del compito «Gestisci la domanda» ha in più la forma corta per l'owner (§3.5).
  const forma = formaOwner ? D.controllaFormaOwner(v.domanda) : null;
  if (forma) return { errore: rifiutoDomanda(forma) };
  return { domanda: v.domanda };
}

/** Un'azione che una sessione non applica: di consenso, o da fare una per una. PURA. */
export function soloDaFilo(azione) {
  const spec = azione && D.TIPI[azione.tipo];
  return !spec || spec.consenso === true || spec.bulk === false;
}

/** Il motivo di un errore della callable. PURA. */
export function messaggioErrore(status, body, funzione = 'ownerDomande') {
  const b = body || {};
  const err = b.error || {};
  const res = b.result && b.result.ok === false ? b.result : null;
  const msg = err.message || (res && (res.detail || res.reason))
    || (status === 404 ? `la funzione ${funzione} non esiste sul server (non ancora pubblicata?)` : `errore ${status}`);
  return visibile(msg);
}

// ── Con quale credenziale (#2015) ───────────────────────────────────────────

const VAR_ADMIN = 'FILO_ADMIN_REFRESH_TOKEN';
const VAR_NON_FIDATO = CHIAVI.find((c) => c.classe === 'owner-non-fidato').variabile;
export const CLASSE_NON_FIDATO = 'owner-non-fidato';

/**
 * Il token admin, poi la chiave owner-non-fidato, poi quella del manutentore (che delle domande fa solo il registro).
 * PURA. @returns {{ tipo: 'admin' } | { tipo: 'owner-non-fidato'|'manutentore', passphrase, variabile } | null}
 */
export function credenzialeDomande({ env = {}, tokenAdmin = '' } = {}) {
  if (String(tokenAdmin || '').trim()) return { tipo: 'admin' };
  const k = chiaveDallAmbiente(env);
  return k ? { tipo: k.classe, passphrase: k.passphrase, variabile: k.variabile } : null;
}

export const SENZA_CREDENZIALI = `servono le credenziali dell'owner: il token admin (${VAR_ADMIN}) dalla sua macchina, `
  + `o la chiave owner-non-fidato (${VAR_NON_FIDATO}, ${comeCrearla(CLASSE_NON_FIDATO)}) da una sede non fidata`;

/** Perché una credenziale non fa questo comando, o '' se lo fa. Si dice prima di chiamare il server. PURA. */
export function rifiutoDellaCredenziale(cred, cmd) {
  if (!cred) return SENZA_CREDENZIALI;
  if (cred.tipo === 'admin') return '';
  if (cmd === 'chiedi') {
    return `«chiedi» con la chiave ${cred.tipo} non parte: una domanda per l'owner nasce da un lavoro (col suo biglietto) o dalla finestra di Filo; `
      + 'il manutentore la apre con npm run manutentore -- domanda <file.json>';
  }
  if (cred.tipo === CLASSE_NON_FIDATO || cmd === 'registro') return '';
  return `la chiave del manutentore (${cred.variabile}) delle domande legge solo il registro: per ${cmd} serve ${VAR_ADMIN} o ${VAR_NON_FIDATO}`;
}

/** La riga che dice con cosa si parla: con una chiave quello che si scrive nasce non fidato. PURA. */
export function rigaCredenziale(cred) {
  if (!cred || cred.tipo === 'admin') return '';
  if (cred.tipo !== CLASSE_NON_FIDATO) return `Parlo con la chiave ${cred.tipo} (${cred.variabile}), che delle domande legge solo il registro.`;
  return `Parlo con la chiave ${cred.tipo} (${cred.variabile}): le risposte, le archiviazioni e le riaperture da qui nascono `
    + 'non fidate, segnate in Gestione, Domande e nel recap del mattino, e l\'owner le può riaprire.';
}

/**
 * Il corpo per chiaveDomande: il contratto di ownerDomande con la parola d'ordine in `passphrase`. Chi scrive resta la
 * chiave; il biglietto della sessione serve al server solo a segnarle le letture (#2027.3). PURA.
 */
export function corpoChiave(data, passphrase) {
  const { sessione, passphrase: _p, ...resto } = data && typeof data === 'object' ? data : {};
  return Object.assign(resto, { passphrase: String(passphrase || '') });
}

/**
 * Cosa ha applicato il server a una risposta, detto a chi l'ha mandata. Senza scelta le parole non applicano niente
 * (SPEC-DOMANDE §3.4): un'azione partita lo stesso è il difetto di #1598, e si dice forte. PURA.
 */
export function esitoRisposta(esito, riferimenti = {}, { conScelta = false } = {}) {
  const e = esito && typeof esito === 'object' ? esito : {};
  if (!e.azione) return { riga: 'risposta a parole, nessuna azione applicata', avviso: '' };
  const azione = D.etichettaAzione(e.azione, riferimenti) || `l'azione «${visibile(e.azione.tipo || '?')}»`;
  if (e.ok === false) return { riga: `non applicata: ${azione}${e.errore ? ` (${visibile(e.errore)})` : ''}`, avviso: '' };
  // «Riprendi» rimette in coda solo un lavoro fermo (#1482): sugli altri la decisione si accoda e lo stato non cambia.
  if (e.accodata) {
    const num = riferimenti?.[e.azione.feedbackId]?.num || 'il lavoro';
    const aspetta = Array.isArray(e.aspetta) ? e.aspetta.map(visibile).join(', ') : '';
    if (aspetta) return { riga: `accodata: ${azione} (${visibile(num)} resta fermo anche su ${aspetta}, e riparte con la risposta a quella)`, avviso: '' };
    const stato = typeof e.statoLavoro === 'string' && e.statoLavoro ? `: è ${visibile(e.statoLavoro)}` : '';
    return { riga: `accodata: ${azione} (${visibile(num)} non era fermo${stato}, la decisione resta accodata per il giro dopo)`, avviso: '' };
  }
  if (e.nonServiva) return { riga: `non serviva: ${azione} (il lavoro è già fuso con questa scelta)`, avviso: '' };
  if (e.lavoroArchiviato) return { riga: `scritta: ${azione} (il lavoro è archiviato, la risposta non lo riapre)`, avviso: '' };
  if (e.rimandata) return { riga: `applicata: ${azione} (il lavoro torna in verifica)`, avviso: '' };
  const avviso = conScelta ? ''
    : `ATTENZIONE: non hai scelto un'opzione, eppure il server ha applicato ${azione}. Le parole da sole non dovrebbero applicare niente: segnalalo.`;
  return { riga: `applicata: ${azione}`, avviso };
}

function dataOra(ms) {
  const n = Number(ms);
  return Number.isFinite(n) && n > 0 ? new Date(n).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) : '?';
}
const inSmistamento = (r) => (r && (r.stato === 'in_smistamento' || r.domanda?.stato === 'in_smistamento') ? ': prima di arrivare all\'owner la smista un agente' : '');
const rientro = (s, pre = '  ') => pre + visibile(s).replace(/\n/g, `\n${pre}`);
const fiduciaDetta = (f) => (f === 'fidato' ? 'fidata' : 'non fidata');

/** Le assorbite (§3.6), ognuna col titolo; quella che non arriva dice perché, e un server senza titoli dà i soli numeri. */
function righeAssorbite(ids, voci) {
  const mute = [['nonFidata', 'non fidata: chi legge pulito non ne riceve il titolo'], ['riservata', 'riservata: il titolo arriva solo a chi gira nei riservati'],
    ['illeggibile', 'illeggibile: il server non l\'ha potuta aprire']];
  const di = new Map((Array.isArray(voci) ? voci : []).filter((v) => v && v.id).map((v) => [String(v.id), v]));
  if (!di.size) return [`assorbe: ${ids.map(visibile).join(', ')}`];
  return ['assorbe:', ...ids.map((id) => {
    const v = di.get(String(id)) || {};
    const muta = mute.find(([k]) => v[k]);
    if (muta) return `  ${visibile(id)} [${muta[1]}]`;
    return v.titolo ? `  ${visibile(id)} ${visibile(v.titolo)} [${fiduciaDetta(v.fiducia)}]` : `  ${visibile(id)}`;
  })];
}

/** La domanda intera per il terminale: ogni testo d'agente coi caratteri di controllo resi visibili. PURA. */
export function formattaDomanda(d, riferimenti = {}, { quando = dataOra, assorbite = null } = {}) {
  const x = d || {};
  const righe = [`${visibile(x.id || '?')} · ${D.daFare(x) ? 'da fare · ' : ''}${visibile(x.priorita || '?')} · ${visibile(x.stato || '?')} · ${fiduciaDetta(x.fiducia)}`];
  righe.push(visibile(x.titolo || '(senza titolo)'));
  righe.push(`creata il ${quando(x.creataIl)} · modificata il ${quando(x.modificataIl)}${x.gruppo ? ` · gruppo «${visibile(x.gruppo)}»` : ''}`);
  if (x.origine && x.origine.tipo) righe.push(`origine: ${visibile(x.origine.tipo)} ${visibile(x.origine.id || '')}`.trimEnd());
  if (x.stato === 'in_smistamento') righe.push('la sta smistando un agente: arriva all\'owner riscritta, o si chiude da sola se è un guasto, se ripete una domanda ancora viva, se un principio la copre o se è fuori dall\'elenco chiuso');
  if (x.smistamento === 'fallito') righe.push('non riscritta: il compito che la smista non ci è riuscito, ed è uscita come l\'aveva scritta chi chiedeva');
  if (x.legata) righe.push(`${x.blocca ? 'ferma' : 'non ferma'} il lavoro di ${visibile(riferimenti?.[x.legata]?.num || x.legata)}`);
  if (Array.isArray(x.collegamenti) && x.collegamenti.length) {
    righe.push(`collegamenti: ${x.collegamenti.map((c) => `${visibile(c.tipo)} ${visibile(c.id)}`).join(', ')}`);
  }
  // L'assorbimento della revisione (§3.6) lega le domande nei due sensi.
  if (Array.isArray(x.assorbite) && x.assorbite.length) righe.push(...righeAssorbite(x.assorbite, assorbite));
  const dentro = D.assorbitaIn(x);
  if (dentro) righe.push(`assorbita in ${visibile(dentro)}`);
  else if (x.stato === 'superata' && x.esito && x.esito.superataDa) righe.push(`superata da ${visibile(x.esito.superataDa)}`);
  if (x.proposta) righe.push('', 'Proposta per tutti i casi', rientro(x.proposta));
  if (x.contesto) righe.push('', 'Contesto', rientro(x.contesto));
  if (x.problema) righe.push('', 'Problema', rientro(x.problema));
  const opzioni = Array.isArray(x.opzioni) ? x.opzioni : [];
  if (opzioni.length) {
    righe.push('', 'Opzioni');
    opzioni.forEach((o, i) => {
      const etichetta = D.etichettaOpzione(x, i, riferimenti);
      const segni = [etichetta ? `pulsante: ${etichetta}` : 'nessun pulsante: azione non applicabile'];
      if (soloDaFilo(o.azione)) segni.push('solo dalla finestra di Filo');
      if (x.consiglio && x.consiglio.opzione === i) segni.push('consigliata');
      righe.push(`  ${i + 1}. ${visibile(o.testo)}  [${segni.join(' · ')}]`);
      if (o.pro) righe.push(rientro(`Pro: ${o.pro}`, '     '));
      if (o.contro) righe.push(rientro(`Contro: ${o.contro}`, '     '));
      if (o.bozza) righe.push('     Bozza: ha una schermata, che l\'owner vede in Gestione');
    });
  }
  const guida = D.righePassi(x);
  if (guida.length) righe.push('', D.INTESTAZIONE_PASSI, ...guida.map((r) => rientro(r)));
  if (x.consiglio && Number.isInteger(x.consiglio.opzione)) {
    righe.push('', `Consiglio: opzione ${x.consiglio.opzione + 1}`, rientro(x.consiglio.perche || ''));
  }
  const turni = Array.isArray(x.conversazione) ? x.conversazione : [];
  if (turni.length) {
    righe.push('', 'Conversazione');
    for (const t of turni) {
      const a = t.autore || {};
      const daSessione = D.mittenteRisposta(t) === 'sessione';
      const chi = daSessione ? `owner, registrata da una sessione (${fiduciaDetta(a.fiducia)})`
        : `${visibile(a.tipo || '?')}${a.ruolo ? ` ${visibile(a.ruolo)}` : ''} (${fiduciaDetta(a.fiducia)})`;
      const scelta = Number.isInteger(t.scelta) ? `, opzione ${t.scelta + 1}${t.consiglio ? ' (il consiglio)' : ''}` : '';
      righe.push(`  ${quando(t.ora)} ${chi} · ${visibile(t.tipo || '')}${scelta}`);
      if (t.testo) righe.push(rientro(t.testo, '    '));
    }
  }
  if (x.esito && typeof x.esito === 'object') {
    const e = x.esito;
    const cosa = e.azione ? (D.etichettaAzione(e.azione, riferimenti) || visibile(e.azione.tipo || '')) : 'risposta a parole';
    righe.push('', `Esito: ${cosa} · ${e.ok ? 'applicato' : `non applicato${e.errore ? ` (${visibile(e.errore)})` : ''}`}`
      + `${e.compito ? ` · compito ${visibile(e.compito.stato || '')}` : ''}`
      + `${e.automatica ? ` · risposta automatica${e.fuoriElenco ? ' fuori dall\'elenco chiuso' : ''}` : ''}${e.smistata ? ` · smistata: ${visibile(e.smistata)}` : ''}`);
  }
  if (x.principio) righe.push('', 'Principio', rientro(x.principio));
  if (x.notePerAgenti) righe.push('', 'Note per gli agenti', rientro(x.notePerAgenti));
  if (x.stato === 'aperta') {
    righe.push('', `Per rispondere: node scripts/domanda.mjs rispondi ${visibile(x.id || 'D-n')} --scelta N [--testo "…"] | --testo "…"`
      + ' (senza --scelta solo parole: nessuna azione)');
  }
  return righe.join('\n');
}

/** Il registro delle decisioni (§3.6) per il terminale: un principio per domanda chiusa. PURA. */
export function formattaRegistro(r, { titolo = 'Registro delle decisioni', vuoto = 'nessun principio ancora', notaTolte = (n) => `${n} di domande non fidate non ti arrivano: il tuo biglietto è pulito` } = {}) {
  const x = r || {};
  const voci = Array.isArray(x.voci) ? x.voci : [];
  const righe = [`${titolo} (${voci.length}${x.altre ? `, e altre ${x.altre} più vecchie` : ''})`];
  for (const v of voci) {
    // Un principio che l'owner ha contestato riaprendo una risposta automatica non si riusa finché non risponde.
    const segni = [v.contestato || v.principioContestato ? 'contestato: non riusarlo' : '', v.fiducia && v.fiducia !== 'fidato' ? 'non fidato' : ''].filter(Boolean);
    righe.push(`  ${visibile(v.id)} ${visibile(v.titolo || '')}${segni.length ? `  [${segni.join(' · ')}]` : ''}`, rientro(v.principio || '', '    '));
  }
  if (x.assente) righe.push(`  ${visibile(x.assente)}`);
  else if (!voci.length) righe.push(`  ${vuoto}`);
  if (x.nonFidateTolte) righe.push(`  (${notaTolte(x.nonFidateTolte)})`);
  if (x.errore) righe.push(`  ${visibile(x.errore)}`);
  return righe.join('\n');
}

/** Il fascicolo del compito per il terminale: la domanda, poi il registro delle decisioni. PURA. */
export function formattaFascicolo(f) {
  const x = f || {};
  if (x.affidata === false) {
    return `La risposta non è più affidata a te${x.motivo ? ` (${visibile(x.motivo)})` : ''}: non c'è niente da fare, rilascia il biglietto.`;
  }
  return [formattaDomanda(x.domanda, x.riferimenti, { assorbite: x.assorbite }), '', formattaRegistro(x.registro)].join('\n');
}

/** Il feedback da cui viene la domanda, per il compito che la smista: testi d'agente e d'utente resi visibili. PURA. */
export function formattaFeedbackOrigine(fb, { quando = dataOra } = {}) {
  const x = fb || {};
  if (!x.num && !x.id) return 'Feedback d\'origine: nessuno (la domanda non viene da un lavoro).';
  const righe = [`Feedback d'origine: ${visibile(x.num || x.id)} · ${visibile(x.stato || '?')}${x.motivo ? ` (${visibile(x.motivo)})` : ''}${Number.isInteger(x.priorita) ? ` · priorità ${x.priorita}` : ''}`];
  // Senza testo perché riservato (#1928.5): chi smista deve sapere che non l'ha letto, non che è vuoto.
  if (x.riservato) righe.push('  Riservato: testo e note arrivano solo a chi gira nei riservati, non sai cosa chiede.');
  if (x.nome) righe.push(rientro(`Titolo: ${x.nome}`));
  if (x.testo) righe.push('  Testo:', rientro(x.testo, '    '));
  if (x.note) righe.push('  Note:', rientro(x.note, '    '));
  const turni = Array.isArray(x.conversazione) ? x.conversazione : [];
  if (turni.length) {
    righe.push('  Conversazione:');
    for (const t of turni) {
      righe.push(`    ${quando(t.ora)} ${visibile(t.chi || t.autore?.tipo || '?')}`);
      if (t.testo) righe.push(rientro(t.testo, '      '));
    }
  }
  return righe.join('\n');
}

/**
 * Le altre domande vive sul feedback d'origine (#1928): senza, un doppione di una provvisoria arriva all'owner due volte.
 * Campo assente = server che non le manda: si dice, perché «nessuna» sarebbe una falsa certezza. PURA.
 */
export function formattaVive(vive, { altre = 0, conFeedback = true } = {}) {
  if (!conFeedback) return '';
  if (!Array.isArray(vive)) return 'Altre domande vive sullo stesso feedback: il server non le ha mandate, non sai se ce ne sono.';
  const piu = Number.isInteger(altre) && altre > 0 ? altre : 0;
  const righe = [`Altre domande vive sullo stesso feedback (${vive.length + piu}${piu ? `, qui le ${vive.length} più recenti` : ''})`];
  if (!vive.length) righe.push('  nessuna');
  for (const d of vive) {
    // Una illeggibile non è «senza titolo»: chi smista deve sapere che non sa cosa chiede.
    if (d.illeggibile) {
      righe.push(`  ${visibile(d.id || '?')} [${visibile(d.stato || '?')} · illeggibile: il server non l'ha potuta aprire, non sai che scelta chiede]`);
      continue;
    }
    const segni = [visibile(d.stato || '?'), d.blocca ? 'ferma il lavoro' : 'non ferma il lavoro'];
    if (Number.isInteger(d.provvisoria)) segni.push(`provvisoria: opzione ${d.provvisoria + 1}`);
    // Sul figlio fratello dello stesso giro (#2814.2): il doppione lì archivia il figlio di questa.
    if (d.sorella) segni.push(`sulla sorella ${visibile(d.sorella)}: un doppione archivia il figlio di questa`);
    // Il suo testo arriva solo nell'ambiente dei riservati (#1928.2): come la illeggibile, non è «senza titolo».
    if (d.riservata) {
      righe.push(`  ${visibile(d.id || '?')} [${segni.join(' · ')} · riservata: il testo arriva solo a chi gira nei riservati, non sai che scelta chiede]`);
      continue;
    }
    righe.push(`  ${visibile(d.id || '?')} ${visibile(d.titolo || '(senza titolo)')}  [${segni.join(' · ')}]`);
    if (d.proposta) righe.push(rientro(`Proposta per tutti i casi: ${d.proposta}`, '    '));
    if (d.contesto) righe.push(rientro(`Contesto: ${d.contesto}`, '    '));
    if (d.problema) righe.push(rientro(`Problema: ${d.problema}`, '    '));
    (Array.isArray(d.opzioni) ? d.opzioni : []).forEach((o, i) => {
      const consigliata = d.consiglio && d.consiglio.opzione === i ? '  [consigliata]' : '';
      righe.push(rientro(`${i + 1}. ${o && o.testo ? o.testo : ''}${consigliata}`, '    '));
    });
    const guida = D.righePassi(d);
    if (guida.length) righe.push(`    ${D.INTESTAZIONE_PASSI}:`, ...guida.map((r) => rientro(r, '    ')));
  }
  return righe.join('\n');
}

/** Il fascicolo del compito «Gestisci la domanda»: la domanda, il feedback d'origine con le sue domande vive, il registro. PURA. */
export function formattaFascicoloSmistamento(f) {
  const x = f || {};
  if (x.affidata === false) {
    return `La domanda non è più affidata a te${x.motivo ? ` (${visibile(x.motivo)})` : ''}: non c'è niente da fare, rilascia il biglietto.`;
  }
  const conFeedback = !!(x.feedback && (x.feedback.num || x.feedback.id));
  const vive = formattaVive(x.vive, { altre: x.viveAltre, conFeedback });
  const prima = formattaPrimaIlManutentore(x.primaIlManutentore);
  return [formattaDomanda(x.domanda, x.riferimenti), '', formattaFeedbackOrigine(x.feedback), ...(vive ? ['', vive] : []), '', formattaRegistro(x.registro), ...(prima ? ['', prima] : [])].join('\n');
}

/** Cosa stampa un'operazione del compito andata a buon fine. PURA. */
export function testoDelCompito(cmd, reply = {}) {
  if (cmd === 'chiarimento') return 'OK: chiarimento scritto, la domanda torna all\'owner. Hai finito: rilascia il biglietto.';
  if (cmd === 'chiudi') return 'OK: risposta gestita, la domanda è chiusa. Hai finito: rilascia il biglietto.';
  if (cmd === 'note') return 'OK: note per gli agenti scritte.';
  if (cmd === 'principio') return 'OK: principio scritto.';
  const dove = reply.gia ? ' (c\'era già: niente di nuovo)'
    : reply.accodata ? ' (il lavoro era già in coda o in mano a qualcuno: la prende il prossimo giro)' : reply.rimandata ? ' (il lavoro torna in verifica)' : '';
  return `OK: ${visibile(reply.azione || 'azione')} applicata${dove}. Quando hai finito, chiudi o chiedi un chiarimento.`;
}

/** I numeri delle schede (§3.5, §3.6): dal server se li manda, altrimenti contati sull'elenco ricevuto. PURA. */
export function conteggiDi(domande, dalServer) {
  const nomi = ['da_rispondere', 'in_smistamento', 'in_lavorazione', 'risposte_automatiche', 'non_riscritte'];
  const c = dalServer && typeof dalServer === 'object' ? dalServer : null;
  if (c && nomi.every((k) => c[k] == null || Number.isInteger(c[k]))) return Object.fromEntries(nomi.map((k) => [k, Number.isInteger(c[k]) ? c[k] : null]));
  const lista = Array.isArray(domande) ? domande.filter((d) => d && typeof d === 'object') : [];
  const conta = (f) => lista.filter(f).length;
  return {
    da_rispondere: conta((d) => d.stato === 'aperta'),
    in_smistamento: conta((d) => d.stato === 'in_smistamento'),
    in_lavorazione: conta((d) => d.stato === 'in_lavorazione'),
    // Le automatiche sono chiuse: senza --tutte l'elenco non le porta, e il numero non si sa.
    risposte_automatiche: lista.some((d) => d.stato === 'chiusa' || d.stato === 'superata') ? conta((d) => D.schedaDi(d) === 'risposte_automatiche') : null,
    non_riscritte: conta((d) => d.smistamento === 'fallito'),
  };
}

/** I conteggi in una riga. PURA. */
export function formattaConteggi(c) {
  const x = c || {};
  const voce = (n, nome) => `${Number.isInteger(n) ? n : '?'} ${nome}`;
  const pezzi = [voce(x.da_rispondere, 'da rispondere'), voce(x.in_smistamento, 'in smistamento'), voce(x.in_lavorazione, 'in lavorazione'),
    voce(x.risposte_automatiche, 'risposte automatiche')];
  if (x.non_riscritte) pezzi.push(`${x.non_riscritte} non riscritte (il compito non ci è riuscito: escono come le aveva scritte chi chiedeva)`);
  return pezzi.join(' · ');
}

/** L'elenco nell'ordine della §3.7, a blocchi. PURA. */
export function formattaElenco(domande) {
  const blocchi = D.raggruppa(domande);
  if (!blocchi.length) return 'Nessuna domanda.';
  const out = [];
  let prima = '';
  for (const b of blocchi) {
    if (b.priorita !== prima) { out.push(`${out.length ? '\n' : ''}${b.priorita || 'priorità ignota'}`); prima = b.priorita; }
    if (b.gruppo) out.push(`  gruppo «${visibile(b.gruppo)}»`);
    for (const d of b.domande) {
      const segni = [visibile(d.stato || '?'), fiduciaDetta(d.fiducia)];
      if (D.daFare(d)) segni.unshift('da fare');
      if (d.smistamento === 'fallito') segni.push('non riscritta');
      if (D.schedaDi(d) === 'risposte_automatiche') segni.push('automatica');
      // Una non fidata uscita senza testo (D.senzaTestoNonFidato) ha solo numero e segni.
      const titolo = d.senzaTesto === true ? '' : `  ${visibile(d.titolo || '')}`;
      out.push(`${b.gruppo ? '    ' : '  '}${visibile(d.id || '?')}${titolo}  [${segni.join(' · ')}]`);
    }
  }
  return out.join('\n');
}

/**
 * Il token è quello del processo, lo stesso delle chiamate del biglietto (#2983.1): una lettura ne conia uno solo.
 * `refreshToken`: quello passato a mano dall'owner, che vale da solo e non va a cercare quello del PC (#3016).
 */
export async function chiamaOwner(data, { funzione = '', fetchImpl = fetch, refreshToken = '' } = {}) {
  const idToken = refreshToken
    ? await (await import('./lib/firestore-auth.mjs')).mintIdToken(refreshToken)
    : await (await import('./lib/biglietto-locale.mjs')).tokenOwner();
  if (!idToken) throw new Error('Non trovo le credenziali del proprietario (FILO_ADMIN_REFRESH_TOKEN): mostra, elenco, rispondi e consiglio le vogliono.');
  const res = await fetchImpl(funzione ? INDIRIZZO.replace(/ownerDomande$/, funzione) : INDIRIZZO, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ data }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || (body.result && body.result.ok === false)) throw new Error(`Non riuscito: ${messaggioErrore(res.status, body)}`);
  return body.result || {};
}

/** chiaveDomande (#2011) con la chiave owner-non-fidato: stesse risposte e stessi errori di chiamaOwner. */
export async function chiamaConChiave(data, passphrase, { fetchImpl = fetch } = {}) {
  const funzione = 'chiaveDomande';
  const res = await fetchImpl(INDIRIZZO.replace(/ownerDomande$/, funzione), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: corpoChiave(data, passphrase) }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || (body.result && body.result.ok === false)) throw new Error(`Non riuscito: ${messaggioErrore(res.status, body, funzione)}`);
  return body.result || {};
}

/**
 * Il registro con una chiave di classe: l'operazione `registro` del canale del manutentore, che le accetta tutte e due,
 * dalla stessa strada del suo strumento, che porta il biglietto della sessione perché il server la segni (#2027.3).
 */
export async function registroConChiave(passphrase, parole, extra = {}, opts = {}) {
  const { chiama } = await import('./manutentore.mjs');
  const r = await chiama({ passphrase }, 'registro', Object.assign({ parole }, extra), opts);
  if (r && r.ok !== false) return r;
  throw new Error(`Non riuscito: ${visibile((r && (r.detail || r.reason)) || 'errore')}`);
}

async function credenzialeDelloAmbiente() {
  const { findAdminRefreshToken } = await import('./lib/firestore-auth.mjs');
  return credenzialeDomande({ env: process.env, tokenAdmin: findAdminRefreshToken() || '' });
}

async function bigliettoDelGiro() {
  const { readTicket } = await import('./lib/routine-ticket.mjs');
  const { repoDelLavoro } = await import('./lib/tools-pin.mjs');
  return readTicket(repoDelLavoro());
}

/** La riga di un guasto del canale: l'esito ignoto e GitHub giù dicono la loro istruzione (#2809), gli altri `solita`. */
async function guastoDelCanale(r, solita) {
  const { testoConsegnaSospesa } = await import('./routine-channel.mjs');
  return visibile(testoConsegnaSospesa(r) || solita);
}

async function consegnaDomanda(biglietto, domanda) {
  const { deliver } = await import('./routine-channel.mjs');
  return deliver(biglietto, 'domanda', { domanda });
}

async function consegnaRisposta(biglietto, data) {
  const { deliver } = await import('./routine-channel.mjs');
  return deliver(biglietto, 'risposta', data);
}

async function consegnaSmistamento(biglietto, data) {
  const { deliver } = await import('./routine-channel.mjs');
  return deliver(biglietto, 'smistamento', data);
}

// Il registro è testo di altre domande, riservato (§5.1): col biglietto lo dà il server solo a chi può leggerlo.
async function consegnaRegistro(biglietto, data) {
  const { deliver } = await import('./routine-channel.mjs');
  return deliver(biglietto, 'registro', data);
}

/** Il biglietto della sessione per scrivere: { segreto, motivo }; senza, il server la fa non fidata e riservata. */
async function segretoLocale() {
  const { perScrivere } = await import('./lib/biglietto-locale.mjs');
  return perScrivere();
}

/** Il biglietto che accompagna una lettura, perché il server segni la sessione (#2027): '' senza. */
async function segretoLettura() {
  const { segretoPerLeggere } = await import('./lib/biglietto-locale.mjs');
  return segretoPerLeggere();
}

async function sporcaSessione(cosa, motivi, opts = {}) {
  const { rigaSporco } = await import('./lib/biglietto-locale.mjs');
  return rigaSporco(cosa, motivi, opts);
}

/** Le domande lette, per le radici che il server legge su ognuna (#1918). PURA. */
export function lettiDi(ids) {
  return (Array.isArray(ids) ? ids : []).filter((id) => /^D-\d{1,9}$/.test(String(id))).map((id) => ({ tipo: 'domanda', id: String(id) }));
}

/**
 * Le domande stampate si nominano tutte: quali radici restano alla sessione (anche da una fidata per timbri, perché un
 * timbro tolto la raggiunga) lo decide il server, con la sua regola sola (#1918). → la riga da stampare, o ''.
 */
async function sporcaPerLeDomande(sporca, cosa, domande) {
  const ids = (Array.isArray(domande) ? domande : []).filter(Boolean).map((d) => String(d.id || '?'));
  if (!ids.length) return '';
  const nf = nonFidate(domande);
  return sporca(cosa, [nf.length ? motivoNonFidate(nf) : 'domande lette'], { letti: lettiDi(ids) });
}

/** Gli id delle domande il cui testo non è fidato (fiducia assente compresa). PURA. */
export function nonFidate(domande) {
  return (Array.isArray(domande) ? domande : []).filter((d) => d && d.fiducia !== 'fidato').map((d) => String(d.id || '?'));
}

/** Il motivo per cui chi stampa queste domande si sporca, entro i 300 caratteri del server. PURA. */
export function motivoNonFidate(ids) {
  const primi = ids.slice(0, 10).map((x) => visibile(x).slice(0, 20));
  return `${ids.length === 1 ? 'testo di una domanda non fidata' : `testo di ${ids.length} domande non fidate`} (${primi.join(', ')}${ids.length > primi.length ? ', …' : ''})`;
}

async function leggiStdin() {
  if (process.stdin.isTTY) return '';
  const pezzi = [];
  for await (const p of process.stdin) pezzi.push(p);
  return Buffer.concat(pezzi).toString('utf8');
}

/**
 * Il comando intero, con l'I/O iniettabile per le prove. @returns {Promise<number>} il codice d'uscita
 * (0 fatto, 1 rifiutato prima di chiamare o dal server, 3 canale delle routine giù).
 */
export async function esegui(argv, io = {}) {
  const {
    chiama = chiamaOwner, consegna = consegnaDomanda, risposta = consegnaRisposta, smistamento = consegnaSmistamento,
    registroCanale = consegnaRegistro, biglietto = bigliettoDelGiro,
    bigliettoLocale = segretoLocale, bigliettoLettura = segretoLettura, sporca = sporcaSessione,
    credenziale = credenzialeDelloAmbiente, chiamaChiave = chiamaConChiave, registroChiave = registroConChiave,
    leggiFile = (p) => readFileSync(p, 'utf8'), stdin = leggiStdin, caricaBozza,
    scrivi = (s) => console.log(s), errore = (s) => console.error(s),
  } = io;
  if (argv.some((x) => x === '--help' || x === '-h')) { scrivi(USO); return 0; }
  const a = leggiArgomenti(argv);
  if (a.errore) { errore(`RIFIUTATO: ${a.errore}`); return 1; }
  // La credenziale dell'owner si sceglie solo fuori dai comandi del biglietto, e un no si dice prima di chiamare.
  let cred = null;
  const conCredenziale = async () => {
    cred = await credenziale();
    const no = rifiutoDellaCredenziale(cred, a.cmd);
    if (no) { errore(`RIFIUTATO: ${no}. Non ho chiamato il server.`); return false; }
    const riga = rigaCredenziale(cred);
    if (riga) scrivi(riga);
    return true;
  };
  const conChiave = () => cred && cred.tipo !== 'admin';
  const parla = (data) => (conChiave() ? chiamaChiave(data, cred.passphrase) : chiama(data));
  // Ogni scrittura prende il biglietto da qui, che lo nega a una sessione con sporco o segno rimasti in locale e dice
  // perché (#2983): la sentinella domandaElencoPulito.test.mjs lo controlla comando per comando.
  const perScrivere = async () => {
    const p = await bigliettoLocale();
    if (!p || typeof p !== 'object') return String(p || '');
    if (p.motivo) errore(`Attenzione: ${p.motivo}.`);
    return String(p.segreto || '');
  };
  try {
    if (a.cmd === 'chiedi') {
      let testo;
      try { testo = a.file === '-' ? await stdin() : leggiFile(a.file); } catch (e) {
        errore(`RIFIUTATO: non leggo ${visibile(a.file)} (${visibile(e?.code || e?.message || e)}). Non ho mandato niente.`); return 1;
      }
      const t = await biglietto();
      const letta = leggiDomandaJson(testo, { conOrigine: !t });
      if (letta.errore) { errore(`RIFIUTATO: ${letta.errore}`); return 1; }
      if (t) {
        const r = await consegna(t, letta.domanda);
        if (r.outcome === 'ok') { scrivi(`OK: domanda ${visibile(r.num || r.id || '')} aperta${inSmistamento(r.reply)}.`); return 0; }
        if (r.outcome === 'refused') { errore(`RIFIUTATO dal server: ${visibile(r.reason)}${r.detail ? `: ${visibile(r.detail)}` : ''}`); return 1; }
        errore(await guastoDelCanale(r, `guasto del canale delle routine (${r.reason}): la domanda non è partita.`)); return 3;
      }
      if (!(await conCredenziale())) return 1;
      const segreto = await perScrivere();
      const bozze = await (await import('./lib/bozze.mjs')).conBozzeCaricate({ domanda: letta.domanda }, caricaBozza ? { carica: caricaBozza } : {});
      if (!bozze.ok) { errore(`RIFIUTATO: ${bozze.errore}`); return 1; }
      const r = await chiama(Object.assign({ op: 'chiedi', domanda: bozze.data.domanda, sessione: true }, segreto ? { biglietto: segreto } : {}));
      scrivi(`OK: domanda ${visibile(r.id || '')} aperta (${fiduciaDetta(r.fiducia)})${inSmistamento(r)}.`);
      return 0;
    }
    // Il compito che gestisce una risposta (#1152): la domanda la dice il biglietto, e il server lo sporca se serve.
    if (a.delCompito || DEL_COMPITO.includes(a.cmd)) {
      const t = await biglietto();
      if (!t) {
        errore(`RIFIUTATO: ${a.delCompito ? '«mostra» senza domanda' : `«${a.cmd}»`} vale col biglietto del compito che gestisce una risposta, e qui non ce n'è uno. Fuori da quel compito: mostra D-n, rispondi D-n.`);
        return 1;
      }
      const data = { op: a.delCompito ? 'mostra' : a.cmd };
      if (a.testo !== undefined) data.testo = a.testo === '-' ? await stdin() : a.testo;
      if (a.principio !== undefined) data.principio = a.principio;
      if (a.azione) data.azione = a.azione;
      if (TESTO_SERVE.includes(a.cmd) && !String(data.testo || '').trim()) { errore(`RIFIUTATO: ${a.cmd} vuole un testo che non sia vuoto. Non ho mandato niente.`); return 1; }
      const r = await risposta(t, data);
      if (r.outcome === 'ok') { scrivi(a.delCompito ? formattaFascicolo(r.reply) : testoDelCompito(a.cmd, r.reply || {})); return 0; }
      if (r.outcome === 'refused') { errore(`RIFIUTATO dal server: ${visibile(r.reason)}${r.detail ? `: ${visibile(r.detail)}` : ''}`); return 1; }
      errore(await guastoDelCanale(r, `guasto del canale delle routine (${r.reason}): non è arrivato niente.`)); return 3;
    }
    // Il compito che smista una domanda appena nata (#1790): come quello della risposta, la domanda la dice il biglietto.
    if (a.cmd === 'smista') {
      const t = await biglietto();
      if (!t) {
        errore('RIFIUTATO: «smista» vale col biglietto del compito che gestisce una domanda appena nata, e qui non ce n\'è uno.');
        return 1;
      }
      const data = { op: a.op };
      if (a.op === 'pubblica') {
        let testo;
        try { testo = a.file === '-' ? await stdin() : leggiFile(a.file); } catch (e) {
          errore(`RIFIUTATO: non leggo ${visibile(a.file)} (${visibile(e?.code || e?.message || e)}). Non ho mandato niente.`); return 1;
        }
        // Le opzioni con la stessa azione restano nell'ordine di chi chiedeva: chi lavora resta fidato (#2783). Il segno
        // va al server accanto alla domanda, come «provvisoria», e la validazione comune non lo vede.
        let stesseScelte;
        try {
          const g = JSON.parse(testo);
          if (g && typeof g === 'object' && !Array.isArray(g) && Object.hasOwn(g, 'stesseScelte')) {
            stesseScelte = g.stesseScelte;
            delete g.stesseScelte;
            testo = JSON.stringify(g);
          }
        } catch { /* il JSON rotto lo dice leggiDomandaJson */ }
        if (stesseScelte !== undefined && typeof stesseScelte !== 'boolean') { errore('RIFIUTATO: «stesseScelte» è true o false. Non ho mandato niente.'); return 1; }
        const letta = leggiDomandaJson(testo, { conOrigine: false, formaOwner: true });
        if (letta.errore) { errore(`RIFIUTATO: ${letta.errore}`); return 1; }
        data.domanda = letta.domanda;
        if (stesseScelte !== undefined) data.stesseScelte = stesseScelte;
        // Su una domanda che non ferma, l'opzione riscritta che il lavoro ha già fatto (#1790 r2): la validazione la ignora.
        const p = JSON.parse(testo).provvisoria;
        if (p !== undefined) {
          if (!Number.isInteger(p) || p < 0 || p >= letta.domanda.opzioni.length) {
            errore(`RIFIUTATO: «provvisoria» è l'indice (da 0 a ${letta.domanda.opzioni.length - 1}) dell'opzione che il lavoro ha già fatto. Non ho mandato niente.`); return 1;
          }
          data.provvisoria = p;
        }
      }
      for (const k of ['chiave', 'titolo', 'resoconto', 'richiesta', 'scelta', 'principio', 'di', 'tocca', 'visti']) if (a[k] !== undefined) data[k] = a[k];
      if (a.testo !== undefined) data.testo = a.testo === '-' ? await stdin() : a.testo;
      if (data.testo !== undefined && !String(data.testo).trim()) { errore(`RIFIUTATO: smista ${a.op} vuole un testo che non sia vuoto. Non ho mandato niente.`); return 1; }
      if (typeof data.testo === 'string' && data.testo.length > tettoSmista(a.op, 'testo')) {
        errore(`RIFIUTATO: il testo è lungo ${data.testo.length} caratteri, il massimo è ${tettoSmista(a.op, 'testo')}. Non ho mandato niente.`); return 1;
      }
      if (nonUnaRiga(a.op, data.testo)) { errore('RIFIUTATO: il testo di smista consiglio è una riga sola per l\'owner. Non ho mandato niente.'); return 1; }
      const r = await smistamento(t, data);
      if (r.outcome === 'ok') { scrivi(a.op === 'mostra' ? formattaFascicoloSmistamento(r.reply) : testoDelloSmistamento(a.op, r.reply || {})); return 0; }
      if (r.outcome === 'refused') { errore(`RIFIUTATO dal server: ${visibile(r.reason)}${r.detail ? `: ${visibile(r.detail)}` : ''}`); return 1; }
      errore(await guastoDelCanale(r, `guasto del canale delle routine (${r.reason}): non è arrivato niente.`)); return 3;
    }
    // Il registro (§3.6): col biglietto delle routine passa dal canale, che lo dà solo a chi lo può leggere.
    // Ogni lettura porta il biglietto della sessione: col token dell'owner è così che il server la riconosce, e le dà
    // sporco e segno riservato prima che il testo esca (SPEC-DOMANDE §5.1, #2027); anche con la chiave (#2027.3).
    const lettura = async (data) => {
      const s = await bigliettoLettura();
      return parla(s ? Object.assign(data, { biglietto: s }) : data);
    };
    // Senza l'opzione elenco e registro chiedono al server di tenersi i testi non fidati (#2983), e la sessione resta
    // pulita. Un server che li manda lo stesso (di prima) l'ha già sporcata: non si stampano, e lo si dice.
    const conTesti = a.testiNonFidati === true;
    const senzaTesti = conTesti ? {} : { senzaTestiNonFidati: true };
    const tenutiDalServer = (r) => conTesti || (r && r.senzaTestiNonFidati === true);
    const SERVER_DI_PRIMA = 'Il server ha mandato lo stesso i testi non fidati (è di una versione di prima): sono arrivati fin qui, quindi la sessione si sporca; non li stampo.';
    if (a.cmd === 'registro') {
      const t = await biglietto();
      if (t) {
        const r = await registroCanale(t, { parole: a.parole });
        if (r.outcome === 'ok') { scrivi(formattaRegistro(r.reply, { titolo: `Principi per «${visibile(a.parole)}»`, vuoto: 'nessun principio copre queste parole' })); return 0; }
        if (r.outcome === 'refused') { errore(`RIFIUTATO dal server: ${visibile(r.reason)}${r.detail ? `: ${visibile(r.detail)}` : ''}`); return 1; }
        errore(await guastoDelCanale(r, `guasto del canale delle routine (${r.reason}): non è arrivato niente.`)); return 3;
      }
      if (!(await conCredenziale())) return 1;
      const r = conChiave() ? await registroChiave(cred.passphrase, a.parole, senzaTesti) : await lettura(Object.assign({ op: 'registro', parole: a.parole }, senzaTesti));
      const voci = Array.isArray(r.voci) ? r.voci : [];
      const stampate = conTesti ? voci : voci.filter((v) => v && v.fiducia === 'fidato');
      const tenuti = tenutiDalServer(r);
      if (!tenuti && stampate.length < voci.length) errore(SERVER_DI_PRIMA);
      const riga = await sporcaPerLeDomande(sporca, `registro per «${visibile(a.parole).slice(0, 60)}»`, tenuti ? stampate : voci);
      if (riga) errore(riga);
      const tolte = conTesti ? 0 : (Number(r.nonFidateTolte) || 0) + voci.length - stampate.length;
      scrivi(formattaRegistro(Object.assign({}, r, { voci: stampate, nonFidateTolte: tolte }), {
        titolo: `Principi per «${visibile(a.parole)}»`, vuoto: 'nessun principio copre queste parole',
        notaTolte: (n) => `${n} ${n === 1 ? 'principio di una domanda non fidata non stampato' : 'principi di domande non fidate non stampati'} (in tutto il registro, non solo per queste parole): con ${OPZIONE_TESTI} escono anche quelli, e la sessione si sporca.`,
      }));
      return 0;
    }
    if (!(await conCredenziale())) return 1;
    // Il testo di una domanda non fidata è testo esterno: la sessione si sporca PRIMA di stamparlo (#1148).
    if (a.cmd === 'mostra') {
      const r = await lettura({ op: 'mostra', id: a.id });
      const dentro = (Array.isArray(r.assorbite) ? r.assorbite : []).filter((x) => x && x.senzaTesto !== true);
      const riga = await sporcaPerLeDomande(sporca, `letta ${visibile(a.id)}`, [r.domanda, ...dentro]);
      if (riga) errore(riga);
      scrivi(formattaDomanda(r.domanda, r.riferimenti, { assorbite: r.assorbite }));
      return 0;
    }
    if (a.cmd === 'elenco' && a.testata) {
      // Solo testate (#3140): niente testo scritto da altri esce, quindi niente biglietto nella lettura e niente sporco.
      const r = await parla(Object.assign(a.tutte ? { op: 'elenco', tutte: true } : { op: 'elenco' }, { senzaTestiNonFidati: true }));
      const tutte = Array.isArray(r.domande) ? r.domande : [];
      scrivi(formattaConteggi(conteggiDi(tutte.map((d) => D.senzaTestoNonFidato(d)), r.conteggi)));
      scrivi('');
      scrivi(testoTestataDomande(tutte));
      if (r.altre) scrivi(`\nCe ne sono altre oltre le prime ${tutte.length}: il server non le ha mandate tutte.`);
      return 0;
    }
    if (a.cmd === 'elenco') {
      const r = await lettura(Object.assign(a.tutte ? { op: 'elenco', tutte: true } : { op: 'elenco' }, senzaTesti));
      const tutte = Array.isArray(r.domande) ? r.domande : [];
      const viste = conTesti ? tutte : tutte.map((d) => D.senzaTestoNonFidato(d));
      const senzaTitolo = viste.filter((d) => d && d.senzaTesto === true).length;
      const tenuti = tenutiDalServer(r);
      if (!tenuti && tutte.some((d) => d && d.fiducia !== 'fidato' && d.senzaTesto !== true)) errore(SERVER_DI_PRIMA);
      const riga = await sporcaPerLeDomande(sporca, 'elenco delle domande', tenuti ? viste.filter((d) => d && d.senzaTesto !== true) : tutte);
      if (riga) errore(riga);
      scrivi(formattaConteggi(conteggiDi(viste, r.conteggi)));
      scrivi('');
      scrivi(formattaElenco(viste));
      if (r.altre) scrivi(`\nCe ne sono altre oltre le prime ${tutte.length}: il server non le ha mandate tutte.`);
      if (senzaTitolo) scrivi(`\n${senzaTitolo} ${senzaTitolo === 1 ? 'domanda non fidata senza titolo' : 'domande non fidate senza titolo'}: node scripts/domanda.mjs elenco ${OPZIONE_TESTI} stampa anche i titoli, e sporca la sessione.`);
      return 0;
    }
    // Col token del proprietario il server non distingue una sessione dall'owner: la sessione lo dice, col suo biglietto,
    // e le sue parole prendono la fiducia del biglietto invece di valere come dell'owner.
    const daSessione = async () => {
      const s = await perScrivere();
      if (conChiave()) return s ? { biglietto: s } : {};
      return s ? { sessione: true, biglietto: s } : { sessione: true };
    };
    if (a.cmd === 'archivia' || a.cmd === 'riapri') {
      const r = await parla(Object.assign({ op: a.cmd, id: a.id }, await daSessione()));
      scrivi(`OK: ${a.id} è ${visibile((r.domanda && r.domanda.stato) || '?')}.`);
      return 0;
    }
    if (a.cmd === 'rispondi') {
      if (a.testo === '-') a.testo = await stdin();
      const conTesto = typeof a.testo === 'string' && a.testo.trim() !== '';
      if (a.scelta === undefined && !conTesto) { errore(`RIFIUTATO: il testo per ${a.id} è vuoto e non hai scelto un'opzione. Non ho risposto.`); return 1; }
      let riferimenti = {};
      if (a.scelta !== undefined) {
        const m = await lettura({ op: 'mostra', id: a.id });
        const o = m.domanda && Array.isArray(m.domanda.opzioni) ? m.domanda.opzioni[a.scelta] : null;
        if (!o) { errore(`RIFIUTATO: ${a.id} non ha l'opzione ${a.scelta + 1}. Non ho risposto.`); return 1; }
        if (soloDaFilo(o.azione)) {
          errore(`RIFIUTATO: l'opzione ${a.scelta + 1} di ${a.id} vale solo dalla finestra di Filo (Gestione, Domande): da qui non la applico.`);
          return 1;
        }
        riferimenti = m.riferimenti || {};
      }
      const data = Object.assign({ op: 'rispondi', id: a.id }, await daSessione());
      if (a.scelta !== undefined) data.scelta = a.scelta;
      if (conTesto) data.testo = a.testo;
      const r = await parla(data);
      const detto = esitoRisposta(r.esito, Object.assign({}, riferimenti, r.riferimenti), { conScelta: a.scelta !== undefined });
      const stato = (r.domanda && r.domanda.stato) || '?';
      scrivi(`OK: ${a.id} è ${visibile(stato)}; ${detto.riga}.`);
      if (stato === 'aperta' && a.scelta === undefined) scrivi(`Le opzioni restano da scegliere: node scripts/domanda.mjs rispondi ${a.id} --scelta N (queste parole arrivano a chi riprende il lavoro).`);
      const dentro = r.domanda && Array.isArray(r.domanda.assorbite) ? r.domanda.assorbite : [];
      if (stato === 'chiusa' && a.scelta !== undefined && dentro.length) {
        scrivi(`La scelta vale solo per questa domanda: ${dentro.map(visibile).join(', ')}, che assorbe, ${dentro.length === 1 ? 'resta chiusa' : 'restano chiuse'} senza una risposta (node scripts/domanda.mjs riapri D-n).`);
      }
      if (detto.avviso) errore(detto.avviso);
      return 0;
    }
    if (a.cmd === 'consiglio') {
      const daMandare = [];
      const riferimentiDi = {};
      let rifiutate = 0;
      for (const id of a.ids) {
        const { domanda, riferimenti } = await lettura({ op: 'mostra', id });
        riferimentiDi[id] = riferimenti || {};
        const c = domanda && domanda.consiglio;
        const o = c && Array.isArray(domanda.opzioni) ? domanda.opzioni[c.opzione] : null;
        if (!o) { errore(`${id}: nessun consiglio da applicare.`); rifiutate++; continue; }
        if (soloDaFilo(o.azione)) { errore(`${id}: il consiglio vale solo dalla finestra di Filo (Gestione, Domande).`); rifiutate++; continue; }
        daMandare.push(id);
      }
      if (!daMandare.length) { errore('RIFIUTATO: nessun consiglio applicabile da qui.'); return 1; }
      const r = await parla(Object.assign({ op: 'consiglio', ids: daMandare }, await daSessione()));
      // Ogni esito si dice come quello della risposta singola (#1790.1): una ripresa accodata non è «fatto».
      for (const e of Array.isArray(r.esiti) ? r.esiti : []) {
        const detto = e.ok && e.esito && typeof e.esito === 'object' ? esitoRisposta(e.esito, riferimentiDi[e.id] || {}, { conScelta: true }).riga : '';
        scrivi(`${visibile(e.id)}: ${e.ok ? (detto || `fatto${e.etichetta ? `, ${visibile(e.etichetta)}` : ''}`) : `non applicato (${visibile(e.errore || '?')}${e.dettaglio ? `: ${visibile(e.dettaglio)}` : ''})`}`);
      }
      return rifiutate ? 1 : 0;
    }
  } catch (e) {
    errore(visibile(e?.message || e));
    return 1;
  }
  errore(USO);
  return 1;
}

const isMain = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  // Le ricette dei worker lo nominano (#1241): i comandi che stampa portano alla copia fissata degli strumenti.
  absolutizeOutput(process.env.FILO_REPO_ROOT ? resolve(process.env.FILO_REPO_ROOT) : '');
  esegui(process.argv.slice(2)).then((code) => process.exit(code));
}
