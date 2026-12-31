// routine-channel release: fine lavoro, col ramo su origin, il rapporto e il guasto dichiarato.

import { lavoroVivo, testoLavoroVivo, USCITA_LAVORO_VIVO } from '../branch-integrity.mjs';
import { bigliettoFinito, leggiMarcatoreBiglietto, segnaBigliettoFinito } from '../routine-ticket.mjs';
import { inviaSpinte, rigaSpinte } from '../spinte.mjs';
import { cloneDelBiglietto, rilancia } from '../worker-nel-clone.mjs';
import { isRoutineInstance } from '../routine-role.mjs';
import { BATTITO_FINITO, ROOT, lavoroVivoDelWorker, motivoDetto } from '../canale-chiamate.mjs';
import {
  ENV_QUADRO_FERMO, PROCESSO_MAX, RUOLI_SENZA_FEEDBACK, leggiOltreTetto, releaseConRapporto,
  rilascioFallito, testoDomandaAlRilascio,
} from '../canale-chiusura.mjs';
import { campoRiavvio, leggiRipresa, notaRipresa } from '../rilascio-ripresa.mjs';
import { commitRestante, pushRamoCorrente, righeCommitRestante } from '../canale-spedizione.mjs';

export async function comandoRelease({ args, data, io }) {
  // `--guasto "motivo"`: il guasto si dichiara AL CANALE nel rilascio, non a
  // parole nel testo di ritorno (che nessuna macchina legge).
  // Una parola in più qui non è un posizionale: è un `--guasto` scritto
  // senza trattini, e il giro si chiuderebbe senza dichiarare niente,
  // rispondendo «OK» (feedback #565).
  if (args.length > 1) {
    console.error(`Argomento non capito: "${String(args[1]).slice(0, 40)}" — non ho rilasciato niente. Il motivo di un guasto si scrive così: --guasto "…"`);
    process.exit(1);
  }
  const guasto = typeof data.guasto === 'string' ? data.guasto : '';
  // Un dubbio di processo va al manutentore (SPEC-MANUTENTORE § 4): il server ferma il lavoro e sveglia lui.
  const processo = typeof data.processo === 'string' ? data.processo.trim() : '';
  if (data.processo !== undefined && !processo) {
    console.error('--processo vuole il testo della domanda: --processo "…". Non ho rilasciato niente.');
    process.exit(1);
  }
  if (processo.length > PROCESSO_MAX) {
    console.error(`--processo ha ${processo.length} caratteri, il massimo è ${PROCESSO_MAX}: accorcialo. Non ho rilasciato niente.`);
    process.exit(1);
  }
  // Il server lega la domanda al feedback del biglietto: da un ruolo che non ne lavora uno non sveglierebbe nessuno.
  if (processo && RUOLI_SENZA_FEEDBACK.includes(String(data.role || ''))) {
    console.error(`--processo vale per chi lavora un feedback: il ruolo ${data.role} non ne ha uno, e la domanda non arriverebbe al manutentore. Scrivila con «segnala». Non ho rilasciato niente.`);
    process.exit(1);
  }
  // `--ripresa "<dove sono arrivato>"`: la sessione si spegne prima della fine del lavoro (#3108). Non è un guasto: il
  // lavoro torna in coda dal ramo e dal piano, e il rapporto dice a chi guarda perché il rilascio è senza esito.
  // Con `--se-ripetuta "<guasto>"` è la veglia che rilascia per un contenitore ripartito (#4028).
  const { ripresa, seRipetuta, errore: erroreRipresa } = leggiRipresa({ ...data, guasto, processo });
  if (erroreRipresa) {
    console.error(`${erroreRipresa} Non ho rilasciato niente.`);
    process.exit(1);
  }
  // `--oltre-tetto "<spesi>:<tetto>"`: la veglia ferma un compito oltre il tetto di costo della corsa (#2303).
  const oltreTetto = data['oltre-tetto'] === undefined ? null : leggiOltreTetto(data['oltre-tetto']);
  if (data['oltre-tetto'] !== undefined && !oltreTetto) {
    console.error('--oltre-tetto vuole i dollari spesi e il tetto: --oltre-tetto "131.2:120". Non ho rilasciato niente.');
    process.exit(1);
  }
  // Il rilascio di un worker morto chiesto dall'orchestratore: ramo, promemoria e battito stanno nel clone (#1182).
  const nelClone = cloneDelBiglietto(ROOT, args[0]);
  if (nelClone) process.exit(rilancia(nelClone.strumenti, 'routine-channel.mjs', process.argv.slice(2)));
  // Chi lavora ancora qui non perde biglietto né cartella (#1480): l'orchestratore rilascia solo senza lavoro vivo
  // (`--forza` per il worker morto davvero), un worker solo quando i suoi processi sono finiti.
  const marcatore = leggiMarcatoreBiglietto(ROOT);
  const cartellaSua = !marcatore || !marcatore.ticket || String(marcatore.ticket) === String(args[0]);
  const chiRilascia = typeof data.role === 'string' ? data.role : '';
  if (chiRilascia === 'orchestrator' ? data.forza !== true : cartellaSua && !!marcatore) {
    const vivo = chiRilascia === 'orchestrator' ? lavoroVivo(ROOT, {}) : (await lavoroVivoDelWorker())();
    if (vivo.vivo) {
      console.error(`LAVORO VIVO: ${testoLavoroVivo(vivo, 'rilasciato il biglietto')}`);
      console.error(chiRilascia === 'orchestrator'
        ? 'Chiudi il giro senza rilasciare: chi lavora qui consegna e rilascia da sé, e un biglietto abbandonato scade da solo. --forza solo per un worker morto davvero (il gancio ti ha detto «Worker finito», o il canale dice che il suo battito è scaduto).'
        : 'Aspetta che finiscano (un comando o un sotto-agente in sottofondo si aspetta, non si abbandona: «aspetta <biglietto>» di questo stesso script), o fermali se non servono più (a un sotto-agente chiedi con SendMessage di chiudere subito; non TaskStop, che può essere rifiutato o lasciarlo segnato al lavoro per venti minuti), poi rilancia lo stesso comando.');
      process.exit(USCITA_LAVORO_VIVO);
    }
  }
  // Un biglietto già finito non spedisce più (lo prenderebbe chi ha il ramo adesso); la cartella di un altro biglietto
  // non si committa, non si spedisce e non si sigilla.
  const finito = cartellaSua && bigliettoFinito(marcatore);
  if (!cartellaSua || finito) {
    console.error(!cartellaSua
      ? `la cartella è del biglietto ${String(marcatore.ticket).slice(0, 8)}…, non di questo: non committo, non spedisco e non sigillo niente.`
      : 'questo biglietto è già finito (rilasciato, o morto per il battito): non committo e non spedisco niente.');
  }
  // PRIMA del server: il ramo corrente va su origin. Un commit fatto a mano
  // dal worker non passa dall'hook, e senza questo push moriva col
  // contenitore. Se il push non riesce NON si rilascia: si stampa la causa e
  // si esce diverso da zero, il worker sistema e rilancia (il biglietto scade
  // da solo dopo 60 minuti se muore). `--senza-push` dove non c'è un repo.
  // Oltre il tetto si rilascia comunque (#2705): un biglietto lasciato scadere rimetterebbe il compito in coda da capo.
  let spedito = null;
  const NON_SALVATO = 'Rilascio lo stesso, è oltre il tetto di costo: ciò che non è arrivato su origin resta solo in questa cartella.';
  if (data['senza-push'] !== true && cartellaSua && !finito) {
    // Prima quello che è rimasto fuori dai commit (un file nato da una
    // shell non passa dall'hook): si committa qui, e si dice.
    const c = commitRestante(ROOT);
    if (!c.ok) {
      console.error(`Modifiche fuori dai commit che non riesco a committare: ${c.reason}`);
      if (!oltreTetto) {
        console.error('Non ho rilasciato niente: porta la directory a un commit e rilancia lo stesso comando.');
        process.exit(1);
      }
    } else for (const riga of righeCommitRestante(c)) console.error(riga);
    const p = pushRamoCorrente(ROOT);
    if (!p.ok) console.error(`Il ramo${p.branch ? ` '${p.branch}'` : ''} NON è arrivato su origin: ${p.reason}`);
    if ((!c.ok || !p.ok) && oltreTetto) console.error(NON_SALVATO);
    if (!p.ok && !oltreTetto) {
      // In una routine un push a mano resta fermo sul controllo dei permessi, che in cloud nessuno approva (#1797).
      const inRoutine = isRoutineInstance(ROOT) || !!marcatore;
      console.error(inRoutine
        ? 'Non ho rilasciato niente. Non spingere a mano: in cloud il controllo dei permessi ferma il push e la sessione resta appesa. Se la causa sta nel ramo (una copia dei dati o un segreto, detti qui sopra) sistemala e rilancia lo stesso comando, che rispedisce da sé; altrimenti è un guasto: rilascia con --guasto "guasto: github: <il messaggio qui sopra>" --senza-push.'
        : 'Non ho rilasciato niente: il ramo deve arrivare su origin prima del rilascio. Rimetti a posto la spedizione e rilancia lo stesso comando (--senza-push solo se qui non c\'è un repo).');
      process.exit(1);
    }
    if (p.avviso) console.error(p.avviso);
    if (p.ok) console.error(p.skipped ? `push saltato: ${p.reason}` : `ramo '${p.branch}' spedito su origin${p.forced ? ' (storia riscritta: --force-with-lease)' : ''}`);
    if (p.ok && !p.skipped && p.punta) spedito = { branch: p.branch, sha: p.punta };
  }
  // Le spinte in coda partono col biglietto ancora vivo: dopo il rilascio il server non le accetta più (#1362).
  const spinteRiga = rigaSpinte(await inviaSpinte({ root: ROOT }));
  if (spinteRiga) console.error(spinteRiga);
  // Il rapporto di fine sessione lo fa uno script, non l'agente, e parte da
  // solo qui. Se lo script fallisce si rilascia comunque, con la nota.
  let rapporto = null;
  if (data['senza-rapporto'] !== true) {
    const ruolo = typeof data.role === 'string' ? data.role : '';
    try {
      const { generaRapporto } = await import('../../session-report.mjs');
      // Dal momento del biglietto: chi rilascia è quasi sempre un
      // sotto-agente col suo transcript; quando è l'orchestratore a
      // rilasciare per un worker morto, la finestra lascia fuori i worker
      // dei biglietti prima.
      const { readTicketSince } = await import('../routine-ticket.mjs');
      rapporto = await generaRapporto({ role: ruolo, ticket: args[0], cwd: ROOT, since: readTicketSince(ROOT, { ticket: args[0] }) });
      if ((guasto || seRipetuta) && process.env[ENV_QUADRO_FERMO]) {
        const { notaDelFermo } = await import('../veglia-worker.mjs');
        const nota = notaDelFermo(process.env[ENV_QUADRO_FERMO]);
        if (nota) rapporto.notes = [...(Array.isArray(rapporto.notes) ? rapporto.notes : []), nota];
      }
    } catch (e) {
      // Stessa versione di rapportoVuoto: la sentinella in routineChannelRilascio le confronta.
      rapporto = { v: 3, role: ruolo, ticket: args[0], notes: [`rapporto non generato: ${String((e && e.message) || e)}`] };
    }
  }
  if (ripresa && !seRipetuta) {
    const nota = notaRipresa(ripresa);
    rapporto = rapporto
      ? { ...rapporto, notes: [...(Array.isArray(rapporto.notes) ? rapporto.notes : []), nota] }
      : { v: 3, role: chiRilascia, ticket: args[0], notes: [nota] };
  }
  const opzioniRilascio = {
    ...(chiRilascia !== 'orchestrator' && cartellaSua ? { domandaAlRilascio: true } : {}),
    ...(processo ? { processo } : {}),
    ...(oltreTetto ? { oltreTetto } : {}),
    ...(seRipetuta ? { riavvio: campoRiavvio(ripresa, cartellaSua && !finito ? ROOT : '') } : {}),
  };
  // Il guasto di riserva parte sempre: un server che non conosce il campo si comporta come prima.
  const r = await releaseConRapporto(args[0], guasto || seRipetuta, rapporto, Object.keys(opzioniRilascio).length ? opzioniRilascio : undefined, spedito);
  if (r.avviso) console.error(r.avviso);
  // Col biglietto muore anche il battito. Ci arriverebbe da solo al giro dopo
  // (il server risponde `dead_ticket` e il ciclo esce), ma spegnerlo adesso
  // evita dieci minuti di processo che batte per un morto.
  //
  // SOLO se il rilascio è andato a buon fine, e SOLO il battito di QUESTO
  // biglietto: un rilascio rifiutato non ha liberato niente, e spegnere "il
  // battito che c'è" ammazzava il lavoro di un altro giro ancora vivo.
  if (r.ok) {
    const { stopBeat } = await import('../routine-beat.mjs');
    // Prima il segno, poi il colpo: il battito che lo riceve legge un biglietto finito e non scrive una riga d'uscita.
    segnaBigliettoFinito(ROOT, args[0], 'rilasciato');
    stopBeat(ROOT, { ticket: args[0] });
    // Fine giro LEGITTIMA: il punto fermo si sigilla sul contenuto attuale
    // (#507). Senza, i commit fatti dopo l'ultima consegna — la pulizia del
    // verificatore, per esempio — al posizionamento successivo nello stesso
    // clone verrebbero scartati come moncone di un'istanza morta.
    if (cartellaSua) try {
      const { sealCurrentWork } = await import('../branch-integrity.mjs');
      const { readRole } = await import('../routine-role.mjs');
      // Il ruolo nel sigillo: dopo un «pass» vale come pulizia solo quello del verificatore (#880).
      const chi = readRole(ROOT);
      sealCurrentWork(ROOT, { by: chi ? `release:${chi}` : 'release' });
    } catch (_) { /* best-effort: il rilascio è già andato */ }
  }
  // Un biglietto che il server dice morto non ha più niente da tenere vivo: il battito si spegne e la fine si segna,
  // o il suo battito ancora acceso varrebbe come lavoro vivo per chi viene dopo (#1480).
  if (!r.ok && BATTITO_FINITO.has(r.reason)) {
    const { stopBeat } = await import('../routine-beat.mjs');
    segnaBigliettoFinito(ROOT, args[0], r.reason);
    stopBeat(ROOT, { ticket: args[0] });
  }
  if (!r.ok) {
    // Su stdout e in questa forma: la veglia ne legge il motivo (rilascioForzato).
    console.log(`rilascio non riuscito (${motivoDetto(r)})`);
    const { uscita, testo } = rilascioFallito(r);
    console.error(testo);
    process.exit(uscita);
  }
  console.log(guasto || (seRipetuta && !(r.body && r.body.riavvio === 'in_coda')) ? 'OK: biglietto rilasciato, guasto dichiarato.' : ripresa ? 'OK: biglietto rilasciato per la ripresa: il lavoro torna in coda dal ramo e dal piano.' : 'OK: biglietto rilasciato.');
  const domandaDopo = testoDomandaAlRilascio(r.body, io, args[0]);
  if (domandaDopo) console.log(`\n${domandaDopo}`);
}
