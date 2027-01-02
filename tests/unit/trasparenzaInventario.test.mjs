// L'inventario di dove vanno i dati: ogni file della cartella dei dati, ogni collezione del server e ogni voce dell'elenco
// dei servizi esterni (che serviziEsterni.test.mjs confronta col codice) ha la sua frase nel documento sulla privacy (#951).
// Una voce nuova fa rosso finché non entra qui CON la frase; «perche» solo per ciò che non porta dati tuoi.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join, relative } from 'node:path';
import { createRequire } from 'node:module';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const leggi = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const privacy = leggi('transparency', 'privacy-completa.md').replace(/\s+/g, ' ');

function sorgenti(dir, ext = /\.(js|html|css)$/) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...sorgenti(p, ext));
    else if (ext.test(n)) out.push(p);
  }
  return out;
}

// Ogni voce dice dove il documento ne parla; la frase deve esserci, e la voce deve esistere ancora nel codice.
function confronta(trovati, inventario, cosa) {
  const ignoti = [...trovati.keys()].filter((k) => !(k in inventario));
  assert.deepEqual(ignoti, [], `${cosa} senza una riga nel documento sulla privacy: ${ignoti.map((k) => `${k} (${trovati.get(k)})`).join(', ')}`);
  for (const [k, v] of Object.entries(inventario)) {
    assert.ok(trovati.has(k), `${cosa}: «${k}» non c'è più nel codice, togli la voce dall'inventario`);
    if (v.frase) assert.ok(privacy.includes(v.frase), `${cosa}: «${k}» lo racconta «${v.frase}», che il documento non dice più`);
    else assert.ok(v.perche, `${cosa}: «${k}» ha bisogno di una frase nel documento o di un perché`);
  }
}

const CARTELLA_DATI = {
  'storage.json': { frase: 'Tutto quello che Filo sa di te vive nella sua cartella dei dati' },
  'identity.bin': { frase: 'un account anonimo che Filo crea da solo' },
  'codice-compilato': { perche: 'il codice di Filo già compilato dal motore JavaScript, per partire prima: niente di chi usa l\'app' },
  'preload-pacchetto': { perche: 'il codice di Filo per le pagine web, ricomposto all\'avvio fuori dal pacchetto (npm start, i test): niente di chi usa l\'app' },
  'wallet.bin': { frase: 'la chiave di Filo e il tuo accesso Google' },
  'wallet-stato.bin': { frase: 'l\'ultimo stato del tuo posto letto dal server' },
  'auth.bin': { frase: 'la chiave di Filo e il tuo accesso Google' },
  'cassaforte.bin': { frase: 'le password, gli indirizzi e le carte che gli fai salvare' },
  'segreti-letti.bin': { frase: 'E per un mese i segreti letti' },
  'appunti-tolti.json': { frase: 'un\'impronta da cui non si ricava né il testo né l\'immagine' },
  'archivio-schede': { frase: 'le schede aperte e quelle archiviate' },
  icone: { frase: 'una copia delle icone delle pagine salvate e delle schede archiviate' },
  'segnalazioni-mie': { frase: 'una copia delle segnalazioni che hai mandato' },
  posta: { frase: 'il riassunto e i fatti delle mail che Filo legge in sottofondo' },
  'cronologia-ai': { frase: 'l\'elenco delle richieste fatte ai modelli con domanda e risposta' },
  filo: { frase: 'le chat, l\'elenco delle richieste fatte ai modelli' },
  quarantena: { frase: 'i download' },
  adblock: { frase: 'le liste per bloccare la pubblicità' },
  'categorie-siti': { frase: 'da GitHub scarica anche il suo elenco, una volta a settimana, e lo tiene nella sua cartella dei dati' },
  'firmatari-c2pa': { frase: 'l\'elenco dei firmatari riconosciuti delle credenziali sulle immagini' },
  'programmi-video': { frase: 'i programmi per salvare i video in streaming' },
  Dictionaries: { frase: 'i dizionari del correttore ortografico' },
  componenti: { frase: 'il componente che legge le finestre del computer' },
};

test('ogni file nella cartella dei dati è nel documento sulla privacy', () => {
  const trovati = new Map();
  // sessionData è la cartella dei dati delle sessioni: di serie la stessa, ed è lì che Chromium cerca i dizionari.
  const base = /^(?:[\w.]*getPath\('(?:userData|sessionData)'\)|root|base|cartellaDati\(\))$/;
  for (const f of sorgenti(join(ROOT, 'src', 'main'), /\.js$/)) {
    const s = readFileSync(f, 'utf8');
    if (!/getPath\('(?:userData|sessionData)'\)|FILO_USER_DATA/.test(s)) continue;
    for (const m of s.matchAll(/path\.join\(\s*([^,]+?)\s*,\s*'([^']+)'/g)) {
      if (base.test(m[1].trim())) trovati.set(m[2], relative(ROOT, f));
    }
  }
  confronta(trovati, CARTELLA_DATI, 'cartella dei dati');
});

// Tutte le collezioni delle regole: quelle che scrive il server tengono dati quanto quelle che scrive l'app (#951,
// quinto giro: il codice dell'installazione in chiaro fra i mittenti). Per quelle che l'app scrive e chiunque legge, anche i campi.
const CONFIGURAZIONE = { perche: 'configurazione del servizio scritta dall\'owner: niente di chi usa l\'app' };
const COLLEZIONI = {
  '/feedback/{doc}': { frase: 'Quando mandi un feedback' },
  '/feedback-public/{doc}': { frase: 'Pubblici sono anche i voti' },
  '/counters/{name}': { perche: 'il numero progressivo dei feedback: quanti ne sono arrivati, niente di chi scrive' },
  '/credits/{uid}': { frase: 'Con il login Google c\'era un secondo documento' },
  '/wallet-usage/{id}': { frase: 'Il vecchio registro d\'uso' },
  '/wallet-attesa/{uid}': { frase: 'Se i posti sono finiti, la tua installazione entra in lista' },
  '/bacheca-riaperture/{uid}': { frase: 'le ore delle richieste di riapertura della tua installazione' },
  '/contatori-giornalieri/{docId}': { frase: 'Ogni ora Filo manda al server i numeri dell\'ora prima' },
  '/contatori-chiamate/{docId}': { frase: 'Per ogni risposta di un modello, per funzione e modello' },
  '/contatori-finestra/{docId}': { frase: 'Della finestra di Filo, in fasce' },
  '/contatori-gesti/{docId}': { frase: 'Cosa sposti, trascini e rimetti com\'era' },
  '/contatori-navigazione/{docId}': { frase: 'Cosa succede mentre navighi, sempre senza il sito' },
  '/contatori-attivita/{docId}': { frase: 'Quello che Filo fa da solo o insieme a te' },
  '/contatori-sicurezza/{docId}': { frase: 'Cosa fa Filo per la tua sicurezza' },
  '/contatori-riquadri/{docId}': { frase: 'Cosa fai delle risposte nei riquadri, sempre senza il testo' },
  '/contatori-home-pagina/{docId}': { frase: 'La home e quello che Filo fa da solo sulle pagine' },
  '/contatori-servizio/{docId}': { frase: 'Come vanno i modelli, il limite della settimana, l\'accesso e le segnalazioni automatiche' },
  '/contatori-strade/{docId}': { frase: 'Da quale strada parti per fare le cose' },
  '/contatori-tempi/{docId}': { frase: 'Quanto ci mette Filo a rispondere' },
  '/contatori-guardiano/{docId}': { frase: 'Quante volte il controllo di Filo ferma un\'azione' },
  '/wallet-accounts/{uid}': { frase: 'tiene un documento con il tuo pseudonimo' },
  '/wallet-invites/{code}': { frase: 'con un link d\'invito, e quale' },
  '/wallet-state/{doc}': { perche: 'l\'esito del giro dei posti: conteggi, uso della settimana per pseudonimo, stima del credito del server' },
  '/wallet-redeem-nets/{hash}': { frase: 'il server segna l\'ora dell\'ingresso sotto un\'impronta della tua connessione' },
  '/wallet-google-invites/{hash}': { frase: 'serviva a dare un solo giro di inviti per account Google' },
  '/identities/{doc}': { frase: 'nell\'elenco dei mittenti del filtro all\'ingresso' },
  '/attacks/{doc}': { frase: 'il testo, il codice dell\'installazione, browser e sistema ci stanno cifrati come nel feedback, e si leggono solo con la mia chiave' },
  '/judge-verdicts/{doc}': { perche: 'un registro dei giudizi previsto dalle regole, in cui oggi il server non scrive' },
  '/paths/{domain}': { frase: 'conserva i percorsi dell\'Aiuto' },
  '/entries/{doc}': { frase: 'conserva i percorsi dell\'Aiuto' },
  '/redteam-users/{uid}': { frase: 'Con il tuo account restano il nome in classifica' },
  '/redteam-attempts/{id}': { frase: 'i punteggi e i tentativi' },
  '/redteam-handles/{h}': { frase: 'il nome in classifica, che scegli tu' },
  '/redteam-codes/{code}': { frase: 'Servono il login e un codice' },
  '/config/models': { frase: 'tiene la configurazione condivisa' },
  '/partenzeRegistro/{id}': { perche: 'i cambi dell\'owner alle partenze delle impostazioni (voce, valore prima e dopo, ora): niente di chi usa l\'app' },
  '/ancoreRilascio/{tag}': { frase: 'tiene l\'impronta dei file di ogni versione di Filo' },
  '/config/secrets': CONFIGURAZIONE,
  '/config/judgeSecrets': CONFIGURAZIONE,
  '/config/automation': CONFIGURAZIONE,
  '/config/routines': CONFIGURAZIONE,
  '/config/manutentore': CONFIGURAZIONE,
  '/config/redteam': CONFIGURAZIONE,
  '/config/bacheca': CONFIGURAZIONE,
  '/config/mazzi': CONFIGURAZIONE,
  '/config/versioniRitirate': CONFIGURAZIONE,
  '/config/manutenzione': CONFIGURAZIONE,
  '/prove-servizio/{id}': { perche: 'il documento che l\'owner crea e cancella per provare che il server risponda dopo un trasloco: una data, niente di chi usa l\'app' },
  '/config/supportModels': CONFIGURAZIONE,
  '/config/credits': CONFIGURAZIONE,
  '/admins/{email}': { perche: 'gli indirizzi di chi amministra il server' },
  '/domande/{id}': { frase: 'l\'agente mi scrive una domanda' },
  '/compiti/{id}': { perche: 'il registro delle chiamate degli agenti delle routine (fase, modello, costo, esito), scritto dal server: niente di chi usa l\'app' },
  '/compiti-indice/{id}': { perche: 'il contatore dei compiti e il compito aperto di ogni feedback, soli numeri' },
  '/compiti-ricorrenti/{id}': { perche: 'i compiti ricorrenti dell\'owner per le routine (testo, cadenza, ultimo rapporto), scritti dal server: niente di chi usa l\'app' },
  '/routine-locali/{doc}': { perche: 'i lavori delle routine fermi, coi motivi, scritti dal server: niente di chi usa l\'app' },
  '/routine-battiti/{doc}': { perche: 'le ore dell\'ultimo contatto delle routine col server, soli numeri' },
  '/statistiche-giorni/{giorno}': { perche: 'una fotografia al giorno dei feedback aperti e dei lavori fermi, scritta dal server: soli conteggi, niente di chi usa l\'app' },
  '/routines/{email}': { perche: 'le identità delle routine che lavorano i feedback' },
};
const CAMPI_PUBBLICI_SCRITTI = {
  'feedback-public.votes': { frase: 'Pubblici sono anche i voti' },
  'feedback-public.vote': { frase: 'con il voto e l\'ora' },
  'feedback-public.at': { frase: 'con il voto e l\'ora' },
  'feedback-public.credibilitySnapshot': { perche: 'un numero uguale per tutti i voti' },
};

function blocchiRegole() {
  const src = leggi('firestore.rules').replace(/\/\/[^\n]*/g, '');
  const out = [];
  const re = /match\s+(\/\S+)\s*\{/g;
  let m;
  while ((m = re.exec(src))) {
    let i = re.lastIndex;
    let d = 1;
    while (d && i < src.length) { if (src[i] === '{') d++; else if (src[i] === '}') d--; i++; }
    const proprio = src.slice(re.lastIndex, i - 1).replace(/match\s+\S+\s*\{[\s\S]*$/, '');
    const allow = [...proprio.matchAll(/allow\s+([a-z, ]+):\s*if\s+([\s\S]*?);/g)]
      .map((x) => ({ ops: x[1], cond: x[2].replace(/\s+/g, ' ').trim() }));
    out.push({ path: m[1], allow });
  }
  return out.filter((b) => !b.path.startsWith('/databases'));
}
const soloOwnerOServer = (c) => /^(\(\s*)?(isAdmin\(\)(\s*\|\|\s*isRoutine\(\))?|isRoutine\(\)|false)(\s*\))?(\s*&&|$)/.test(c);

test('ogni collezione del database del server è nel documento sulla privacy, coi campi pubblici scritti dall\'app', () => {
  const collezioni = new Map();
  const campi = new Map();
  for (const b of blocchiRegole()) {
    collezioni.set(b.path, 'firestore.rules');
    const scrive = b.allow.filter((a) => /create|update|write/.test(a.ops) && !soloOwnerOServer(a.cond));
    if (!scrive.length) continue;
    if (!b.allow.some((a) => /read|get|list/.test(a.ops) && a.cond === 'true')) continue;
    const nome = b.path.split('/')[1];
    for (const a of scrive) {
      for (const h of a.cond.matchAll(/hasOnly\(\s*\[([^\]]*)\]/g)) {
        for (const k of h[1].matchAll(/'([A-Za-z]+)'/g)) campi.set(`${nome}.${k[1]}`, 'firestore.rules');
      }
    }
  }
  confronta(collezioni, COLLEZIONI, 'collezione del server');
  confronta(campi, CAMPI_PUBBLICI_SCRITTI, 'campo pubblico scritto dall\'app');
});

// Gli host non hanno una tabella qui: l'elenco dei servizi esterni è l'unico, e ogni voce dice la sua frase.
// Anche un servizio senza indirizzo fisso (il sito della pagina, un proxy) è un contatto, e il documento si dice completo.
test('ogni servizio esterno ha la sua frase nel documento sulla privacy', () => {
  require(join(ROOT, 'src', 'shared', 'serviziEsterni.js'));
  const SE = globalThis.SN_SERVIZI_ESTERNI;
  for (const v of [...SE.SERVIZI, ...SE.LINK_APERTI]) {
    const frasi = [].concat(v.frase || []);
    if (SE.SERVIZI.includes(v)) assert.ok(frasi.length, `${v.id}: manca «frase», il punto del documento sulla privacy che ne parla`);
    for (const f of frasi) assert.ok(privacy.includes(f), `${v.id}: il documento sulla privacy non dice più «${f}»`);
  }
});
