// La tabella dei sottocomandi di scripts/manutentore.mjs: un sottocomando nuovo è una voce sola di COMANDI (più la sua riga
// in USO), controllo ed esecuzione insieme. main() non ne nomina nessuno. Prove: tests/unit/manutentoreDiviso.test.mjs.

import { execFileSync, spawnSync } from './lanci-nascosti.cjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aggiornaCloneServer, cloneDaLeggere } from './clone-del-server.mjs';
import { espandiInclusioni } from './role-text.mjs';
import { incrociFraRami, ramiInCorso, trovaInGit } from './su-main.mjs';
import { righeQuanto } from './fila-stato.mjs';
import { FASI as FASI_MIGRAZIONE, USO_FILA } from './fila-migrazione.mjs';
import { leggiIndice, leggiSchede, leggiNonFidati, fileProbabiliDi } from '../schede.mjs';
import { righeAttese } from './stato-attese.mjs';
import { giorniInterventi, righeCosti, righeFermi, righeInterventi } from './manutentore-fermi-costi.mjs';
import { rigaCorsia } from './manutentore-fusioni.mjs';
import { righePosti } from './manutentore-posti.mjs';
import { istanteIso } from './stato-pause.mjs';
import { USO_MODELLI, comandoModelli } from './manutentoreModelli.mjs';
import { USO_COMPITO, richiestaCompito, rigaCompito } from './manutentore-compito.mjs';
import { tutteLePagine } from './rapporti-pagine.mjs';
import { datiBilanci, datiDelPacchetto, datiSblocca, eCompito, filtroDaArgomenti, leggiOrdine, numeriDiAccendi, numeroDi, OPZIONI_DI, OPZIONI_SERVER, opzione, opzioniIgnote, richiestaIndicazione, richiestaSblocca, senzaOpzioni, titoloDelCompito, unaRiga, voceDi, vuoleServer } from './manutentore-argomenti.mjs';
import { canaleIndicazione, chiama, controlloPriorita, prioritaAttuali, rifiuto, SENZA_CREDENZIALE, tutteLeSchede } from './manutentore-canale.mjs';
import { contoCache, contoRifiuti, contoSessioni, richiestaRapporti, righeCache, righeCosto, righeRifiuti, righeSessioni } from './manutentore-rapporti.mjs';
import { bloccatiNellOrdine, conAtteseLocali, conNonFidati, conNumeri, domandeFerme, indiceDalServer, nomeCanale, numeriDellIndice, rifiutatiNellOrdine, rigaBloccato, rigaFuori, rigaLavoro, rigaOrdine, rigaRamo, rigaSchedaServer, righeProgramma, righeSpesa, righeStato, senzaChiusi, TESTO_CHIUSO, testoIncroci, testoIntero, testoPiccolo, testoTaccuino, titoloRami } from './manutentore-contesto.mjs';
import { bloccoDaRiscrivere, contestoRedattore, controllaNovita, indiceCapacita } from './manutentore-novita.mjs';
import '../../src/shared/feedbackAttese.js';
import '../../src/shared/prioritaTre.js';

const PRIORITA_TRE = globalThis.SN_PRIORITA_TRE;

const QUI = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// ── Le risposte in una riga ─────────────────────────────────────────────────

/** La riga sul segno dopo l'apertura: chiesto e non tornato dal server si dice, perché nessuno lo rimetterebbe. PURA. */
export function rigaSegnoServer(chiesto, r) {
  if (!chiesto) return '';
  if (r && r.lavoroServer === true && r.fiducia === 'fidato') return 'Segnato lavoro server: è fidato, lo prendono i lavori server.';
  // Non fidato nessuna routine lo prende: il server lo porta nei Ricevuti dell'owner a chiedere il timbro (#2217).
  if (r && r.lavoroServer === true) return 'Segnato lavoro server, non fidato: va nei Ricevuti dell\'owner a chiedere la fiducia, e col suo timbro lo prendono i lavori server.';
  // Il segno non aspetta l'owner (#2269, regola 6 del ruolo): se fidato entra nell'ordine lo stesso.
  return 'SEGNO NON MESSO: il server non ha confermato «lavoro server» (forse non lo conosce ancora). Il feedback esiste: non riaprirlo e non chiedere il segno all\'owner. Se è fidato mettilo nell\'ordine lo stesso: il primo giro consegna «design --reason locale» e il server lo segna da sé.';
}

/** La riga dopo `nota` o `sblocca`: lo sblocco di un guasto nelle note non scrive (#2215). PURA. */
export function rigaNotaOSblocco(x) {
  if (x.notaScritta === false) return `#${x.numero}: sbloccato (${x.sbloccato}), nelle note non ho scritto niente: il lavoro riparte con chi lo prende dopo.`;
  return `#${x.numero}: nota scritta${x.sbloccato ? `, il lavoro fermo (${x.sbloccato}) riparte con chi lo prende dopo` : ''}.`;
}

/** La risposta del server in una riga: canale, fiducia dell'indicazione e del testo del taccuino. PURA. */
export function rigaIndicazioneScritta(r) {
  const fiducia = r.fiducia === 'fidato' ? 'fidata: il manutentore la riceve sempre'
    : 'NON fidata: il manutentore fidato non la vede finché l\'owner non la rimette da Gestione';
  const testo = r.taccuinoFidato === false ? 'Il testo del taccuino resta non fidato, com\'era.' : 'Il testo del taccuino è rimasto fidato.';
  return `Indicazione ${r.id || '?'} nell'elenco, ${nomeCanale(r.canale)}, ${fiducia}. ${testo}`;
}

/** Il giorno in Italia (YYYY-MM-DD), come lo scrive il server. PURA. */
export function giornoDi(ms = Date.now()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
}

/** Il primo messaggio della chat: il file del contesto si legge intero, le indicazioni vanno nel taccuino. PURA. */
export function primoMessaggioChat(file, { classe = '' } = {}) {
  // Con la chiave owner-non-fidato (#2015) la chat risponde anche alle domande, e le risposte nascono non fidate.
  const domande = classe === 'owner-non-fidato'
    ? ' Con questa chiave registri anche le risposte dell\'owner alle sue domande: node scripts/domanda.mjs elenco, mostra D-n, rispondi D-n --scelta N, archivia D-n, riapri D-n; nascono non fidate e lui le rivede in Gestione, Domande.'
    : '';
  return `Sei il manutentore di Filo, in chat con l'owner. Il tuo contesto intero (ruolo, stato, taccuino, schede, rami) è nel file ${file}: leggilo tutto prima di rispondere. Hai i poteri e i limiti del ruolo. Ogni indicazione dell'owner la scrivi nel taccuino con: npm run manutentore -- indicazione <testo>.${domande} Poi chiedigli di cosa vuole parlare.`;
}

/** Bilanci e tetto in una riga, con quello che è cambiato. PURA. */
export function rigaBilanci(x) {
  const b = (x && x.bilanci) || {};
  const v = (k) => (b[k] === null || b[k] === undefined ? 'non scritto' : b[k]);
  const riga = `Bilanci: 3 → ${v('cap3')}, 2 → ${v('cap2')}, 1 → ${v('cap1')}; tetto totale delle verifiche ${v('tettoVerifiche')}.`;
  if (!Array.isArray(x && x.cambi)) return riga;
  return x.cambi.length ? `${riga} Cambiati: ${x.cambi.join(', ')} (scritto nel recap).` : `${riga} Niente da cambiare.`;
}

/** I lavori fidati dall'owner che l4 e l5 contano soltanto: li decide la regola del server (#3224). Solo il numero. PURA. */
function rigaAllaRegola(x) {
  const n = Number(x && x.allaRegola);
  return Number.isInteger(n) && n > 0 ? [`(${n} su lavori fidati dall'owner: li decide la regola del server, non tu)`] : [];
}

/** Le richieste L5 dei lavori fidati, una per riga coi file; quelle che restano all'owner lo dicono. PURA. */
export function righeL5(x) {
  const righe = [];
  for (const r of (x && x.richieste) || []) {
    righe.push(`${r.id}  #${String(r.numero || '').replace(/^#/, '')} (${r.repo}) ${String(r.sha || '').slice(0, 12)} ${r.ramo}: ${(r.controlli || []).join(', ')}`);
    for (const f of r.file || []) righe.push(`    ${f}`);
    if (r.fileOltre) righe.push(`    … e altri ${r.fileOltre}`);
    if (r.allOwner) righe.push(`    resta all'owner: ${r.allOwner.join('; ')}`);
    if (r.testoChiuso) righe.push(`    ${TESTO_CHIUSO}`);
  }
  if (!righe.length) righe.push('Nessuna richiesta L5 su lavori fidati a catena pulita.');
  if (x && x.nonFidate) righe.push(`(${x.nonFidate} su lavori non fidati o a catena sporca: restano all'owner)`);
  righe.push(...rigaAllaRegola(x));
  return righe;
}

/** I controlli di sicurezza bocciati sui lavori fidati, col perché. PURA. */
export function righeL4(x) {
  const righe = [];
  for (const b of (x && x.bocciature) || []) {
    righe.push(`#${String(b.num || '').replace(/^#/, '')} ${String(b.sha || '(senza commit)').slice(0, 40)} «${b.titolo || ''}»`);
    if (b.motivo) righe.push(...String(b.motivo).split('\n').map((l) => `    ${l}`));
    if (b.testoChiuso) righe.push(`    ${TESTO_CHIUSO}`);
  }
  if (!righe.length) righe.push('Nessun controllo bocciato su lavori fidati a catena pulita.');
  // La nota l'ha scritta un controllo non fidato: il server manda solo il fatto, e su quei lavori decide l'owner.
  for (const b of (x && x.soloFatti) || []) {
    righe.push(`#${String(b.num || '').replace(/^#/, '')}${b.branch ? ` ${b.branch}` : ''}: bocciato, nota scritta da un controllo non fidato, decide l'owner`);
  }
  if (x && x.nonFidate) righe.push(`(${x.nonFidate} su lavori non fidati o a catena sporca: restano all'owner)`);
  righe.push(...rigaAllaRegola(x));
  return righe;
}

export const USO =`Uso: npm run manutentore -- <sottocomando> [--ticket <biglietto>]
  contesto [--priorita 2] [--turno 1/3] | sveglia | stato [--fila] | schede | leggi <N> [--breve]   (stato --fila: la fila anche spenta, perché non parte ciascuno; leggi --breve: scheda, giro coi rilievi, intestazione e prima riga delle ultime 5 note, niente testo)
  quanto [N]                               (quanto manca a #N: lavori davanti e giorni, o letti prima se da giudicare; senza N i conti)
  giro | giro lancia [--migrazione | --catalogo] [--solo-lettura] | giro applica <id>   (giro di lettura: un compito legge i 50 da giudicare; tu vedi e applichi l'esito a scelte fisse)
  fila migrazione [stato | secco | applica | ritorno | accendi]   (SPEC-FILA § 4: a secco i conteggi; il resto a lotti, dopo il sì dell'owner)
  rapporti [N] [--sottonumeri] [--da D [--a D] | --giorni G] [--somma] [--cursore C] [--limite L] [--tutte] [--json]
  rapporti --cache [--giorni G | --da D [--a D]] [--json]   (per ruolo: cache scritta, rewarm e loro cause, rewarm dopo attese oltre 270 s per comando, attese, saldo dell'ora, token dei risultati per strumento)
  rapporti --rifiuti [--giorni G | --da D [--a D]] [--json] (per ruolo: Edit e Write rifiutati, con la causa)
  rapporti --sessioni [--giorni G | --da D [--a D]] [--json] (spesa per modello, chiamate fallite per causa e per strumento, le 10 più lente, contesto iniziale per ruolo)
  rami | incroci [N]                       [--cartella <dir delle schede>] [--giorni 30] [--senza-fetch] [--clone-server <dir>]
                                           (app e filo-security; incroci senza N: i file in comune fra i rami in corso)
  ordine | accendi <N,C-12,M,…>|--niente | parallelo <N>
  priorita <N> <0|1|2|3> [--fermo "<su cosa>"] | attesa <B> <A|C-12> [--togli] | pacchetto <N,M,…> [--server]
  ${USO_COMPITO}
                                           (istruzioni da stdin; data senza zona in ora italiana; risponde con l'id C-n)
  nota <N> - | sblocca <N> [nota] | archivia <N> <originale>
  taccuino | taccuino scrivi - --versione <V> | taccuino sezione <nome> - --versione <V>
  indicazione "<testo>" | indicazione togli <id>   (con la chiave; --owner: dal canale dell'owner, il suo token a mano da stdin)
  sveglia-tra <minuti> [--perche "…"] | sveglia-togli | segnali-letti
  account <A|B> spento|acceso | account primo <A|B|alterna> | routine spente|accese
  pausa togli <voce>                       (voci e pause in stato; colpi a zero, la voce riprova al giro dopo)
  recap [giorno] | recap scrivi - [--giorno YYYY-MM-DD]
  novita | novita consegna <file.json> | chat [--stampa]
  feedback "<titolo>" - [--priorita P] [--server]   (testo da stdin; --server: il codice sta nel server) | domanda <file.json> | domanda-fine <ruolo> - | --togli
  registro [parole] | spesa | reset <A|B> [annulla]   (l'owner ha resettato la settimana dell'account su claude.ai)
  fermi | costi | interventi [--giorni G]   (fermi sull'owner per tipo ed età; spesa a consumo e costo di un risveglio; cosa ha fatto l'owner)
  posti                                    (posti, lista d'attesa, credito Anthropic, freno comune, soglie della settimana)
  l5 | l5 approva <id> | l4 | l4 salta <N> <sha> | l4 rimanda <N> <sha> -   (L5 e controllo bocciato: solo lavori fidati a catena pulita)
  bilanci [--cap3 N] [--cap2 N] [--cap1 N] [--tetto N] | passa <N> [perché]   (giri finiti: fallo passare con un figlio)
  corsia <N> | corsia togli                (fusioni ferme: #N, fidato e coi controlli passati, davanti nella fila delle fusioni; uno alla volta)
  transizione [--applica]                  (solo l'owner: le priorità 2 scendono a 1; senza --applica conta e basta)
${USO_MODELLI}`;

// ── Quello che più comandi usano ────────────────────────────────────────────

export async function leggiStdin() {
  if (process.stdin.isTTY) return '';
  const pezzi = [];
  for await (const p of process.stdin) pezzi.push(p);
  return Buffer.concat(pezzi).toString('utf8');
}

const stampaJson = (o) => console.log(JSON.stringify(o, null, 2));

const esito = (r, riga) => {
  if (r.ok === false) { console.error(rifiuto(r)); return 4; }
  console.log(typeof riga === 'function' ? riga(r) : riga);
  if (r.avviso) console.error(`AVVISO: ${r.avviso}`);
  return 0;
};
const segnoServer = (chiesto, r) => {
  const riga = rigaSegnoServer(chiesto, r);
  if (riga) (r.lavoroServer === true ? console.log : console.error)(riga);
};

/** `trova` per i file probabili dai file di git dell'app e del clone del server `clone` (trovaInGit); un git che non legge: null. */
function trovaDelleSchede(root, clone) {
  // I file di main, non della cartella: chi lancia può stare su un ramo qualunque.
  const git = (dir, args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  const elenco = (dir) => {
    let testo;
    try { testo = git(dir, ['ls-tree', '-r', '--name-only', '--full-tree', 'origin/main']); } catch (_) { testo = git(dir, ['ls-files']); }
    return testo.split('\n').filter(Boolean);
  };
  try {
    let delServer = null;
    if (clone) { try { delServer = elenco(clone); } catch (_) { /* senza, i file del server sono «non so» */ } }
    return trovaInGit(elenco(root), delServer);
  } catch (_) { return null; }
}

// I rami vivi dell'app e di filo-security insieme (#2340): i lavori del server si incrociano come gli altri.
// `motivoServer` dice perché quelli del server mancano del tutto; `clone` è la cartella da cui si sono letti.
async function leggiRami({ argv, root, env, urlServer, giorni }, indice) {
  const senzaFetch = argv.includes('--senza-fetch');
  if (!senzaFetch) {
    try { execFileSync('git', ['-C', root, 'fetch', 'origin', '--prune', '--quiet'], { stdio: 'ignore', timeout: 120_000 }); } catch (e) {
      console.error(`AVVISO: git fetch non è riuscito (${String(e.message).split('\n')[0]}): i rami sono quelli dell'ultima volta.`);
    }
  }
  const fuori = {};
  const numeri = numeriDellIndice(indice);
  const app = senzaChiusi(conNumeri(ramiInCorso(root, { giorni, fuori, numeri }), indice), indice, fuori);
  // Un clone che manca si prepara alla prima lettura (#3168): la sessione cloud del manutentore non ne ha uno.
  const c = cloneDaLeggere({ root, env, scelta: opzione(argv, '--clone-server'), senzaFetch, url: urlServer });
  if (!c.dir) return { lista: app, fuori, clone: '', motivoServer: c.motivo, server: { avviso: c.avviso } };
  if (c.preparato) console.error(`Preparato il clone di filo-security in ${c.dir}, in sola lettura e senza file sul disco: le prossime letture lo aggiornano.`);
  const aggiornato = senzaFetch || c.preparato ? '' : aggiornaCloneServer(c.dir);
  const fuoriServer = {};
  try {
    const delServer = senzaChiusi(conNumeri(ramiInCorso(c.dir, { giorni, fuori: fuoriServer, numeri }), indice), indice, fuoriServer);
    const resto = rigaFuori(fuoriServer, giorni);
    const avviso = [aggiornato, resto ? `Sul server. ${resto}` : ''].filter(Boolean).join('\n');
    return { lista: [...app, ...delServer.map((r) => ({ ...r, repo: 'server' }))], fuori, clone: c.dir, motivoServer: '', server: { avviso } };
  } catch (e) {
    const errore = String(e.message).split('\n')[0];
    return { lista: app, fuori, clone: c.dir, motivoServer: `git non legge il clone ${c.dir} (${errore.slice(0, 160)})`,
      server: { avviso: `Rami del server NON letti dal clone ${c.dir}: ${errore}` } };
  }
}

const ramiLocali = (ctx) => leggiRami(ctx, conNonFidati(leggiIndice(ctx.cartella).aperti || [], leggiNonFidati(ctx.cartella)));

const num = (v, cosa) => (numeroDi(v) ? '' : `${cosa}: «${String(v ?? '').slice(0, 20)}» non è un numero di feedback`);
const ignote = (c, argv) => {
  const x = opzioniIgnote(c, argv);
  const senzaValore = x.some((o) => OPZIONI_SERVER.includes(o.split('=')[0])) ? '; --server non prende valori, si scrive da solo' : '';
  return x.length ? `${c} non conosce ${x.map((o) => o.slice(0, 30)).join(', ')} (conosce ${OPZIONI_DI[c].join(', ')})${senzaValore}` : '';
};
const validaFiltro = (argv) => { const f = filtroDaArgomenti(argv); return f.ok ? '' : f.motivo; };

// `contesto`, `sveglia` e `chat`: lo stesso contesto, stampato intero, stampato piccolo, o dato a una sessione nuova.
async function contesti({ cmd, argv, cred, cartella, giorni, ...ctx }) {
  // Il contesto intero (mattino, chat) sfoglia anche il deposito (#2823); la sveglia guarda il programma.
  const [st, tac, sc] = await Promise.all([chiama(cred, 'stato', { pronti: true }), chiama(cred, 'taccuino'), tutteLeSchede(cred, { deposito: cmd !== 'sveglia' })]);
  if (sc.ok === false) return esito(sc);
  const r = await leggiRami({ argv, giorni, ...ctx }, indiceDalServer(sc.schede));
  const { lista } = r;
  if (r.server.avviso) console.error(`AVVISO: ${r.server.avviso}`);
  const dirRuoli = join(QUI, 'routines', 'roles');
  const ruolo = espandiInclusioni(readFileSync(join(dirRuoli, 'manutentore.md'), 'utf8'), dirRuoli);
  const taccuino = tac.ok === false ? `Non letto: ${rifiuto(tac)}` : tac;
  const stato = st.ok === false ? { segnali: [] } : st;
  if (st.ok === false) console.error(`AVVISO: stato non letto: ${rifiuto(st)}`);
  if (cmd === 'sveglia') {
    const p = testoPiccolo({ ruolo, stato, taccuino, schede: sc.schede, rami: lista });
    if (!p.ok) { console.error(`RIFIUTATO: ${p.motivo}.`); return 1; }
    console.log(p.testo);
    return 0;
  }
  const [ferme, spesa] = await Promise.all([domandeFerme(cred, indiceDalServer(sc.schede), stato.ordine || []), chiama(cred, 'spesa')]);
  const scartate = [];
  const testo = testoIntero({
    ruolo, stato, taccuino, schede: sc.schede, locali: leggiSchede(cartella, { scartate }), scartate, rami: lista, fuori: r.fuori, giorni, ferme, spesa,
    motivoServer: r.motivoServer, filtro: filtroDaArgomenti(argv).filtro,
  });
  const misura = testo.split('\n').find((x) => x.startsWith('Misura del contesto:'));
  if (misura) console.error(misura);
  if (cmd === 'contesto') { console.log(testo); return 0; }
  const dir = join(tmpdir(), 'filo-manutentore');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `contesto-${giornoDi()}.md`);
  writeFileSync(file, testo, { encoding: 'utf8', mode: 0o600 });
  const messaggio = primoMessaggioChat(file, { classe: cred.classe || '' });
  if (argv.includes('--stampa')) { console.log(messaggio); return 0; }
  // Su Windows `claude` è uno script .cmd: senza shell non parte; fuori da Windows si lancia diretto.
  const r2 = process.platform === 'win32'
    ? spawnSync('claude', [`"${messaggio.replace(/"/g, '')}"`], { stdio: 'inherit', shell: true })
    : spawnSync('claude', [messaggio], { stdio: 'inherit' });
  if (r2.error) { console.error(`Non ho potuto aprire Claude Code (${r2.error.message}). Il contesto è in ${file}: aprilo in una sessione e incolla questo messaggio:\n${messaggio}`); return 1; }
  return r2.status ?? 0;
}

async function notaOSblocco({ cmd, argv, arg, cred }) {
  const testo = cmd === 'nota' ? (await leggiStdin()).trim() : richiestaSblocca(argv.slice(1)).testo;
  if (!testo && cmd === 'nota') { console.error('RIFIUTATO: la nota vuole il testo da stdin (nota 812 - <<\'FINE\' … FINE). Non ho scritto niente.'); return 1; }
  const r = await chiama(cred, cmd, { numero: numeroDi(arg), ...(testo ? { testo } : {}) });
  return esito(r, rigaNotaOSblocco);
}

// ── La tabella ──────────────────────────────────────────────────────────────

/**
 * Sottocomando → { valida?, esegui, vuoleArg?, locale?, primaDellaChiave? }.
 * - `valida(argv)`: il controllo che non chiede niente al server, il motivo del rifiuto o ''. PURA.
 * - `esegui(ctx)`: il codice d'uscita. ctx = { cmd, argv, arg, cred, cartella, giorni, root, env, urlServer, stdin, proprietario }.
 * - `vuoleArg`: senza un argomento si stampa l'uso. `locale`: viene da git e dalle schede locali, senza chiave né server.
 * - `primaDellaChiave(ctx)`: gira anche senza credenziale; un codice ferma lì, undefined prosegue.
 */
export const COMANDI = Object.freeze({
  contesto: { valida: validaFiltro, esegui: contesti },
  sveglia: { esegui: contesti },
  stato: {
    async esegui({ argv, cred }) { const r = await chiama(cred, 'stato', argv.includes('--fila') ? { fila: true } : {}); return esito(r, (x) => righeStato(x).join('\n')); },
  },
  schede: {
    async esegui({ argv, cred }) {
      const deposito = argv.includes('--deposito');
      const r = await tutteLeSchede(cred, { deposito });
      return esito(r, (x) => x.schede.map((s) => rigaSchedaServer(s)).join('\n') || (deposito ? 'Nessuna scheda aperta.' : 'Nessuna scheda in programma (--deposito per tutte le aperte).'));
    },
  },
  leggi: {
    vuoleArg: true,
    valida: (argv) => ignote('leggi', argv) || num(senzaOpzioni(argv.slice(1))[0], 'leggi'),
    async esegui({ argv, cred }) {
      const breve = argv.includes('--breve');
      const r = await chiama(cred, 'leggi', { numero: numeroDi(senzaOpzioni(argv.slice(1))[0]), ...(breve ? { breve: true } : {}) });
      if (r.ok === false) return esito(r);
      // Un server di prima di #3347 ignora la richiesta e dà tutto: lo si dice, non si spaccia per breve.
      if (breve && !r.breve) console.error('AVVISO: il server non conosce ancora la lettura breve: questa è la lettura intera.');
      stampaJson(r);
      return 0;
    },
  },
  rapporti: {
    valida(argv) { const q = richiestaRapporti(argv); return q.ok ? '' : q.motivo; },
    async esegui({ argv, cred, cartella }) {
      const q = richiestaRapporti(argv);
      const r = q.tutte ? await tutteLePagine((d) => chiama(cred, 'rapporti', d), q.dati) : await chiama(cred, 'rapporti', q.dati);
      if (r.ok === false) return esito(r);
      if (q.cache) {
        const conto = contoCache(r.rapporti);
        if (q.json) stampaJson({ finestra: r.finestra || null, ...conto });
        else console.log(righeCache(conto, r.finestra).join('\n'));
        return 0;
      }
      if (q.rifiuti) {
        const conto = contoRifiuti(r.rapporti, r.finestra);
        if (q.json) stampaJson({ finestra: r.finestra || null, ...conto });
        else console.log(righeRifiuti(conto, r.finestra).join('\n'));
        return 0;
      }
      if (q.sessioni) {
        const conto = contoSessioni(r.rapporti);
        if (q.json) stampaJson({ finestra: r.finestra || null, ...conto });
        else console.log(righeSessioni(conto, r.finestra).join('\n'));
        return 0;
      }
      if (q.dati.somma && !q.json) { console.log(righeCosto(r, leggiSchede(cartella)).join('\n')); return 0; }
      const { ok, ...resto } = r;
      stampaJson(resto);
      return 0;
    },
  },
  rami: {
    locale: true,
    async esegui(ctx) {
      const r = await ramiLocali(ctx);
      const titolo = titoloRami(r.lista, r.motivoServer).filter(Boolean).map((x) => x.replace(/^## /, ''));
      console.log([...titolo, r.lista.map(rigaRamo).join('\n') || 'Nessun ramo in corso.', rigaFuori(r.fuori, ctx.giorni), r.server.avviso].filter(Boolean).join('\n'));
      return 0;
    },
  },
  incroci: {
    locale: true,
    async esegui(ctx) {
      const { arg, cartella, root } = ctx;
      const r = await ramiLocali(ctx);
      const coda = [r.server.avviso].filter(Boolean);
      if (!arg || String(arg).startsWith('--')) {
        const coppie = incrociFraRami(r.lista);
        console.log([coppie.length
          ? coppie.map((c) => `${rigaLavoro(c.a)} e ${rigaLavoro(c.b)}: ${c.comuni.join(', ')}`).join('\n')
          : `Nessun file in comune fra i rami in corso (${r.lista.length}).`, ...coda].join('\n'));
        return 0;
      }
      const num = String(arg).replace(/^#/, '');
      // Di un fidato dalla scheda, di un non fidato dalla perizia (#2337.3).
      const fp = fileProbabiliDi(cartella, num);
      if (!fp) { console.error(`Nessuna scheda né perizia per #${num} in ${cartella}: un fidato la scrive con npm run feedback:schede -- scrivi --solo ${num}; un non fidato la riceve dalla perizia, dopo npm run feedback:schede -- elenca.`); return 1; }
      const s = fp.da === 'scheda' ? leggiSchede(cartella).find((x) => String(x.numero).replace(/^#/, '') === num) : null;
      const scheda = s || { numero: num, file_probabili: fp.file };
      const perizia = fp.da === 'perizia' ? [`I file probabili di #${num} vengono dalla perizia.`] : [];
      console.log([testoIncroci(scheda, r.lista, { radice: root, motivoServer: r.motivoServer, trova: trovaDelleSchede(root, r.clone) }), ...perizia, ...coda].join('\n'));
      return 0;
    },
  },
  ordine: {
    async esegui({ cred, cartella }) {
      const [st, sc] = await Promise.all([chiama(cred, 'stato', { pronti: true }), tutteLeSchede(cred)]);
      if (st.ok === false) return esito(st);
      const locale = leggiIndice(cartella).aperti;
      return esito(st, () => [rigaOrdine(st.ordine || [], sc.ok === false ? (locale || []) : conAtteseLocali(indiceDalServer(sc.schede), locale), { vivi: st.ordineVivi, pronti: st.pronti }),
        ...((st.ordine || []).length ? righeAttese(st.attese) : []),
        `Parallelismo: N ${st.parallelismo ?? 'non scritto'}, vale ${st.parallelismoEffettivo} sotto il freno dell'owner (${st.freno}).`].join('\n'));
    },
  },
  accendi: {
    valida: (argv) => (argv[1] === '--niente' ? '' : (leggiOrdine(numeriDiAccendi(argv.slice(1)).join(',')).motivo || '')),
    // Un ordine con numeri che non possono partire si rifiuta prima di scriverlo (rifiutatiNellOrdine).
    async primaDellaChiave({ argv, arg, cred, cartella }) {
      if (arg === '--niente') return undefined;
      const numeri = leggiOrdine(numeriDiAccendi(argv.slice(1)).join(',')).numeri;
      // Chi aspetta chi lo sa l'indice delle schede, che tiene solo le attese che fermano ancora (schede.mjs, apertiDaRighe).
      const { aperti: indice, fidato, creato } = leggiIndice(cartella);
      const indiceDel = creato ? creato.slice(0, 16).replace('T', ' ') : '';
      const locali = bloccatiNellOrdine(numeri, indice);
      let vivi = null;
      if (locali.length && cred) {
        const st = await chiama(cred, 'stato', { provaOrdine: numeri }).catch(() => null);
        vivi = st && st.ok !== false && Array.isArray(st.viviDellaProva) ? st.viviDellaProva : null;
      }
      const bloccati = rifiutatiNellOrdine(locali, vivi);
      if (bloccati.length) {
        console.error([
          'RIFIUTATO: nell\'ordine ci sono feedback che non possono partire: non si accenderebbero mai, e un ordine di soli numeri fermi vale come nessun ordine.',
          ...bloccati.map((b) => `  - ${rigaBloccato(b)}`),
          `Non ho scritto niente.${indiceDel ? ` Le attese sono quelle dell'indice del ${indiceDel}: se è vecchio, npm run feedback:schede -- elenca.` : ''}${indice && !fidato ? ' L\'indice non ha il timbro dello script: rilancia npm run feedback:schede -- elenca.' : ''}${vivi ? '' : ' Il server non ha detto quali numeri muove: il rifiuto viene dal solo indice.'}`,
        ].join('\n'));
        return 1;
      }
      if (!indice) console.error('AVVISO: senza l\'indice delle schede non so chi aspetta chi: un feedback dell\'ordine che aspetta uno fuori non partirebbe, e fermerebbe gli altri primi lavori (npm run feedback:schede -- elenca).');
      return undefined;
    },
    async esegui({ argv, arg, cred }) {
      let numeri = [];
      if (arg !== '--niente') numeri = leggiOrdine(numeriDiAccendi(argv.slice(1)).join(',')).numeri;
      const r = await chiama(cred, 'ordine', { ordine: numeri });
      return esito(r, (x) => [rigaOrdine(x.ordine || numeri, [], { vivi: x.ordineVivi, pronti: x.pronti }), ...righeProgramma(x.programma), `Vale un parallelismo di ${x.parallelismoEffettivo}.`].join('\n'));
    },
  },
  parallelo: {
    vuoleArg: true,
    valida: ([, a]) => (/^\d{1,2}$/.test(String(a)) && Number(a) >= 1 ? '' : 'parallelo vuole un intero da 1 in su (il server lo tiene sotto il freno dell\'owner)'),
    async esegui({ arg, cred }) { const r = await chiama(cred, 'ordine', { parallelismo: Number(arg) }); return esito(r, (x) => `Parallelismo ${x.parallelismo}: ne valgono ${x.parallelismoEffettivo}, sotto il freno dell'owner.`); },
  },
  giro: {
    async esegui({ argv, cred }) {
      // I testi li legge un compito col biglietto suo: da qui si lancia, si guarda l'esito e lo si applica (#3042).
      const G = await import('../giro-lettura.mjs');
      return G.manutentoreGiro(argv.slice(1), (op, d) => chiama(cred, op, d));
    },
  },
  priorita: {
    vuoleArg: true,
    valida: ([, a, b]) => num(a, 'priorita') || (PRIORITA_TRE.leggi(b) === null ? 'la priorità è 0, 1, 2 o 3' : ''),
    async esegui({ argv, arg, cred }) {
      const num = numeroDi(arg);
      const [ora] = await prioritaAttuali(cred, num);
      const c = controlloPriorita(ora.priorita, argv[2], ora);
      if (!c.ok) { console.error(`RIFIUTATO: #${num}: ${c.motivo}. Non ho scritto niente.`); return 1; }
      const fermo = opzione(argv, '--fermo');
      const r = await chiama(cred, 'priorita', { numero: num, priorita: c.valore, ...(fermo !== undefined ? { fermo } : {}) });
      return esito(r, (x) => `#${x.numero}: priorità da ${x.da ?? '?'} a ${x.a}${x.fermo ? `, fermo: ${unaRiga(x.fermo)}` : ''}.`);
    },
  },
  attesa: {
    vuoleArg: true,
    valida: ([, a, b]) => num(a, 'attesa') || (voceDi(b) ? '' : `attesa: chi aspetta: «${String(b ?? '').slice(0, 20)}» non è un numero di feedback né l'id di un compito (C-12)`),
    async esegui({ argv, arg, cred }) {
      const togli = argv.includes('--togli');
      const atteso = voceDi(argv[2]);
      const nome = (v) => globalThis.SN_FB_ATTESE.etichetta({ num: v });
      const r = await chiama(cred, togli ? 'attesa.togli' : 'attesa', { numero: numeroDi(arg), aspetta: atteso });
      return esito(r, (x) => (togli ? `#${x.numero} non aspetta più ${nome(x.tolta)}.` : x.gia ? `#${numeroDi(arg)} aspettava già ${nome(atteso)}.`
        : [`#${x.numero} aspetta ${nome(x.aspetta)}${x.sbloccato ? ': il lavoro fermo riparte quando arriva' : eCompito(x.aspetta) ? ': parte quando il compito chiude' : ''}.`,
          ...righeProgramma(x.programma)].join('\n')));
    },
  },
  pacchetto: {
    vuoleArg: true,
    valida: (argv) => ignote('pacchetto', argv) || datiDelPacchetto(argv.slice(1)).motivo || '',
    async esegui({ argv, cred }) {
      const server = vuoleServer(argv);
      const r = await chiama(cred, 'pacchetto', Object.assign(datiDelPacchetto(argv.slice(1)), server ? { lavoroServer: true } : {}));
      const fatto = esito(r, (x) => [
        `Nato il pacchetto #${x.pacchetto} (${x.fiducia}): assorbe ${x.unisce.map((n) => `#${n}`).join(', ')}, che escono dalla coda e alla sua fusione si chiudono come risolti.`,
        x.attese && x.attese.length ? `Aspetta ${x.attese.join(', ')}, come gli originali.` : '',
        x.attesePassate ? `${x.attesePassate === 1 ? 'Un feedback che aspettava un originale aspetta' : `${x.attesePassate} feedback che aspettavano un originale aspettano`} il pacchetto.` : '',
        x.fuori && x.fuori.length ? `RESTANO FUORI (cambiati nel frattempo): ${x.fuori.join('; ')}.` : '',
      ].filter(Boolean).join('\n'));
      if (!fatto) segnoServer(server, r);
      return fatto;
    },
  },
  nota: { vuoleArg: true, valida: ([, a]) => num(a, 'nota'), esegui: notaOSblocco },
  sblocca: {
    valida(argv) { const q = richiestaSblocca(argv.slice(1)); return q.ok ? '' : q.motivo; },
    // Lo sblocco dell'owner (#1961) resta: senza una chiave di classe passa dal canale dell'owner.
    async primaDellaChiave({ argv, cred }) {
      if (cred) return undefined;
      const q = richiestaSblocca(argv.slice(1));
      const { chiamaOwner } = await import('../domanda.mjs');
      try {
        await chiamaOwner({ op: 'sblocca', ...datiSblocca(q, q.testo) }, { funzione: 'ownerManutentore' });
      } catch (e) { console.error(`RIFIUTATO: ${e.message}`); return 2; }
      console.log(`${q.compito || `#${q.numero}`} sbloccato: lo riprende chi arriva dopo.`);
      return 0;
    },
    async esegui(ctx) {
      const { cmd, argv, cred } = ctx;
      const q = richiestaSblocca(argv.slice(1));
      if (q.compito) {
        const r = await chiama(cred, cmd, datiSblocca(q, q.testo || 'Sbloccato dal manutentore: riprendi.'));
        return esito(r, (x) => `${x.compito}: sbloccato, riparte con chi lo prende dopo.`);
      }
      return notaOSblocco(ctx);
    },
  },
  archivia: {
    vuoleArg: true,
    valida: ([, a, b]) => num(a, 'archivia') || num(b, 'archivia: l\'originale'),
    async esegui({ argv, arg, cred }) {
      const num = numeroDi(arg);
      const originale = numeroDi(argv[2]);
      // Doppione di una 3: la 3 resta aperta nell'originale, e il server ricontrolla che quello vada avanti.
      const [ora, dove] = await prioritaAttuali(cred, num, originale);
      const c = PRIORITA_TRE.archiviazione(ora.priorita, { continuaA: dove.priorita, maiScritta: ora.maiScritta });
      if (!c.ok) { console.error(`RIFIUTATO: #${num}: ${c.motivo}. Non ho scritto niente.`); return 1; }
      const r = await chiama(cred, 'archivia', { numero: num, doppioneDi: originale });
      return esito(r, (x) => `#${x.numero} archiviato, doppione di #${x.doppioneDi}.`);
    },
  },
  taccuino: {
    valida(argv) {
      const [, a, b] = argv;
      if (a !== undefined && !String(a).startsWith('--') && a !== 'scrivi' && a !== 'sezione') return `taccuino non conosce «${String(a).slice(0, 30)}»: taccuino, taccuino scrivi o taccuino sezione`;
      // La forma del nome la giudica solo il server (manutentoreRegole.validaSezione): qui basta che ci sia.
      if (a === 'sezione' && (!String(b ?? '').trim() || b === '-' || String(b).startsWith('--'))) return 'taccuino sezione vuole il nome della sezione, come nelle intestazioni del taccuino (stato, problemi…), prima del «-»';
      const versione = /^\d+$/.test(String(opzione(argv, '--versione') ?? ''));
      return (a === 'scrivi' || a === 'sezione') && !versione ? `taccuino ${a} vuole --versione <V>, il numero che hai letto col taccuino: senza, un'indicazione dell'owner scritta in mezzo sparirebbe` : '';
    },
    async esegui({ argv, arg, cred }) {
      if (arg === 'scrivi') {
        const testo = await leggiStdin();
        if (!testo.trim()) { console.error('RIFIUTATO: il taccuino da stdin è vuoto, e riscriverlo così lo cancellerebbe tutto (taccuino scrivi - --versione V <<\'FINE\' … FINE). Non ho scritto niente.'); return 1; }
        const r = await chiama(cred, 'taccuino.scrivi', { testo, versione: Number(opzione(argv, '--versione')) });
        return esito(r, (x) => `Taccuino riscritto (versione ${x.versione}).`);
      }
      if (arg === 'sezione') {
        const sezione = String(argv[2]);
        const testo = await leggiStdin();
        if (!testo.trim()) { console.error(`RIFIUTATO: la sezione «${sezione}» da stdin è vuota: se non resta niente scrivi «nessuno» (taccuino sezione ${sezione} - --versione V <<'FINE' … FINE). Non ho scritto niente.`); return 1; }
        const r = await chiama(cred, 'taccuino.sezione', { sezione, testo, versione: Number(opzione(argv, '--versione')) });
        return esito(r, (x) => `Sezione «${x.sezione || sezione}» riscritta, il resto del taccuino com'era (versione ${x.versione}).`);
      }
      const r = await chiama(cred, 'taccuino');
      return esito(r, (x) => testoTaccuino(x).join('\n'));
    },
  },
  indicazione: {
    vuoleArg: true,
    valida: (argv) => (richiestaIndicazione(argv.slice(1)).togli || richiestaIndicazione(argv.slice(1)).testo ? '' : 'l\'indicazione è un testo non vuoto'),
    // Tutta qui: con --owner si scrive anche senza chiave, e chi non ha né l'una né l'altro legge un rifiuto suo.
    async primaDellaChiave({ argv, cred, stdin, proprietario }) {
      const q = richiestaIndicazione(argv.slice(1));
      const canale = canaleIndicazione({ owner: argv.includes('--owner'), cred });
      if (!canale) { console.error(`RIFIUTATO: ${SENZA_CREDENZIALE}. Dal canale dell'owner solo con --owner e il suo token sullo standard input. Non ho chiamato il server.`); return 1; }
      const riga = (x) => (q.togli ? `Indicazione ${x.id || q.togli} tolta dall'elenco.` : rigaIndicazioneScritta(x));
      if (canale === 'owner') {
        const refreshToken = String(await stdin()).trim();
        if (!refreshToken) { console.error('RIFIUTATO: con --owner il token dell\'owner arriva a mano sullo standard input, e non c\'è. Non ho chiamato il server.'); return 1; }
        try {
          const r = await (await proprietario())(q.togli ? { op: 'indicazione.togli', id: q.togli } : { op: 'indicazione', testo: q.testo }, { funzione: 'ownerManutentore', refreshToken });
          console.log(riga(r));
          return 0;
        } catch (e) { console.error(`RIFIUTATO: ${e.message}`); return 2; }
      }
      const r = await chiama(cred, q.togli ? 'taccuino.indicazione.togli' : 'taccuino.indicazione', q.togli ? { id: q.togli } : { testo: q.testo });
      if (r.ok === false) { console.error(rifiuto(r)); return 4; }
      console.log(riga(r));
      return 0;
    },
  },
  'sveglia-tra': {
    vuoleArg: true,
    valida: ([, a]) => (Number(a) >= 5 ? '' : 'la sveglia più vicina è fra 5 minuti'),
    async esegui({ argv, arg, cred }) {
      const perche = opzione(argv, '--perche');
      const r = await chiama(cred, 'sveglia', { traMinuti: Number(arg), ...(perche ? { perche } : {}) });
      return esito(r, (x) => `Sveglia alle ${x.sveglia.alle}.`);
    },
  },
  'sveglia-togli': {
    async esegui({ cred }) { const r = await chiama(cred, 'sveglia', { togli: true }); return esito(r, 'Sveglia tolta: vale il battito.'); },
  },
  'segnali-letti': {
    async esegui({ cred }) { const r = await chiama(cred, 'segnali.letti', {}); return esito(r, (x) => `${x.letti} segnali segnati come letti.`); },
  },
  account: {
    vuoleArg: true,
    valida: ([, a, b]) => (a === 'primo' ? (['A', 'B', 'alterna'].includes(b) ? '' : 'account primo A, B o alterna')
      : (['A', 'B'].includes(a) && ['spento', 'acceso'].includes(b) ? '' : 'account <A|B> spento|acceso')),
    async esegui({ argv, arg, cred }) {
      const dati = arg === 'primo' ? { primo: argv[2] === 'alterna' ? '' : argv[2] } : { [argv[2] === 'spento' ? 'spegni' : 'accendi']: arg };
      const r = await chiama(cred, 'account', dati);
      return esito(r, (x) => `Account: primo ${x.primo || 'alternanza'}; spenti ${Object.entries(x.spenti || {}).filter(([, v]) => v).map(([k]) => k).join(', ') || 'nessuno'}.`);
    },
  },
  // Quali voci hanno una pausa lo sa il server, che rifiuta le altre col loro elenco (#2560).
  pausa: {
    vuoleArg: true,
    valida: ([, a, b]) => (a === 'togli' && b ? '' : 'pausa togli <voce>'),
    async esegui({ argv, cred }) {
      const r = await chiama(cred, 'pausa.togli', { voce: String(argv[2]) });
      return esito(r, (x) => `Pausa di ${x.voce} tolta (era fino a ${istanteIso(x.eraFinoMs)}, fallimenti di fila ${Number(x.colpi) || 0}): riprova al prossimo giro, entro dieci minuti.`);
    },
  },
  routine: {
    vuoleArg: true,
    valida: ([, a]) => (['spente', 'accese'].includes(a) ? '' : 'routine spente oppure accese'),
    async esegui({ arg, cred }) { const r = await chiama(cred, 'routine', { accese: arg === 'accese' }); return esito(r, (x) => `Routine ${x.accese ? 'accese' : 'spente'}.`); },
  },
  recap: {
    async esegui({ argv, arg, cred }) {
      if (arg === 'scrivi') {
        const giorno = opzione(argv, '--giorno');
        const r = await chiama(cred, 'recap.scrivi', { testo: await leggiStdin(), ...(giorno ? { giorno } : {}) });
        return esito(r, (x) => `Recap del ${x.giorno} scritto.`);
      }
      const r = await chiama(cred, 'recap', arg ? { giorno: arg } : { limite: 1 });
      const fogli = r.ok === false ? [] : (Array.isArray(r.recap) ? r.recap : r.recap ? [r.recap] : []);
      return esito(r, () => fogli.map((f) => `## ${f.giorno}\n\n${f.testo}`).join('\n\n') || 'Nessun recap.');
    },
  },
  novita: {
    valida: ([, a, b]) => (a === 'consegna' && !b ? 'novita consegna vuole il file JSON della riscrittura' : ''),
    async esegui({ argv, arg, cred, root }) {
      let consegna = null;
      if (arg === 'consegna') {
        try { consegna = JSON.parse(readFileSync(resolve(String(argv[2] || '')), 'utf8')); } catch (e) { console.error(`RIFIUTATO: il file della consegna non si legge come JSON (${e.message}).`); return 1; }
      }
      // Le righe del commit che la pubblicazione costruirà: con quelle di un main più avanti la riscrittura verrebbe scartata.
      const sha = consegna && typeof consegna.commit === 'string' && /^[0-9a-f]{7,40}$/.test(consegna.commit) ? consegna.commit : '';
      const [bl, sc, st] = [await bloccoDaRiscrivere(root, sha), await tutteLeSchede(cred, { deposito: true }), await chiama(cred, 'stato')];
      if (sc.ok === false) return esito(sc);
      if (st.ok === false) return esito(st);
      const ordine = st.ordine || [];
      if (bl.errore) { console.error(`RIFIUTATO: ${bl.errore}.`); return 1; }
      const blocco = bl.blocco;
      if (!blocco) { console.error('RIFIUTATO: non trovo il blocco in cima alle novità.'); return 1; }
      if (arg !== 'consegna') { console.log(contestoRedattore({ blocco, capacita: await indiceCapacita(root), schede: sc.schede, ordine, commit: bl.commit, motivo: bl.motivo })); return 0; }
      const c = controllaNovita(consegna, { blocco, schede: sc.schede, ordine });
      if (!c.ok) { console.error(`RIFIUTATO, non consegnato:\n- ${c.errori.join('\n- ')}`); return 1; }
      const r = await chiama(cred, 'novita', c.novita);
      return esito(r, (x) => `Novità della ${x.versione} accettate dal server (${x.righe} righe): escono con la prossima pubblicazione, al posto delle righe che hai letto.`);
    },
  },
  chat: { valida: validaFiltro, esegui: contesti },
  transizione: {
    // La discesa delle 2 a 1 (SPEC-MANUTENTORE § 2) è dell'owner, una volta: a secco finché non dice --applica.
    async primaDellaChiave({ argv }) {
      const { chiamaOwner } = await import('../domanda.mjs');
      try {
        const r = await chiamaOwner({ op: 'transizione', applica: argv.includes('--applica') }, { funzione: 'ownerManutentore' });
        console.log(r.applicata
          ? `Scese a 1: ${r.scesi} priorità 2.${r.illeggibili ? ` ${r.illeggibili} non si sono lette e sono rimaste com'erano.` : ''}`
          : `A secco: scenderebbero a 1 ${r.scesi} priorità 2${r.illeggibili ? ` (${r.illeggibili} illeggibili)` : ''}. Con --applica si scrivono.`);
        return 0;
      } catch (e) { console.error(`RIFIUTATO: ${e.message}`); return 2; }
    },
  },
  feedback: {
    vuoleArg: true,
    valida(argv) {
      const p = opzione(argv, '--priorita');
      // Una priorità storta arriverebbe al server come null, e un null vale 0: il feedback nascerebbe rimandato.
      if (p !== undefined && !/^[0-3]$/.test(String(p))) return `--priorita: «${String(p).slice(0, 20)}» non è un intero da 0 a 3`;
      return ignote('feedback', argv) || (senzaOpzioni(argv.slice(1)).filter((x) => x !== '-').join(' ').trim() ? '' : 'feedback vuole il titolo, poi - e il testo da stdin');
    },
    async esegui({ argv, cred }) {
      const testo = (await leggiStdin()).trim();
      if (!testo) { console.error('RIFIUTATO: il feedback vuole il testo da stdin (feedback "<titolo>" - <<\'FINE\' … FINE). Non ho scritto niente.'); return 1; }
      const p = opzione(argv, '--priorita');
      const server = vuoleServer(argv);
      const r = await chiama(cred, 'feedback', { titolo: senzaOpzioni(argv.slice(1)).filter((a) => a !== '-').join(' '), testo, ...(p !== undefined ? { priorita: Number(p) } : {}), ...(server ? { lavoroServer: true } : {}) });
      const fatto = esito(r, (x) => `Aperto #${x.numero}${x.fiducia ? ` (${x.fiducia})` : ''}.`);
      if (!fatto) segnoServer(server, r);
      return fatto;
    },
  },
  compito: {
    vuoleArg: true,
    valida(argv) {
      const q = richiestaCompito(argv);
      return ignote('compito', argv) || (q.ok ? '' : q.motivo) || (titoloDelCompito(argv).trim() ? '' : 'compito vuole il titolo, poi - e le istruzioni da stdin');
    },
    async esegui({ argv, cred }) {
      const istruzioni = (await leggiStdin()).trim();
      if (!istruzioni) { console.error('RIFIUTATO: il compito vuole le istruzioni da stdin (compito "<titolo>" - <<\'FINE\' … FINE). Non ho scritto niente.'); return 1; }
      const q = richiestaCompito(argv, { titolo: titoloDelCompito(argv), istruzioni });
      if (!q.ok) { console.error(`RIFIUTATO: ${q.motivo}. Non ho scritto niente.`); return 1; }
      const r = await chiama(cred, 'compito', q.dati);
      return esito(r, (x) => rigaCompito(x, q.dati));
    },
  },
  domanda: {
    vuoleArg: true,
    async esegui({ arg, cred }) {
      let domanda;
      try { domanda = JSON.parse(readFileSync(resolve(String(arg)), 'utf8')); } catch (e) { console.error(`RIFIUTATO: il file della domanda non si legge come JSON (${e.message}). Non ho scritto niente.`); return 1; }
      const r = await chiama(cred, 'domanda', { domanda });
      return esito(r, (x) => `Domanda ${x.domanda} aperta: la smista l'agente prima che arrivi all'owner.`);
    },
  },
  'domanda-fine': {
    vuoleArg: true,
    valida: ([, a]) => (/^[a-z][a-z0-9-]{1,40}$/.test(String(a)) ? '' : 'domanda-fine vuole il ruolo (per esempio verifier), poi - e il testo da stdin, o --togli'),
    async esegui({ argv, arg, cred }) {
      const togli = argv.includes('--togli');
      const testo = togli ? null : (await leggiStdin()).trim();
      if (!togli && !testo) { console.error('RIFIUTATO: la domanda di fine turno vuole il testo da stdin, o --togli. Non ho scritto niente.'); return 1; }
      const r = await chiama(cred, 'domanda.fine', { slot: String(arg), testo });
      return esito(r, (x) => (togli ? `Domanda di fine turno di ${x.slot} tolta.` : `Domanda di fine turno di ${x.slot} scritta.`));
    },
  },
  registro: {
    async esegui({ argv, cred }) {
      const r = await chiama(cred, 'registro', { parole: senzaOpzioni(argv.slice(1)).join(' ') });
      if (r.ok === false) return esito(r);
      const voci = Array.isArray(r.voci) ? r.voci : [];
      if (r.assente || r.errore) console.error(`AVVISO: ${unaRiga(r.assente || r.errore)}`);
      console.log(voci.map((v) => `- ${unaRiga(v.id || '')} «${unaRiga(v.titolo || '')}»: ${unaRiga(v.principio || '')}`).join('\n') || 'Nessun principio trovato.');
      if (r.altre) console.log(`(e altri ${r.altre}: restringi le parole)`);
      return 0;
    },
  },
  spesa: {
    async esegui({ cred }) { const r = await chiama(cred, 'spesa'); return esito(r, (x) => righeSpesa(x).join('\n')); },
  },
  // Lo stesso «Ho resettato» di Gestione → Crediti (#2884); `annulla` lo disfa per qualche minuto.
  reset: {
    valida: ([, a, b]) => (['A', 'B'].includes(a) && (b === undefined || b === 'annulla') ? '' : 'reset <A|B> [annulla]'),
    async esegui({ argv, arg, cred }) {
      const r = await chiama(cred, 'crediti.reset', { account: arg, annulla: argv[2] === 'annulla' });
      return esito(r, (x) => [argv[2] === 'annulla' ? `Reset di ${arg} annullato: torna il conto di prima.` : `Reset di ${arg} registrato: i dollari ripartono da zero, le pause per quota sono finite.`,
        ...righeSpesa(x.spesa)].join('\n'));
    },
  },
  // L4, L5 e giri finiti (#2338): il server li accetta solo da un biglietto pulito, su un lavoro fidato a catena pulita.
  l5: {
    async esegui({ argv, arg, cred }) {
      if (arg === 'approva') {
        if (!argv[2]) { console.error('RIFIUTATO: l5 approva <id della richiesta> (l5 la elenca). Non ho scritto niente.'); return 1; }
        const r = await chiama(cred, 'l5.approva', { id: String(argv[2]) });
        return esito(r, (x) => `#${String(x.numero || '').replace(/^#/, '')} (${x.repo}): L5 approvata, esito ${x.result || x.esito || 'registrato'}.`);
      }
      const r = await chiama(cred, 'l5.elenco');
      return esito(r, (x) => righeL5(x).join('\n'));
    },
  },
  l4: {
    async esegui({ argv, arg, cred }) {
      if (arg === 'salta') {
        const num = numeroDi(argv[2]);
        if (!num || !argv[3]) { console.error('RIFIUTATO: l4 salta <N> <sha del commit bocciato> (l4 li elenca). Non ho scritto niente.'); return 1; }
        const r = await chiama(cred, 'l4.salta', { numero: num, sha: String(argv[3]) });
        return esito(r, (x) => `#${x.numero}: controllo saltato, esito ${x.esito || 'registrato'}.`);
      }
      if (arg === 'rimanda') {
        const num = numeroDi(argv[2]);
        if (!num || !argv[3] || argv[3] === '-') { console.error('RIFIUTATO: l4 rimanda <N> <sha del commit bocciato> - (l4 li elenca; cosa correggere da stdin). Non ho scritto niente.'); return 1; }
        const testo = (await leggiStdin()).trim();
        if (!testo) { console.error('RIFIUTATO: l4 rimanda vuole da stdin cosa correggere (l4 rimanda 812 <sha> - <<\'FINE\' … FINE). Non ho scritto niente.'); return 1; }
        const r = await chiama(cred, 'l4.rimanda', { numero: num, sha: String(argv[3]), testo });
        return esito(r, (x) => `#${x.numero}: rimandato in correzione; lo riprende un correttore col tuo testo.`);
      }
      const r = await chiama(cred, 'l4.elenco');
      return esito(r, (x) => righeL4(x).join('\n'));
    },
  },
  bilanci: {
    async esegui({ argv, cred }) {
      const d = datiBilanci(argv);
      if (d.errore) { console.error(`RIFIUTATO: ${d.errore}. Non ho scritto niente.`); return 1; }
      const r = await chiama(cred, 'bilanci', d.dati);
      return esito(r, rigaBilanci);
    },
  },
  passa: {
    vuoleArg: true,
    async esegui({ argv, arg, cred }) {
      const testo = senzaOpzioni(argv.slice(2)).join(' ').trim();
      const r = await chiama(cred, 'passa', { numero: numeroDi(arg), ...(testo ? { testo } : {}) });
      return esito(r, (x) => `#${x.numero} passa al controllo di sicurezza${x.figli && x.figli.length ? `; quello che resta va in ${x.figli.join(', ')}` : ''}.`);
    },
  },
  corsia: {
    valida: ([, a]) => (a === 'togli' ? '' : num(a, 'corsia')),
    async esegui({ arg, cred }) {
      const togli = arg === 'togli';
      const r = await chiama(cred, togli ? 'corsia.togli' : 'corsia', togli ? {} : { numero: numeroDi(arg) });
      return esito(r, (x) => rigaCorsia(x, togli));
    },
  },
  quanto: {
    valida: ([, a]) => (a === undefined ? '' : num(a, 'quanto')),
    async esegui({ arg, cred }) { const r = await chiama(cred, 'stato', { quanto: arg ? numeroDi(arg) : '' }); return esito(r, (x) => righeQuanto(x.quanto).join('\n')); },
  },
  // #3116: i lavori fermi sull'owner, la spesa a consumo col costo di un risveglio, gli interventi dell'owner.
  fermi: {
    async esegui({ cred }) { const r = await chiama(cred, 'fermi'); return esito(r, (x) => righeFermi(x).join('\n')); },
  },
  costi: {
    async esegui({ cred }) { const r = await chiama(cred, 'costi'); return esito(r, (x) => righeCosti(x).join('\n')); },
  },
  interventi: {
    valida(argv) { const g = giorniInterventi(opzione(argv, '--giorni')); return g.ok ? '' : g.motivo; },
    async esegui({ argv, cred }) {
      const g = giorniInterventi(opzione(argv, '--giorni'));
      const r = await chiama(cred, 'interventi', g.giorni ? { giorni: g.giorni } : {});
      return esito(r, (x) => righeInterventi(x).join('\n'));
    },
  },
  posti: {
    async esegui({ cred }) { const r = await chiama(cred, 'posti'); return esito(r, (x) => righePosti(x).join('\n')); },
  },
  fila: {
    valida: ([, a, b]) => (a === 'migrazione' && (b === undefined || FASI_MIGRAZIONE.includes(b)) ? '' : USO_FILA),
    async esegui({ argv, cred }) {
      const { comandoFila } = await import('./fila-migrazione.mjs');
      return comandoFila(argv.slice(1), (op, d) => chiama(cred, op, d));
    },
  },
  modelli: { esegui: ({ argv, cred, stdin }) => comandoModelli(argv, { chiama, cred, stdin, esito }) },
});

export const SOTTOCOMANDI = Object.freeze(Object.keys(COMANDI));

/** I controlli che non chiedono niente al server: numeri, valori, un testo da stdin. '' se va bene. PURA. */
export function controlliLocali(cmd, argv) {
  const c = Object.hasOwn(COMANDI, cmd) ? COMANDI[cmd] : null;
  return c && c.valida ? c.valida(argv) : '';
}
