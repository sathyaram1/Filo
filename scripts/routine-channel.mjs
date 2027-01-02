// Il canale autenticato verso il server — lato routine.
//
// PERCHÉ ESISTE (spec docs/ROUTINE-AUTH-SPEC.md)
//   Oggi l'orchestratore riceve nel prompt la chiave che apre TUTTI i feedback,
//   la esporta nell'ambiente, e ogni lavoratore la eredita. Quei lavoratori
//   leggono tutto il giorno testo scritto da sconosciuti: chi legge testo non
//   fidato non deve tenere segreti che valgono.
//
//   Il canale ribalta il verso. L'orchestratore ha solo una parola d'ordine, e
//   con quella chiede un BIGLIETTO per il lavoratore che sta per far partire.
//   Chi sceglie il lavoro è il server; il biglietto è opaco e vale per un
//   semaforo solo. Il lavoratore, col biglietto, ottiene il proprio lavoro già
//   in chiaro — e nient'altro.
//
// STATO: le decisioni passano DA QUI, e da nessun'altra parte. La coda su git
//   è stata smontata: non esiste più una seconda strada su cui posare una
//   decisione che il server non ha accettato.
//
//   Resta la distinzione fra RIFIUTO e GUASTO, perché cambia cosa deve fare chi
//   lavora: un rifiuto è una risposta (il server ha guardato ruolo, ramo e stato
//   e ha detto no) e va letto e corretto; un guasto è il server che non c'è, e lì
//   ci si ferma. In nessuno dei due casi la decisione risulta registrata.
//
// I SEGRETI NON PASSANO DALL'AMBIENTE
//   Parola d'ordine e biglietto si passano come ARGOMENTO, mai come variabile
//   d'ambiente: l'ambiente lo eredita ogni processo figlio, ed è esattamente il
//   difetto che questa spec viene a togliere. Se ti viene comodo esportarli,
//   fermati: stai ricreando il problema.
//
// DOVE STA IL RESTO: le funzioni in lib/canale-*.mjs, un comando per file in lib/canale-cli/. Qui restano la lettura
//   della riga di comando, la tabella dei comandi e le riesportazioni: chi importa continua a importare da qui.
//
// USO
//   Nei comandi che usano un biglietto lo si passa davanti oppure con `--ticket <codice>` (o
//   `--biglietto`); in tutti e due i posti dev'essere lo stesso. Senza biglietto l'uscita è 1, non 3:
//   il server non è stato chiamato.
//
//   node scripts/routine-channel.mjs probe <parola-d-ordine>
//       → c'è lavoro? Non lega niente. Exit 0 = sì, 2 = niente da fare,
//         3 = guasto. Da chiedere PRIMA di pagare il setup dell'ambiente.
//         Come `ticket`, aspetta da sé il tetto al minuto dei biglietti (lib/tetto-biglietti.mjs).
//
//   node scripts/routine-channel.mjs ticket <parola-d-ordine> [--feedback <N>] [--json]
//       → stampa il biglietto su stdout (una riga), oppure "niente da fare". Con `--feedback` quello del feedback
//         per cui la sessione è stata accesa (SPEC-RIDISEGNO-LAVORO.md § 2), mai un altro.
//         Con `--json` stampa biglietto E ruolo insieme (più `model` ed `effort` se il server li ha decisi):
//         il ruolo serve a chi guida per scegliere il tipo di worker PRIMA di lanciarlo. In tutte e due le forme
//         registra la decisione per il gancio dell'orchestratore cieco, che mette modello e sforzo al lancio.
//         Exit 0 = biglietto, 2 = niente da fare (anche: strumenti della sessione indietro rispetto a main, dal
//         secondo biglietto in poi, o sessione cloud vicina alla fine, senza chiamare il server), 3 = guasto (il giro si ferma).
//
//   node scripts/routine-channel.mjs work <biglietto>
//       → stampa il JSON del proprio lavoro { role, ... }.
//
//   node scripts/routine-channel.mjs immagine <id> [--ticket <codice>]
//       → un'immagine del feedback rinviata dalla consegna (`rinviata: true` in `immagini`), chiesta da
//         sola col suo id (`s2`, `r1.3`). La scrive accanto alle altre e stampa la voce col percorso in
//         `file`. Il biglietto lo ritrova da solo, come heartbeat. Exit 0 = voce (aperta o col motivo
//         in `errore`), 4 = rifiutato (`no_image`: id che il tuo ruolo non vede), 3 = guasto.
//
//   node scripts/routine-channel.mjs heartbeat [<biglietto>] [--loop]
//       → tiene vivo il semaforo. Con --loop batte finché il biglietto vive.
//         NON serve lanciarlo a mano: il ciclo lo avvia dispatch nel momento in
//         cui riceve il biglietto (lib/routine-beat.mjs), perché una cosa che
//         deve succedere sempre non si chiede a chi lavora. Senza biglietto fra
//         gli argomenti lo ritrova da solo, come le consegne.
//
//   node scripts/routine-channel.mjs veglia <biglietto>
//       → chi guida il giro, su un worker spostato in sottofondo (#1797): aspetta al massimo una fetta (lib/veglia-worker.mjs).
//         Exit 0 = ha rilasciato il biglietto, 5 = lavora ancora (si rilancia), 3 = fermo da 20 minuti senza segni di
//         vita: biglietto già rilasciato con un guasto dichiarato, il giro si chiude. 3 subito, senza aspettare, col
//         contenitore ripartito sotto il worker: il lavoro torna in coda, o è un guasto se la memoria c'entra (#4028).
//
//   node scripts/routine-channel.mjs aspetta <biglietto>
//       → il worker che ha solo da aspettare i suoi comandi e sotto-agenti in sottofondo (#2185, #2304), al massimo una
//         fetta (lib/aspetta-cartella.mjs). Exit 0 = nessun suo processo nella cartella né sotto-agente al lavoro,
//         5 = lavorano ancora (si rilancia). Con 0 dice anche se finish:check è morto a metà (lib/corsa-controlli.mjs).
//
//   node scripts/routine-channel.mjs release <biglietto> --role <ruolo> [--guasto "motivo"] [--processo "domanda"] [--ripresa "dove"] [--forza]
//       → `--ripresa`: la sessione si spegne prima della fine del lavoro (#3108); il lavoro torna in coda dal ramo e dal piano.
//         `--se-ripetuta "guasto"` accanto la scrive solo la veglia: il guasto che vale se è la seconda ripartenza di fila.
//       → `--processo`: un dubbio di processo (strumento, ordine, cosa fare di un rilievo) per il manutentore, non per
//         l'owner: il lavoro resta fermo finché lui non risponde con una nota (SPEC-MANUTENTORE § 4).
//       → exit 5, e niente rilasciato, se nella cartella lavora ancora qualcuno (#1480): per l'orchestratore un
//         battito, un salvataggio recente o un processo (`--forza` solo per il worker morto davvero), per un worker
//         i suoi processi. Exit 0 = rilasciato, 4 = RIFIUTATO dal server, 3 = canale giù, 1 = fermato qui.
//       → fine lavoro: il biglietto muore e il semaforo si libera. Con
//         `--guasto` DICHIARI un guasto al server (docs/SPEC-MANUTENTORE.md §7):
//         ferma solo il lavoro di questo biglietto, finché il manutentore non
//         lo sblocca; gli altri lavori vanno avanti. Non "riportarlo" a parole:
//         il tuo testo di ritorno non lo legge nessuna macchina.
//         Prima di parlare col server committa quello che è rimasto fuori
//         dai commit (un file nato da una shell non passa dall'hook) e
//         spedisce il ramo corrente su origin (--force-with-lease se la
//         storia è stata riscritta): se il push fallisce NON rilascia ed
//         esce diverso da zero; riuscito, ramo e punta spinti viaggiano col rilascio, per il registro del ramo
//         (#2021). `--senza-push` dove non c'è un repo. Allega da solo il rapporto di fine sessione
//         (session-report.mjs; `--role <ruolo>` per firmarlo; `--senza-rapporto`
//         per saltarlo).
//
//   node scripts/routine-channel.mjs deliver <biglietto> <intento> [--campo valore …]
//       → consegna una decisione. Intenti: verdict, fixed, secaudit, status,
//         note, feedback, domanda, piano, pagina; su fixed il correttore aggiunge `--motivo "…"`
//         (la forma di --record-fixed). Exit 0 = accettata, 4 = RIFIUTATA dal server (non
//         ripiegare: il server ha guardato e ha detto no), 3 = guasto.
//         `--notes "…"` è il report per l'owner (il server lo cifra: nessuno
//         tranne lui lo rilegge). `--frase "…"` è la riga in chiaro per chi ha
//         mandato il feedback, che la vede nella sua bacheca. `--domanda
//         <file.json>` (su status e fixed, #1358) è la domanda per l'owner nel
//         formato di SPEC-DOMANDE §3.1: una che blocca ferma il lavoro, e il
//         feedback aspetta lei; una fermata (`--status design`) senza domanda
//         non parte, tranne `--reason locale` (#1790). `--status attack|spam` col
//         perché nelle note: il giudizio di chi l'ha letto (Ricevuti L3).
//         Revisione, correzione, critica e verdetto partono solo dal ramo assegnato (uscita 1 altrimenti): il ramo
//         lo legge lo strumento dalla cartella, e `--branch` può solo confermarlo. La correzione di un riallineamento
//         parte solo col ramo spedito su origin, alla punta della cartella e sopra origin/main (#1964).
//         `deliver secaudit --verdict pass|fail --nota <file.md>`: un pass senza nota si ferma qui.
//         `deliver piano --piano <file.md>`: il piano di un lavoro grosso, che riceve chi riprende.
//         `deliver pagina --pagina <file.md>`: la pagina di disegno di un primo lavoro, prima del codice (#3488).
//         `--prova <cartella>` su status, fixed e note: la prova da utente (esito e schermate) allegata al report (#2539).
//         `deliver status --status done --reason gia_risolto --fusione <sha> --notes "…" --frase "…"`: già risolto
//         su main, si chiude senza ramo (regola 5 della spec; il server ricontrolla la fusione). Un doppione aggiunge
//         `--doppione-di <num>`: la fusione è quella dell'originale, che il server vuole chiuso (#2046).
//
//   node scripts/routine-channel.mjs sporca "<motivo>" [--ticket <biglietto>]
//       → ti dichiari sporco (#1148): hai letto qualcosa che il server non vede (una pagina web, un file fuori dal
//         repo). Da lì ciò che scrivi nasce non fidato. Exit 0 = registrato, 4 = rifiutato, 3 = guasto.
//
//   node scripts/routine-channel.mjs operazione <operazione> ['<dati JSON>'] [--ticket <biglietto>]
//   node scripts/routine-channel.mjs segnala [--sicurezza] | rapporto [--ticket <biglietto>] <<'FINE' … FINE
//       → un'operazione del biglietto (#1153, SPEC-DOMANDE.md §5): `segnala` per tutti, `rapporto` per i compiti,
//         le altre se l'ambito del biglietto le ha. I dati JSON anche da stdin. Stampa la risposta del server.
//         `--sicurezza`: il testo spiega una falla, e alla chiusura in bacheca va solo un titolo senza dettagli.
//         Exit 0 = fatto, 1 = uso, 4 = rifiutato (fuori ambito, fuori ambiente, dati sbagliati), 3 = guasto.
//
//   node scripts/routine-channel.mjs git-server <clone|ls-remote|fetch|push> <cartella-del-clone> [<ramo>]
//       → l'unica strada di git verso filo-security in un lavoro server (#1159, #1233, #1761): chiede il token del
//         biglietto e, in locale, lo dà a quella sola chiamata di git; in cloud lascia autenticare il proxy della sessione
//         (lib/git-server.mjs). Una push riuscita fa anche ramo-server (#1648).
//         Exit 0 = fatto, 1 = uso o git fallito, 4 = token rifiutato, 3 = guasto.
//
//   node scripts/routine-channel.mjs ramo-server <ramo> [<sha>]
//       → dopo il push su filo-security: il server legge la punta e la registra (registro dei rami). Exit come sporca.
//
//   node scripts/routine-channel.mjs compare <biglietto> <ruolo> <numero>
//       → registra cosa aveva scelto il cammino su git accanto a cosa aveva
//         scelto il server, e consuma il biglietto. Serve solo nella fase in
//         cui i due canali convivono.
//
//   node scripts/routine-channel.mjs domanda <parola-d-ordine> | domanda --biglietto <biglietto>
//       → la domanda di fine sessione e il comando per rispondere. Exit 0 = domanda, 2 = nessuna (chiudi e basta), 4 = rifiutato.
//   node scripts/routine-channel.mjs risposta <parola-d-ordine> <id> | risposta --biglietto <biglietto>   (testo da stdin)
//       → registra la risposta. Exit come sopra; `answer_too_big` stampa i byte e il massimo. Con la parola
//         d'ordine allega da solo il rapporto dei turni dell'orchestratore dopo l'ultimo rapporto arrivato.
//   node scripts/routine-channel.mjs chiusura <parola-d-ordine> "<motivo>"
//       → l'accensione fermata dal controllo iniziale: manda il solo rapporto col motivo, senza domanda. Lo stampa il
//         preflight che si ferma. Exit 0 = registrato, 2 = server assente, 4 = rifiutato: si chiude comunque.
//
//   La FUSIONE su main non ha un sottocomando qui: la porta il SERVER da sé
//   dopo il pass del controllo di sicurezza (#4058): L5 sul diff che scarica
//   lui, fusione con la sua identità.

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { absolutizeOutput } from './lib/tools-pin.mjs';
import { haFormaDiBigliettoVero, leggiBigliettoAMano } from './lib/routine-ticket.mjs';
import { apreUnElenco } from './lib/argomenti.mjs';
import { SEGNALA_TOLTA } from './lib/livelli.mjs';
import { INTENTI_DA_FILE } from './lib/piano-e-pagina.mjs';
import { ROOT } from './lib/canale-chiamate.mjs';
import { INTENTI_CONSEGNA } from './lib/canale-consegna.mjs';
import { comandoDomanda } from './lib/canale-cli/domanda.mjs';
import { comandoCompare, comandoProbe, comandoTicket, comandoWork } from './lib/canale-cli/ticket.mjs';
import { comandoImmagine } from './lib/canale-cli/immagine.mjs';
import { comandoHeartbeat } from './lib/canale-cli/heartbeat.mjs';
import { comandoAspetta, comandoVeglia } from './lib/canale-cli/attese.mjs';
import { comandoRelease } from './lib/canale-cli/release.mjs';
import { comandoDeliver } from './lib/canale-cli/deliver.mjs';
import { comandoOperazione, comandoSpesa, comandoSporca } from './lib/canale-cli/operazione.mjs';
import { comandoGitServer, comandoRamoServer } from './lib/canale-cli/git-server.mjs';
import '../src/shared/feedbackPublicView.js';

export * from './lib/canale-chiamate.mjs';
export * from './lib/canale-chiusura.mjs';
export * from './lib/canale-spedizione.mjs';
export * from './lib/canale-consegna.mjs';
export * from './lib/canale-operazioni.mjs';
export * from './lib/canale-server.mjs';

// Resta in questo file: una prova del server ne legge l'elenco dal testo di qui.
export const CAMPI_PERIZIA = Object.freeze(['classe', 'area', 'unioni', 'file']);

/**
 * `deliver perizia --classe N [--area A] [--unioni 812,813] [--file a,b]` nei tipi che il server vuole (#2337): un campo
 * in più si ferma qui, ma la regola che rifiuta il testo libero sta sul server (routine/perizia.js). PURA.
 */
export function datiPerizia(data) {
  const d = data && typeof data === 'object' ? data : {};
  const estranei = Object.keys(d).filter((k) => !CAMPI_PERIZIA.includes(k));
  if (estranei.length) return { errore: `la perizia porta solo --classe, --area, --unioni e --file (non --${estranei[0]})` };
  if (!/^\d{1,2}$/.test(String(d.classe ?? ''))) return { errore: '--classe è un intero da 1 a 10' };
  if (d.area !== undefined && typeof d.area !== 'string') return { errore: '--area vuole una delle aree delle schede' };
  const lista = (v) => (typeof v === 'string' ? v.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean) : []);
  return { dati: { classe: Number(d.classe), ...(d.area !== undefined ? { area: d.area.trim() } : {}), unioni: lista(d.unioni), file: lista(d.file) } };
}

// Quante parole vogliono questi comandi DOPO il biglietto (che sta sempre davanti).
const POSIZIONALI_DOPO_BIGLIETTO = { work: 0, heartbeat: 0, release: 0, compare: 2, deliver: 1 };

/**
 * Il biglietto passato a mano (`--ticket` o `--biglietto`) vale allo stesso modo in ogni comando che ne
 * usa uno, con una regola sola sulla parola davanti: lo stesso biglietto (spazi intorno compresi) lo
 * conferma, una parola con la forma lunga di un biglietto vero è un secondo biglietto e si rifiuta, ogni
 * altra parola resta dopo il biglietto e la nominano i controlli del comando. Probe e ticket lo rifiutano
 * col motivo; `domanda` e `risposta` lo leggono da sé. PURA.
 * @returns {{ args: string[] } | { errore: string }}
 */
export function bigliettoAMano(cmd, args, dato) {
  const b = String(dato || '').trim();
  const lista = Array.isArray(args) ? [...args] : [];
  // Il biglietto davanti si ripulisce come quello a mano: uno spazio o un a capo copiati col codice il server li rifiuterebbe (#878).
  if (POSIZIONALI_DOPO_BIGLIETTO[cmd] !== undefined && typeof lista[0] === 'string') lista[0] = lista[0].trim();
  if (!b) return { args: lista };
  if (cmd === 'probe' || cmd === 'ticket') {
    return { errore: `--ticket non vale con «${cmd}»: lì serve la parola d'ordine. Non ho fatto niente.` };
  }
  if (POSIZIONALI_DOPO_BIGLIETTO[cmd] === undefined) return { args: lista };
  const davanti = String(lista[0] ?? '').trim();
  if (davanti === b) return { args: [b, ...lista.slice(1)] };
  // Un intento, un ruolo o un valore senza il suo campo chiamati «secondo biglietto» facevano togliere il
  // biglietto giusto, e senza promemoria la risposta dopo era «aggiungi il biglietto»: un giro a vuoto.
  if (!haFormaDiBigliettoVero(davanti)) return { args: [b, ...lista] };
  const senzaIntento = cmd === 'deliver' && lista.length < 2;
  return {
    errore: `Due biglietti diversi (${davanti.slice(0, 12)}… e --ticket ${b.slice(0, 12)}…)${senzaIntento ? ', e manca l\'intento' : ''}: non ho fatto niente. `
      + (senzaIntento ? `Passa un biglietto solo, e dopo l'intento (${INTENTI_CONSEGNA.join(', ')}).` : 'Passane uno solo.'),
  };
}

/** La parola in più dopo quelle che il comando vuole, se c'è: rilascio e consegna hanno i loro testi. PURA. */
export function parolaInPiu(cmd, args) {
  const dopo = POSIZIONALI_DOPO_BIGLIETTO[cmd];
  if (!['work', 'heartbeat', 'compare'].includes(cmd) || !Array.isArray(args) || args.length <= dopo + 1) return '';
  return String(args[dopo + 1]);
}

// ─── CLI ─────────────────────────────────────────────────────────────────────

// I nomi di campo che la riga di comando conosce: uno fuori elenco si ferma prima del server (#565). Quelli della perizia
// li vuole datiPerizia (#2337).
export const CAMPI_DELLA_RIGA = Object.freeze([
  'notes', 'frase', 'text', 'title', 'status', 'reason', 'resolvedInVersion',
  'branch', 'sha', 'verdict', 'critique', 'summary', 'findings', 'report',
  'userNote', 'priority', 'guasto', 'loop', 'name', 'json',
  'segnala', 'senza-push', 'senza-rapporto', 'role', 'stop', 'biglietto', 'ticket', 'domanda', 'forza',
  'feedback', 'piano', 'pagina', 'fusione', 'doppione-di', 'motivo', 'processo', 'oltre-tetto', 'prova', 'consegna', 'ripresa', 'se-ripetuta', 'parziale',
  'nota', 'sicurezza', ...CAMPI_PERIZIA,
]);

// Le consegne che scrivono il report sul feedback, le sole a cui la prova da utente si allega (#2539; il server ha lo stesso elenco).
export const INTENTI_CON_PROVA = Object.freeze(['status', 'fixed', 'note']);

// Un comando: un file in lib/canale-cli/.
const COMANDI = {
  domanda: comandoDomanda,
  risposta: comandoDomanda,
  chiusura: comandoDomanda,
  probe: comandoProbe,
  ticket: comandoTicket,
  work: comandoWork,
  immagine: comandoImmagine,
  heartbeat: comandoHeartbeat,
  veglia: comandoVeglia,
  aspetta: comandoAspetta,
  release: comandoRelease,
  deliver: comandoDeliver,
  operazione: comandoOperazione,
  segnala: comandoOperazione,
  rapporto: comandoOperazione,
  spesa: comandoSpesa,
  sporca: comandoSporca,
  'git-server': comandoGitServer,
  'ramo-server': comandoRamoServer,
  compare: comandoCompare,
};

const isMain = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  // I comandi nei testi stampati, i nostri e quelli del server, portano alla copia fissata (#763).
  absolutizeOutput(ROOT);
  const [cmd, ...tutti] = process.argv.slice(2);
  // Il biglietto a mano si toglie per primo, con la stessa regola delle registrazioni (#587).
  const mano = leggiBigliettoAMano(tutti);
  if (mano.errore) { console.error(`${mano.errore} Non ho fatto niente.`); process.exit(1); }
  const rest = mano.args;
  // Un passaggio solo: i `--campo valore` diventano dati dell'intento, il resto
  // sono posizionali. Così l'ordine fra flag e posizionali non conta, e un
  // valore che assomiglia a un comando non viene scambiato per tale.
  // I nomi di campo che questo strumento conosce.
  const CAMPI = new Set(CAMPI_DELLA_RIGA);
  // «Sembra un'opzione ma scritta storta?»: un trattino solo, un trattino
  // lungo da copia-incolla, o la forma di Windows con la barra — e il nome che
  // resta è uno dei nostri campi. La conchiglia di Git trasforma `/guasto` in
  // un percorso, quindi si guarda anche l'ultimo pezzo del percorso.
  const SEMBRA_OPZIONE_STORTA = (arg) => {
    const t = String(arg ?? '');
    if (!t || t.startsWith('--')) return false;
    const TRATTINI = ['-', '‐', '‑', '‒', '–', '—', '−'];
    // QUALUNQUE nome, non solo i nostri: `-guast` scritto male veniva preso per
    // una parola libera e buttato via, e il giro si chiudeva senza dichiarare
    // il guasto, rispondendo «OK» (feedback #565). Un numero negativo resta un
    // valore.
    if (TRATTINI.includes(t[0])) return !apreUnElenco(t) && !/^[0-9]/.test(t.replace(/^[-‐‑‒–—−]+/, ''));
    // La conchiglia di Git riscrive `/guasto` come percorso: si guarda l'ultimo
    // pezzo, e solo per i nomi che conosciamo — un percorso vero è un valore.
    if (t.includes('/')) return CAMPI.has(t.split('/').pop().split('=')[0]);
    return false;
  };

  // Quelli che senza il loro testo non hanno senso: un «sì» al loro posto
  // vuol dire consegnare a vuoto.
  const CAMPI_TESTO = new Set([
    'notes', 'frase', 'text', 'title', 'critique', 'summary', 'report',
    'userNote', 'guasto', 'reason', 'branch', 'sha', 'status', 'segnala', 'role', 'domanda',
    'feedback', 'piano', 'pagina', 'fusione', 'doppione-di', 'motivo', 'processo', 'oltre-tetto', 'prova', 'consegna', 'ripresa', 'se-ripetuta', 'nota', ...CAMPI_PERIZIA,
  ]);
  // E quelli che un valore non lo vogliono MAI: sono interruttori. Senza
  // questo elenco `--json` finiva fra i campi con valore, spariva dai
  // posizionali, e chi lo cercava lì non lo trovava: il ruolo usciva vuoto,
  // chi guida leggeva «server vecchio» e lanciava sempre il worker generico —
  // col biglietto ormai ritirato, che è la cosa che non si annulla (#565).
  const CAMPI_BANDIERA = new Set(['json', 'senza-push', 'senza-rapporto', 'stop', 'forza', 'parziale', 'sicurezza']);
  const args = [];
  const flags = [];
  const data = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    // Un biglietto vero davanti è un posizionale anche col trattino (o due): nessuna opzione ha la sua forma.
    if (haFormaDiBigliettoVero(a.trim())) { args.push(a.trim()); continue; }
    // Un'opzione scritta storta non è un posizionale: presa per tale, il
    // biglietto veniva rilasciato e il guasto NON dichiarato, con la risposta
    // che diceva «OK» (feedback #565).
    if (!a.startsWith('--')) {
      if (SEMBRA_OPZIONE_STORTA(a)) {
        const nome = String(a).replace(/^[-‐‑‒–—−]+/, '').split('/').pop().split('=')[0];
        console.error(`Argomento non capito: "${a}" — non ho fatto niente. Le opzioni si scrivono con due trattini: --${nome} …`);
        process.exit(1);
      }
      args.push(a);
      continue;
    }
    // Un nome sbagliato non deve passare in silenzio: `--noets "…"` faceva
    // partire la consegna col report VUOTO e il server rispondeva OK — lo
    // stesso danno che il controllo sui posizionali, qui sotto, esiste per
    // impedire (feedback #565).
    if (!CAMPI.has(a.slice(2).split('=')[0])) {
      console.error(`Campo non capito: "${a}" — non ho consegnato niente.`);
      console.error(`Campi ammessi: ${[...CAMPI].map((c) => `--${c}`).join(' ')}`);
      process.exit(1);
    }
    flags.push(a);
    // `--campo=valore` è la forma che regge quando la riga passa da npm, e va
    // capita qui: prima diventava un CAMPO di nome «campo=valore» col valore
    // `true`, e la consegna partiva col report vuoto rispondendo OK (#565).
    const uguale = a.indexOf('=');
    if (uguale > 2) {
      data[a.slice(2, uguale)] = a.slice(uguale + 1);
      continue;
    }
    const key = a.slice(2);
    // Un interruttore non mangia mai la parola dopo di sé: scritto prima della
    // parola d'ordine se la prendeva per valore, e restavano zero posizionali.
    if (CAMPI_BANDIERA.has(key)) { data[key] = true; continue; }
    const next = rest[i + 1];
    // «-- vedi sotto» è testo: un campo che segue è scritto attaccato ai suoi trattini (#878).
    if (next === undefined || (next.startsWith('--') && !apreUnElenco(next))) {
      // Un campo di TESTO senza il suo testo non è un sì: è un report che
      // parte vuoto mentre la risposta dice OK (feedback #565).
      if (CAMPI_TESTO.has(key)) {
        // `--piano` vuole un FILE, non un testo: dirgli «un testo» lo mandava a passarlo sulla riga di comando.
        console.error(key === 'segnala' ? SEGNALA_TOLTA : [...INTENTI_DA_FILE, 'consegna', 'nota'].includes(key)
          ? `--${key} vuole il percorso di un file subito dopo di sé (un ${key === 'consegna' ? '.json' : '.md'} scritto prima): non ho consegnato niente.`
          : key === 'prova' ? '--prova vuole la cartella della prova da utente subito dopo di sé (tests/agent/.out/prova-…): non ho consegnato niente.'
            : `--${key} vuole un testo dopo di sé — non ho consegnato niente.`);
        process.exit(1);
      }
      data[key] = true;
    } else { data[key] = next; i += 1; }
  }

  // I DUE TESTI (spec docs/ROUTINE-AUTH-SPEC.md §8) hanno destinatari diversi: il
  // report va cifrato per l'owner, la frase resta in chiaro per chi ha mandato
  // il feedback. Chi consegna scrive `--frase`, una parola sola in italiano come
  // il resto delle ricette; il server la riceve col suo nome. Un solo nome per
  // la stessa cosa: due (uno qui e uno lì) è come si perde un testo per strada.
  if (typeof data.frase === 'string') { data.userNote = data.frase; }
  delete data.frase;
  const { FRASE_MAX } = globalThis.SN_FEEDBACK_PUBLIC_VIEW;
  if (typeof data.userNote === 'string' && data.userNote.trim().length > FRASE_MAX) {
    console.error(`Il testo per chi ha segnalato è lungo ${data.userNote.trim().length} caratteri, il massimo è ${FRASE_MAX}: accorcialo, il server lo taglierebbe a metà. Non ho consegnato niente.`);
    process.exit(1);
  }
  // Il biglietto a mano vale in OGNI comando con la stessa regola (#587): accettarlo per poi ignorarlo
  // faceva rilasciare in silenzio un biglietto diverso da quello passato.
  if (cmd === 'domanda' || cmd === 'risposta' || cmd === 'chiusura') {
    if (mano.ticket) data.biglietto = mano.ticket;
  } else {
    const conMano = bigliettoAMano(cmd, args, mano.ticket);
    if (conMano.errore) { console.error(conMano.errore); process.exit(1); }
    args.splice(0, args.length, ...conMano.args);
    // Ignorata, `loop` senza trattini dava un battito solo e un «OK».
    const inPiu = parolaInPiu(cmd, args);
    if (inPiu) {
      const cosa = { compare: 'Dopo il biglietto vanno solo il ruolo e il numero.', heartbeat: 'Dopo il biglietto qui non va altro: il battito continuo si chiede con --loop.' }[cmd] || 'Dopo il biglietto qui non va altro.';
      console.error(`Argomento non capito: "${inPiu.slice(0, 40)}": non ho fatto niente. ${cosa}`);
      process.exit(1);
    }
  }

  // Il segno si scrive da solo: con un «sì» accanto il testo spedito sarebbe «sì», con `=no` si perderebbe in silenzio.
  if (data.sicurezza !== undefined) {
    const apre = cmd === 'segnala' || (cmd === 'deliver' && args.slice(0, 2).includes('feedback'));
    if (!apre || data.sicurezza !== true || args.some((a) => /^(s[iì]|no|true|false)$/i.test(a))) {
      console.error('--sicurezza vale con segnala e con deliver feedback, e si scrive da solo, senza un valore: se non è un problema di sicurezza si toglie. Non ho fatto niente.');
      process.exit(1);
    }
  }

  // `--segnala <file.md>` non c'è più (#1790): il server non compone domande da un markdown. Si riconosce per dire
  // cosa scrivere al suo posto, invece di consegnare una fermata che il server rifiuterebbe.
  if (data.segnala !== undefined) {
    console.error(SEGNALA_TOLTA);
    process.exit(1);
  }

  // `--domanda <file.json>` accanto a una fermata (#1358): la domanda per l'owner, controllata qui come la controlla il
  // server. L'intento `domanda` la legge più sotto, da sola; su note, secaudit e feedback non fermerebbe niente, e su
  // una critica la domanda viaggia col suo rilievo col «?» (dispatch --record-verifier, #1790).
  if (typeof data.domanda === 'string' && cmd === 'deliver') {
    const intentoDom = [args[0], args[1]].find((a) => ['status', 'fixed', 'domanda'].includes(a));
    if (!intentoDom) {
      console.error('--domanda vale solo su deliver domanda, status e fixed (su una critica la porta il rilievo col «?»: dispatch --record-verifier --domanda): non ho consegnato niente.');
      process.exit(1);
    }
    if (intentoDom !== 'domanda') {
      let testo = '';
      try { testo = readFileSync(resolve(data.domanda), 'utf8'); } catch (e) {
        console.error(`Non leggo ${data.domanda} (${e.code || e.message}): non ho consegnato niente.`);
        process.exit(1);
      }
      const { leggiDomandaJson } = await import('./domanda.mjs');
      const letta = leggiDomandaJson(testo, { conOrigine: false });
      if (letta.errore) { console.error(letta.errore); process.exit(1); }
      data.domanda = letta.domanda;
    }
  }

  // `--feedback`, `--piano`, `--fusione`, `--doppione-di` e `--motivo` hanno un comando solo ciascuno: altrove finirebbero nei dati senza effetto.
  {
    const intentoDi = () => [args[0], args[1]].find((a) => INTENTI_CONSEGNA.includes(a)) || '';
    const fuori = data.feedback !== undefined && cmd !== 'ticket' ? '--feedback vale solo con ticket'
      : data.motivo !== undefined && !(cmd === 'deliver' && intentoDi() === 'fixed') ? '--motivo vale solo con deliver fixed'
      : data.piano !== undefined && !(cmd === 'deliver' && intentoDi() === 'piano') ? '--piano vale solo con deliver piano'
      : data.pagina !== undefined && !(cmd === 'deliver' && intentoDi() === 'pagina') ? '--pagina vale solo con deliver pagina'
        : data.fusione !== undefined && !(cmd === 'deliver' && intentoDi() === 'status') ? '--fusione vale solo con deliver status --status done --reason gia_risolto'
          : data['doppione-di'] !== undefined && !(cmd === 'deliver' && intentoDi() === 'status') ? '--doppione-di vale solo con deliver status --status done --reason gia_risolto --fusione <sha>'
            : data.prova !== undefined && !(cmd === 'deliver' && INTENTI_CON_PROVA.includes(intentoDi())) ? `--prova vale solo con deliver ${INTENTI_CON_PROVA.join(', ')}`
              : (data.ripresa !== undefined || data['se-ripetuta'] !== undefined) && cmd !== 'release' ? `--${data.ripresa !== undefined ? 'ripresa' : 'se-ripetuta'} vale solo con release`
                : data.parziale !== undefined && cmd !== 'rapporto' ? '--parziale vale solo con rapporto'
                  : '';
    if (fuori) { console.error(`${fuori}: non ho fatto niente.`); process.exit(1); }
  }

  // `--stop` resta accettato per chi lo scrive ancora, ma non serve: è la
  // segnalazione che ferma il lavoro, e senza l'owner non saprebbe cosa
  // decidere. Stessa regola di dispatch --record-fixed --ferma.
  if (data.stop !== undefined) {
    const suFixed = cmd === 'deliver' && [args[0], args[1]].includes('fixed');
    if (data.stop !== true || !suFixed || !(data.domanda && typeof data.domanda === 'object')) {
      console.error('--stop vale solo su deliver fixed, senza valore, e insieme a --domanda <file.json> (che da sola ferma già il lavoro): non ho consegnato niente.');
      process.exit(1);
    }
  }

  // Il percorso VERO di questo strumento, non la forma corta: se sta girando
  // la copia fissata, `scripts/…` porterebbe a quello del ramo di lavoro —
  // cioè proprio la cosa che il contratto dei worker vieta di scrivere a mano.
  const canale = fileURLToPath(import.meta.url);
  const io = resolve(canale).split('\\').join('/');
  const usage = () => {
    console.error(`Uso: node "${io}" <probe|ticket|work|immagine|heartbeat|veglia|aspetta|release|deliver|operazione|segnala|rapporto|spesa|sporca|git-server|ramo-server|compare|domanda|risposta|chiusura> <segreto> [...]`);
    process.exit(1);
  };

  // `heartbeat` può girare senza posizionali (il biglietto viaggia nell'ambiente);
  // `domanda` e `risposta` del worker hanno il biglietto in `--biglietto`.
  if (!cmd || (!args[0] && !['heartbeat', 'domanda', 'risposta', 'segnala', 'rapporto', 'spesa'].includes(cmd))) usage();
  if (!Object.hasOwn(COMANDI, cmd)) usage();

  await COMANDI[cmd]({ cmd, args, data, flags, mano, canale, io, datiPerizia });
}
