// claude-feedback.mjs — APRIRE un feedback da una sessione locale di Claude.
//
// PERCHÉ ESISTE
//   In locale owner e Claude trovano problemi che vanno messi in coda come
//   qualunque altro lavoro. Prima da qui non c'era modo di aprirne uno:
//   `owner-feedback.mjs` aggiorna solo feedback che esistono già, e depositarne
//   uno passando dall'app lo avrebbe fatto arrivare come un utente anonimo
//   qualunque — perdendo la PROVENIENZA, che è l'informazione per cui i
//   mittenti sono stati separati (agente esploratore, automazioni in cloud,
//   rilievi residui).
//
//   Qui il feedback nasce firmato `local:claude`: "Claude che lavora sulla
//   macchina dell'owner". In dashboard si legge come categoria propria — né
//   esploratore né automazione cloud — perché il contesto in cui nasce è
//   diverso da entrambi.
//
// COL TOKEN DELL'OWNER, SEMPRE (#595, #908)
//   Si usa la STESSA strada dell'app (`src/shared/feedback.js`), testo cifrato
//   verso l'owner, con la create autenticata che porta `senderProof: 'admin'`:
//   senza quella prova il prefisso `local:` lo può scrivere chiunque. Porta l'impronta del biglietto della sessione
//   (`bigliettoLocale`, #1148): la fiducia la decide il server da lì; senza, nasce fidato ma non come scritto dall'owner. Com'è nato
//   lo rilegge dal documento e lo dice col perché, prima di uscire (#3143, lib/fiducia-alla-nascita.mjs). Chi lo
//   lavora si sceglie ogni volta: `--locale` mette il segno `localOnly` (il
//   lavoro di questa sessione: nessuna routine lo prende), `--non-locale` lo apre per le routine. Fidati,
//   tutti e due saltano i giudici e vanno In coda, il primo con l'etichetta «server». Una routine non lo usa. Senza scelta
//   non parte niente. Senza token (o col token rifiutato) non parte niente:
//   da anonimo sarebbe un feedback d'utente. `--priorita` nasce col documento.
//
// USO
//   node scripts/claude-feedback.mjs "<titolo>" "<testo>" --locale|--non-locale
//                                                         [--server]
//                                                         [--priorita 0..3]
//                                                         [--url <indirizzo>]
//                                                         [--allega <file>]…
//                                                         [--aspetta 676,663.2]
//                                                         [--sostituisce 3070]
//                                                         [--sicurezza]
//                                                         [--dry-run]
//
//   `--sicurezza` (#3790): il testo spiega una falla. Alla chiusura in bacheca va solo un titolo senza dettagli.
//
//   Gli allegati salgono tutti prima che il feedback nasca: uno che manca dopo tre tentativi non lo fa nascere (#3137).
//   `--sostituisce N`: nato il nuovo, ritira N (owner-feedback.mjs --ritira) e gli passa chi aspettava N.
//
//   `--allega` (ripetibile, al più 5): un documento che viaggia CON il feedback,
//   cifrato per l'owner come il testo. È la strada per una spec o un log che
//   nel testo non entra (tetto ~6000 caratteri): il server la apre con la sua
//   chiave e la consegna ai giudici e alle routine come testo. Ammessi i tipi
//   dell'allowlist del cancello degli allegati (md, txt, log, json, csv, tsv, yaml, pdf,
//   immagini); un tipo diverso è un errore d'uso, non un feedback sospetto.
//   node scripts/claude-feedback.mjs "<titolo>" -          ← testo da stdin
//
//   `--aspetta` (#903): nasce aspettando quei feedback; nessuna routine lo prende finché non sono tutti fusi.
//   Numeri inesistenti e più di venti si rifiutano prima di aprire.
//
//   `--pacchetto` non apre niente: le unioni le chiede il manutentore (#2270, FEEDBACK-STATES.md § 3a).
//
// USCITE (distinte apposta: chi lancia lo script deve poter distinguere
// "non l'ho scritto io male" da "il server non c'è")
//   0  fatto           — il feedback è stato depositato
//   1  uso sbagliato   — mancano titolo o testo
//   3  rifiutato       — il server ha detto no (regole, campi, duplicato), o manca il token admin
//   4  non raggiungibile — rete assente, timeout, guasto del server

import { readFileSync, statSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRIORITA_AMMESSE, parsePriorita } from './lib/priorita.mjs';
import { trovaBiglietto } from './lib/biglietto-locale.mjs';
import { avvisoDiNascita, leggiNascita } from './lib/fiducia-alla-nascita.mjs';
// Moduli IIFE: importarli li registra su globalThis.
import '../src/shared/feedbackThread.js';
// La PUBBLICA va caricata PRIMA della cifratura, come in owner-feedback.mjs:
// senza, il gate risulta spento e il testo verrebbe scritto IN CHIARO su un
// documento a lettura pubblica.
import '../src/shared/feedbackPublicKey.js';
import '../src/shared/feedbackCrypto.js';
import '../src/shared/feedbackClientIdHash.js';
import '../src/shared/feedback.js';
import '../src/shared/feedbackAttachTypes.js';
import '../src/shared/feedbackImage.js';
import '../src/shared/feedbackStatus.js';
import '../src/shared/feedbackAttese.js';
import './lib/freno-letture.mjs';
import { risolviFeedback } from './lib/pratica-locale.mjs';
import { isRoutineInstance } from './lib/routine-role.mjs';

const THREAD = globalThis.SN_FEEDBACK_THREAD;
const FB = globalThis.SN_FEEDBACK;

/** Il mittente con cui si firma una sessione locale. Fonte unica: shared. */
export const CLIENT_ID = (THREAD && THREAD.LOCAL_CLIENT_ID) || 'local:claude';

// Tipo dichiarato per estensione dalla lista unica dei tipi di allegato (src/shared/feedbackAttachTypes.js), a cui
// resta allineato il cancello degli allegati del server (filo-security, cancelloAllegati): fuori da lì il feedback
// diventerebbe `suspicious_file`, meglio fermarsi prima.
const ATTACH = globalThis.SN_FEEDBACK_ATTACH;
export const MAX_ALLEGATI = 5;
export const MAX_ALLEGATO_BYTES = 4 * 1024 * 1024; // lo storage rifiuta oltre

/** Il tipo di un allegato dal nome, o '' se non è ammesso. PURA. */
export function mimeDiAllegato(nome) {
  return ATTACH.mimeDaEstensione(extname(String(nome || '')).slice(1));
}

/**
 * Legge un file da allegare nella forma che `SN_FEEDBACK.submit` si aspetta
 * ({ name, type, dataUrl }). Lancia con un messaggio d'uso se il file manca,
 * è troppo grande o ha un tipo non ammesso.
 */
export function leggiAllegato(percorso) {
  const p = resolve(String(percorso || ''));
  let size;
  try { size = statSync(p).size; } catch (_) { throw new Error(`allegato non trovato: ${percorso}`); }
  const name = basename(p);
  const type = mimeDiAllegato(name);
  if (!type) throw new Error(`allegato di tipo non ammesso: ${name} (ammessi: ${[...ATTACH.IMAGE_EXT, ...ATTACH.DOC_EXT].join(', ')})`);
  if (size > MAX_ALLEGATO_BYTES) throw new Error(`allegato troppo grande: ${name} (max 4 MB)`);
  if (size === 0) throw new Error(`allegato vuoto: ${name}`);
  const b64 = readFileSync(p).toString('base64');
  return { name, type, dataUrl: `data:${type};base64,${b64}` };
}

export const EXIT = Object.freeze({
  FATTO: 0,
  USO: 1,
  RIFIUTATO: 3,
  IRRAGGIUNGIBILE: 4,
});

/**
 * Un guasto di RETE o un errore del SERVER, o un rifiuto?
 *
 * PURA. È la distinzione che rende utili i codici d'uscita: se il feedback è
 * stato rifiutato, riprovare identico non serve a niente; se il server non si
 * raggiungeva, riprovare è esattamente la cosa giusta. Confonderli significa
 * far ritentare all'infinito un testo che non passerà mai, o far buttare via
 * un ritrovamento per una connessione caduta.
 *
 * @param {Error|string} err
 * @returns {number} uno di EXIT.RIFIUTATO | EXIT.IRRAGGIUNGIBILE
 */
export function exitCodeForError(err) {
  const msg = String((err && err.message) || err || '');
  // #602 — la cifratura che non si può fare è un NO definitivo, non una rete
  // caduta: riprovare non cambia niente finché la copia dell'app resta com'è.
  // Senza questa riga cadeva nel ramo "riprova" qui sotto, e chi lancia lo
  // script a ripetizione ci sarebbe rimasto dentro.
  if (err && err.cifratura === true) return EXIT.RIFIUTATO;
  // Rifiuto esplicito del server: le regole non hanno accettato il documento
  // (403), il documento era malformato (400) o esisteva già (409).
  if (/\((400|401|403|404|409|422)\)/.test(msg)) return EXIT.RIFIUTATO;
  // Sovraccarico o guasto del server: è la stessa famiglia di "riprova".
  if (/\((408|429|5\d\d)\)/.test(msg)) return EXIT.IRRAGGIUNGIBILE;
  // Rete: fetch fallita, DNS, timeout, socket chiusa.
  return EXIT.IRRAGGIUNGIBILE;
}

// La regola della priorità a riga di comando è una sola, condivisa con owner-feedback (--priorita).
export { PRIORITA_AMMESSE, parsePriorita };

/**
 * Cosa il feedback porta del biglietto della sessione `b`. PURA. Un testo forse non fidato rimasto solo in locale il
 * server non lo vede, e `nonFidato` porta scritti di chi non è fidato (SPEC-DOMANDE § 1.3): lì il biglietto va per il
 * solo segno riservato, che non dà fiducia. Col web rimasto in locale il biglietto non parte: darebbe il segno
 * dell'owner (#4388). Il segno riservato che il server non può leggere si dichiara (#2027.4).
 */
export function campiDelBiglietto(b, { nonFidato = '' } = {}) {
  if (!b || !b.fp) return {};
  if (b.inAttesa || nonFidato) return Object.assign({ bigliettoDelSegno: b.fp }, b.riservatoInAttesa ? { riservatoDichiarato: true } : {});
  if (b.esterneInAttesa) return b.riservatoInAttesa || !b.stato || b.stato.riservato === true ? { riservatoDichiarato: true } : {};
  return Object.assign({ bigliettoLocale: b.fp }, b.riservatoInAttesa ? { riservatoDichiarato: true } : {});
}

/**
 * Gli allegati salgono tutti prima che il feedback nasca (#3137): un guasto di rete si riprova, con una pausa che cresce, e
 * un allegato che dopo i tentativi manca non fa nascere niente. Oggetto: i test tolgono la pausa.
 */
export const caricamento = {
  tentativi: 3,
  pausa(i) { return new Promise((r) => setTimeout(r, i === 1 ? 2000 : 5000)); },
};

/** Il rifiuto di un allegato che non è salito: nome del file, motivo, tentativi. PURA. */
export function motivoAllegatiMancanti(falliti) {
  const elenco = (Array.isArray(falliti) ? falliti : [])
    .map((f) => `${f.name} (${f.reason}${f.permanente ? '' : `, ${caricamento.tentativi} tentativi`})`).join(', ');
  return `allegato non caricato: ${elenco}. Non ho aperto niente: rilancia lo stesso comando`;
}

/**
 * Deposita il feedback. Ritorna { ok, id, seq } oppure { ok:false, ... }.
 *
 * `seq`, il numero leggibile (#N), qui è null: lo dà il server dopo la nascita
 * (#4489), e `main` lo legge con `nascita.leggi`.
 */
export async function apri({ titolo, testo, url = '', priorita = null, allegati = [], dryRun = false, idToken = '', locale = true, sicurezza = false, biglietto = null, attese = [] } = {}) {
  const name = String(titolo || '').trim();
  const text = String(testo || '').trim();
  if (!name) return { ok: false, uso: true, motivo: 'titolo mancante' };
  if (!text) return { ok: false, uso: true, motivo: 'testo mancante' };

  if (dryRun) {
    return { ok: true, dryRun: true, id: '', seq: null, clientId: CLIENT_ID, name, priorita, allegati: allegati.length, locale, attese };
  }
  if (!idToken) {
    return { ok: false, codice: EXIT.RIFIUTATO, motivo: 'manca il token admin: senza la prova del mittente il feedback sarebbe di un utente. Rigenera le credenziali: node scripts/admin-login.mjs' };
  }

  // Il biglietto della sessione: col server giù le letture rimaste qui decidono cosa porta il feedback.
  const b = biglietto || await trovaBiglietto().catch(() => null);
  let res;
  try {
    res = await FB.submit({
      text,
      url: String(url || ''),
      // `name` è il titolo breve: nell'app lo genera un modello, qui lo scrive
      // chi apre il feedback (che il problema ce l'ha davanti).
      name: name.slice(0, 200),
      title: '',
      userAgent: `filo-locale/${process.platform} node-${process.versions.node}`,
      clientId: CLIENT_ID,
      // Le immagini vanno nel campo delle immagini, come dall'app: è quello che
      // i giudici guardano (le vedono direttamente). Il resto sono documenti.
      images: (Array.isArray(allegati) ? allegati : []).filter((a) => a.type.startsWith('image/')),
      files: (Array.isArray(allegati) ? allegati : []).filter((a) => !a.type.startsWith('image/')),
    }, {
      idToken, soloAdmin: true,
      tuttiGliAllegati: true, tentativi: caricamento.tentativi, pausa: (i) => caricamento.pausa(i),
      // Nasce col documento: il server alla nascita la vede e non la fa decidere al giudice (#914).
      ...(Number.isInteger(priorita) ? { priority: priorita } : {}),
      ...(locale ? { localOnly: { by: CLIENT_ID, at: Date.now() } } : {}),
      ...(Array.isArray(attese) && attese.length ? { waitsFor: attese } : {}),
      ...(sicurezza ? { sicurezza: true } : {}),
      ...campiDelBiglietto(b),
    });
  } catch (e) {
    if (e && e.name === 'ErroreAllegati') {
      return { ok: false, motivo: motivoAllegatiMancanti(e.allegatiFalliti), codice: e.permanente ? EXIT.RIFIUTATO : EXIT.IRRAGGIUNGIBILE };
    }
    return { ok: false, motivo: String((e && e.message) || e), codice: exitCodeForError(e) };
  }
  const caricati = ((res && res.files) || []).length + ((res && res.images) || []).length;
  return {
    ok: true, id: res.id, seq: res.seq, clientId: CLIENT_ID, name, allegati: caricati,
    senderProof: (res && res.senderProof) || '', locale: !!(res && res.localOnly), attese,
    priorita: Number.isInteger(priorita) && res && res.senderProof === 'admin' ? priorita : null,
    sicurezza: !!(sicurezza && res && res.senderProof === 'admin'),
    biglietto: b && b.fp ? (b.fiducia === 'fidato' ? 'pulito' : 'sporco') : 'assente',
    datiBiglietto: b || null,
  };
}

/** Com'è nato il feedback, letto dal documento dopo che il server l'ha scritto. Oggetto: i test lo sostituiscono. */
export const nascita = {
  leggi(id, idToken) { return leggiNascita(id, idToken); },
};

/**
 * Il token admin dell'owner: { idToken } oppure { idToken: '', motivo }.
 * Oggetto e non funzione perché i test lo sostituiscono: il vero va in rete.
 */
export const credenziale = {
  async ottieni() {
    const { findAdminRefreshToken, mintIdToken } = await import('./lib/firestore-auth.mjs');
    const rt = findAdminRefreshToken();
    if (!rt) return { idToken: '', motivo: 'nessuna credenziale admin su questa macchina' };
    try {
      return { idToken: await mintIdToken(rt) };
    } catch (e) {
      return { idToken: '', motivo: String((e && e.message) || e) };
    }
  },
};

/**
 * I numeri di `--aspetta` → [{ id, num }], con le regole di Gestione (SN_FB_ATTESE.valida): un feedback che nasce non
 * può aspettare sé stesso né chiudere un giro, quindi restano i numeri inesistenti e il tetto. Oggetto: i test lo sostituiscono.
 */
export const attese = {
  async risolvi(testo, idToken) {
    const ATT = globalThis.SN_FB_ATTESE;
    const letti = ATT.leggiNumeri(testo);
    if (!letti.ok || !letti.numeri.length) return letti.ok ? { ok: true, attese: [] } : letti;
    const { FIRESTORE_BASE } = await import('./lib/firestore-auth.mjs');
    return ATT.valida({
      id: '', numeri: letti.numeri,
      risolvi: async (n) => {
        const r = await risolviFeedback(n, { bearer: idToken, base: FIRESTORE_BASE });
        if (r.ok) return r.id;
        if (/^nessun feedback/.test(r.motivo)) return null;
        throw new Error(r.motivo);
      },
      leggiAttese: async () => new Map(),
    });
  },
};

/**
 * `--sostituisce N` (#3137): il ritiro di owner-feedback.mjs, provato a vuoto prima di aprire e fatto dopo la nascita
 * intera del nuovo. Oggetto: i test lo sostituiscono.
 */
export const sostituzione = {
  async prova(rif, idToken) {
    const of = await import('./owner-feedback.mjs');
    const r = await of.idDelFeedback(rif, { bearer: idToken });
    if (!r.ok) return r;
    return { ...(await of.ritira(r.id, { bearer: idToken, dryRun: true })), id: r.id };
  },
  async ritira(id, idToken, nuovo) {
    const of = await import('./owner-feedback.mjs');
    return of.ritira(id, { bearer: idToken, sostitutoNato: nuovo });
  },
};

/** Le righe del ritiro di chi è sostituito, a vuoto prima di aprire o dopo. PURA. */
export function righeSostituzione(rif, r, { dryRun = false, nuovo = '' } = {}) {
  const n = `#${String(rif).replace(/^#+/, '')}`;
  const dip = Array.isArray(r && r.dipendenti) ? r.dipendenti : [];
  const ATT = globalThis.SN_FB_ATTESE;
  const righe = [dryRun
    ? `(prova a vuoto) poi ritirerei ${n}: ${r.from} → archived, motivo «ritirato», nota «Ritirato dalla sessione che l'ha aperto, sostituito da #<nuovo>.»`
    : `${n} ritirato: archiviato con la nota «${r.nota}». L’owner lo ritrova in Gestione, fra gli archiviati.`];
  if (dip.length) righe.push(`${dryRun ? 'Passerebbero' : 'Passate'} al nuovo${nuovo ? ` (${nuovo})` : ''} le attese di ${ATT.testoAttese(dip)}.`);
  if (r && r.senzaBiglietto) righe.push(`${n} non registra la sessione che l’ha aperto: lo poteva ritirare qualunque sessione locale.`);
  return righe;
}

// Le unioni hanno una strada sola, il pacchetto del manutentore (#2270): `--pacchetto` non apre niente e lo dice.
export const PACCHETTO_TOLTO = 'RIFIUTATO: --pacchetto non c’è più: le unioni le chiede il manutentore (npm run manutentore -- pacchetto 812,815), '
  + 'che fa nascere un pacchetto col testo del server e assorbe gli originali. Non ho aperto niente.';

// ─── CLI ─────────────────────────────────────────────────────────────────────

const isMain = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));

function leggiStdin() {
  try { return readFileSync(0, 'utf8'); } catch (_) { return ''; }
}

const SENZA_SCELTA = [
  'RIFIUTATO: manca chi lo lavora, e non ho aperto niente. Rilancia con una delle due:',
  '  --non-locale  una segnalazione per le routine (un problema da mettere in coda);',
  '  --locale      il lavoro di questa sessione: nessuna routine lo prende, e la chiusura col suo numero salta L5.',
].join('\n');

// #914: da qui il feedback nasce dell'owner (prova admin) e salta i giudici; una routine apre i suoi dal canale,
// che li firma col biglietto, e non apre mai lavoro locale.
const IN_ROUTINE = [
  'RIFIUTATO: sei una routine, e da qui non apro niente: un feedback nato qui salterebbe i giudici come uno dell\'owner.',
  '  Un ritrovamento: node scripts/routine-channel.mjs deliver feedback --name "…" --text "…"',
  '  Un lavoro che chiede il server: node scripts/routine-channel.mjs deliver status --status design --reason locale --notes "perché"',
].join('\n');

/** Siamo dentro una routine? Oggetto e non funzione, come `credenziale`, perché i test lo sostituiscono. */
export const ambiente = {
  routine() { return isRoutineInstance(resolve(fileURLToPath(import.meta.url), '..', '..')); },
};

/** Chi lo prende, detto dopo l'apertura. Un lavoro server non fidato non lo prende nessuna routine (#2217). PURA. */
export function rigaAperto({ soloLocale = false, server = false, r = {} } = {}) {
  const ref = r.seq || r.id;
  if (soloLocale) return `Lavoro locale: nessuna routine lo prende. Legalo al ramo con verify-local start --feedback ${ref} (o npm run finish -- --feedback ${ref}).`;
  if (!server) return 'Aperto per le routine.';
  return r.biglietto !== 'sporco'
    ? 'Aperto come lavoro server: lo prendono le routine dei lavori server, se in Automazioni sono accese.'
    : 'Aperto come lavoro server, non fidato: dopo i giudici va nei Ricevuti a chiedere la fiducia, e col tuo timbro lo prendono i lavori server.';
}

function uso() {
  console.error('Uso: node scripts/claude-feedback.mjs "<titolo>" "<testo>" --locale|--non-locale [--server] [--priorita 0..3] [--url <indirizzo>] [--allega <file>]… [--aspetta 676,663.2] [--sostituisce 3070] [--sicurezza] [--dry-run]');
  console.error('     --sicurezza: il testo spiega una falla, e in bacheca va solo un titolo senza dettagli.');
  console.error('     --sostituisce N: aperto il nuovo, con tutti gli allegati, ritira N (aperto da questa sessione) e gli passa chi aspettava N.');
  console.error('     Le unioni non si aprono da qui: le chiede il manutentore (npm run manutentore -- pacchetto 812,815).');
  console.error('     --non-locale lo apre per le routine; --locale è il lavoro di questa sessione, e nessuna routine lo prende.');
  console.error('     --server (anche con --non-locale): il lavoro tocca il codice del server, e lo prendono i lavori server.');
  console.error('     "<testo>" può essere "-" per leggerlo da stdin.');
  console.error('     Da npm, opzione e valore attaccati: npm run feedback:apri -- "t" "x" --allega=spec.md');
}

export async function main(argvIn) {
  let argv = Array.isArray(argvIn) ? [...argvIn] : [];
  const flag = (nome) => {
    const i = argv.indexOf(`--${nome}`);
    return i === -1 ? undefined : argv[i + 1];
  };
  if (argv.includes('--help') || argv.includes('-h')) { uso(); return EXIT.FATTO; }
  if (ambiente.routine()) { console.error(IN_ROUTINE); return EXIT.RIFIUTATO; }
  // Quello che non capisco lo dico, e non apro niente (feedback #565): il
  // controllo sta in un posto solo, scripts/lib/argomenti.mjs. Le opzioni che
  // npm si è mangiato le riprendiamo dall'ambiente invece di rifiutare una
  // riga che chi l'ha scritta considera giusta.
  const { controllaArgomenti, argomentiDaNpm, espandiUguali, opzioneStorpiata, avvisoTrattinoDaNpm } = await import('./lib/argomenti.mjs');
  const OPZ = {
    opzioni: ['--priorita', '--url', '--allega', '--locale', '--non-locale', '--server', '--lavoro-server', '--aspetta', '--pacchetto', '--sostituisce', '--sicurezza', '--dry-run'],
    conValore: ['--priorita', '--url', '--allega', '--aspetta', '--pacchetto', '--sostituisce'],
    ripetibili: ['--allega'],
  };
  argv = espandiUguali(argv, OPZ.conValore);
  const storpiata = opzioneStorpiata(process.env, OPZ.opzioni);
  if (storpiata) {
    console.error(`RIFIUTATO: ${storpiata}`);
    uso();
    return EXIT.USO;
  }
  const daNpm = argomentiDaNpm(process.env, OPZ);
  if (daNpm.errore) {
    console.error(`RIFIUTATO: ${daNpm.errore}`);
    uso();
    return EXIT.USO;
  }
  if (daNpm.nota) { console.error(daNpm.nota); argv = [...argv, ...daNpm.args]; }
  const male = controllaArgomenti(argv, OPZ);
  if (male) {
    console.error(`RIFIUTATO: ${male}`);
    uso();
    return EXIT.USO;
  }
  // Chi lo lavora si dice sempre: senza scelta, una segnalazione per le routine nasceva lavoro locale e non la
  // prendeva nessuno (verifica di #908, giro 6). Un errore d'uso costa una riga; un feedback perso no.
  const soloLocale = argv.includes('--locale');
  // `--server` è il segno «lavoro server» (`localOnly`, lo stesso di --locale) anche accanto a --non-locale (#2217).
  const server = argv.includes('--server') || argv.includes('--lavoro-server');
  const nonLocale = argv.includes('--non-locale');
  if ((soloLocale && nonLocale) || (!soloLocale && !nonLocale && !server)) {
    console.error(soloLocale ? 'RIFIUTATO: --locale e --non-locale insieme: scegline uno. Non ho aperto niente.' : SENZA_SCELTA);
    uso();
    return EXIT.USO;
  }
  const locale = soloLocale || server;
  const prioritaRaw = flag('priorita');
  const url = flag('url');
  const dryRun = argv.includes('--dry-run');
  // `--allega` è ripetibile: si raccolgono tutti i valori.
  const percorsiAllegati = argv.flatMap((a, i) => (a === '--allega' && argv[i + 1] !== undefined ? [argv[i + 1]] : []));

  // I posizionali si contano per POSTO, non per valore: prima si toglievano le
  // parole «uguali al valore di un'opzione», e una parola del testo scritta
  // identica all'indirizzo passato spariva dal corpo senza dire niente — un
  // taglio muto sul testo di chi segnala (feedback #565).
  const CON_VALORE = new Set(OPZ.conValore);
  const posizionali = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    // Per nome esatto: «-- vedi sotto» passa il controllo come testo, e qui non deve sparire (#878).
    if (OPZ.opzioni.includes(a)) { if (CON_VALORE.has(a)) i += 1; continue; }
    posizionali.push(a);
  }
  const titolo = posizionali[0];
  let testo = posizionali.slice(1).join(' ');
  // Solo su "-" esplicito: leggere stdin "quando non è un terminale" fa
  // restare lo strumento appeso ogni volta che lo lancia qualcosa che non è
  // una shell interattiva (un test, uno script) e che stdin non lo chiuderà mai.
  if (testo === '-') testo = leggiStdin();

  const p = parsePriorita(prioritaRaw);
  if (!p.ok) { console.error(`RIFIUTATO: ${p.motivo}`); return EXIT.USO; }
  const aspettaRaw = flag('aspetta');
  if (argv.includes('--aspetta') && !String(aspettaRaw || '').trim()) { console.error('RIFIUTATO: --aspetta vuole i numeri (--aspetta 676,663.2). Non ho aperto niente.'); return EXIT.USO; }
  const numeriAttesa = globalThis.SN_FB_ATTESE.leggiNumeri(aspettaRaw || '');
  if (!numeriAttesa.ok) { console.error(`RIFIUTATO: --aspetta: ${numeriAttesa.motivo}. Non ho aperto niente.`); return EXIT.USO; }
  if (argv.includes('--pacchetto')) { console.error(PACCHETTO_TOLTO); return EXIT.USO; }

  if (percorsiAllegati.length > MAX_ALLEGATI) {
    console.error(`USO: al più ${MAX_ALLEGATI} allegati`);
    return EXIT.USO;
  }
  let allegati;
  try { allegati = percorsiAllegati.map(leggiAllegato); }
  catch (e) { console.error(`USO: ${e.message}`); return EXIT.USO; }
  // La credenziale si chiede solo quando c'è davvero qualcosa da depositare:
  // un errore d'uso o una prova a vuoto non toccano la rete.
  const deposita = !dryRun && Boolean(String(titolo || '').trim() && String(testo || '').trim());
  const cred = deposita ? await credenziale.ottieni() : { idToken: '' };
  if (deposita && !cred.idToken) {
    console.error(`RIFIUTATO: ${cred.motivo || 'nessun token admin'}. Senza la prova del mittente non apro niente: node scripts/admin-login.mjs`);
    return EXIT.RIFIUTATO;
  }
  // Le attese si controllano prima di aprire: un numero sbagliato non deve lasciare dietro un feedback senza.
  let listaAttese = [];
  if (deposita && numeriAttesa.numeri.length) {
    let v;
    try { v = await attese.risolvi(numeriAttesa.numeri, cred.idToken); } catch (e) { v = { ok: false, motivo: `lettura dei numeri fallita: ${String((e && e.message) || e)}`, rete: true }; }
    if (!v.ok) { console.error(`RIFIUTATO: --aspetta: ${v.motivo}. Non ho aperto niente.`); return v.rete ? EXIT.IRRAGGIUNGIBILE : EXIT.RIFIUTATO; }
    listaAttese = v.attese;
  }
  // --sostituisce (#3137): chi è sostituito si controlla prima di aprire, e si ritira solo se il nuovo nasce intero.
  let sostituito = null;
  if (argv.includes('--sostituisce')) {
    const raw = flag('sostituisce');
    const letto = globalThis.SN_FB_ATTESE.leggiNumeri(raw || '');
    if (!letto.ok || letto.numeri.length !== 1) { console.error(`RIFIUTATO: --sostituisce vuole un numero di feedback (--sostituisce 3070), non «${String(raw || '').slice(0, 30)}». Non ho aperto niente.`); return EXIT.USO; }
    const token = cred.idToken || (await credenziale.ottieni()).idToken;
    if (!token) { console.error('RIFIUTATO: --sostituisce legge il feedback da ritirare, e senza token admin non si legge: node scripts/admin-login.mjs. Non ho aperto niente.'); return EXIT.RIFIUTATO; }
    let p;
    try { p = await sostituzione.prova(letto.numeri[0], token); } catch (e) { p = { ok: false, rete: true, motivo: `lettura fallita: ${String((e && e.message) || e)}` }; }
    if (!p.ok) { console.error(`RIFIUTATO: --sostituisce #${letto.numeri[0]}: ${p.motivo}. Non ho aperto niente.`); return p.rete ? EXIT.IRRAGGIUNGIBILE : EXIT.RIFIUTATO; }
    sostituito = { num: letto.numeri[0], token, prova: p };
  }
  const sicurezza = argv.includes('--sicurezza');
  const r = await apri({ titolo, testo, url, priorita: p.valore, allegati, dryRun, idToken: cred.idToken, locale, sicurezza, attese: listaAttese });
  if (!r.ok) {
    console.error(`${r.uso ? 'USO' : 'RIFIUTATO'}: ${r.motivo}`);
    const daNpmSparito = r.uso && /mancante$/.test(r.motivo) ? avvisoTrattinoDaNpm(process.env) : '';
    if (daNpmSparito) console.error(daNpmSparito);
    if (r.uso) uso();
    return r.uso ? EXIT.USO : (r.codice || EXIT.RIFIUTATO);
  }
  if (r.dryRun) {
    console.log(`(prova a vuoto) aprirei "${r.name}" come ${r.clientId}, ${soloLocale ? 'lavoro locale' : server ? 'lavoro server' : 'per le routine'}${p.valore != null ? `, priorità ${p.valore}` : ''}${sicurezza ? ', col segno «problema di sicurezza»' : ''}${r.allegati ? `, con ${r.allegati} allegati` : ''}${numeriAttesa.numeri.length ? `, che aspetta ${numeriAttesa.numeri.map((n) => `#${n}`).join(', ')}` : ''}.`);
    if (sostituito) for (const riga of righeSostituzione(sostituito.num, sostituito.prova, { dryRun: true })) console.log(riga);
    return EXIT.FATTO;
  }

  // Numero e fiducia li scrive il server appena il feedback nasce. Il numero è quello che l'owner userà per parlarne: se
  // manca lo si dice, fingere che ci sia manderebbe a cercare un "#" che non esiste.
  const nato = await nascita.leggi(r.id, cred.idToken).catch(() => null);
  if (!r.seq && nato && nato.seq) r.seq = nato.seq;
  console.log(r.seq
    ? `OK: feedback #${r.seq} aperto (${r.id}), mittente ${r.clientId}.`
    : `OK: feedback aperto (${r.id}), mittente ${r.clientId}. Il server non gli ha ancora dato il numero: arriva da solo entro una decina di minuti, e lo leggi con npm run feedback -- ${r.id}`);
  console.log(rigaAperto({ soloLocale, server, r }));
  // Detto alla nascita, non al clic dell'owner su «Segna fidato» (#3143).
  console.log(avvisoDiNascita({ nato, biglietto: r.datiBiglietto }));

  if (r.attese && r.attese.length) console.log(`Aspetta ${globalThis.SN_FB_ATTESE.testoAttese(r.attese)}: nessuna routine lo prende finché non sono tutti fusi, poi entra in coda da solo.`);
  if (r.allegati) console.log(`Allegati caricati: ${r.allegati}.`);
  if (r.sicurezza) console.log('Segnato come problema di sicurezza: in bacheca andrà solo un titolo senza dettagli.');

  // `!= null`, non un controllo di verità: lo 0 è una priorità da scrivere.
  if (r.priorita != null) console.log(`Priorità ${r.priorita} impostata.`);
  else if (p.valore != null) console.log(`Priorità ${p.valore} NON impostata: mettila con npm run feedback -- ${r.seq || r.id} --priorita ${p.valore}`);
  else if (!locale) console.log('Priorità: 1 «da giudicare», come per ogni feedback che entra in coda; la mette il giro di lettura.');
  if (!sostituito) return EXIT.FATTO;
  let rr;
  try { rr = await sostituzione.ritira(sostituito.prova.id, sostituito.token, { id: r.id, num: r.seq ? String(r.seq) : '' }); }
  catch (e) { rr = { ok: false, motivo: String((e && e.message) || e) }; }
  if (!rr || !rr.ok) {
    console.error(`NON RITIRATO: #${sostituito.num} (${(rr && rr.motivo) || 'senza motivo'}). Il nuovo è aperto; ritira il vecchio con: npm run feedback -- ${sostituito.num} --ritira --sostituito-da ${r.seq || r.id}`);
    return EXIT.RIFIUTATO;
  }
  for (const riga of righeSostituzione(sostituito.num, rr, { nuovo: r.seq ? `#${r.seq}` : r.id })) console.log(riga);
  return EXIT.FATTO;
}

if (isMain) {
  process.exit(await main(process.argv.slice(2)));
}
