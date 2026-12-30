// routine-channel deliver [<biglietto>] <intento>: i controlli di qua, poi la consegna al server.

import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { testoVerificaAzzerata } from '../motivi-del-server.mjs';
import { headSha, guardiaConsegna, azzeraRifiuti, escalationNote } from '../branch-integrity.mjs';
import { dirtyTreeText, statoDirectory, statoIllegibileText } from '../dirty-tree.mjs';
import { haFormaDiBigliettoVero } from '../routine-ticket.mjs';
import { cartellaCloneServer } from '../git-server.mjs';
import { INTENTI_DA_FILE, commitGiaFatti, datiDaFile } from '../piano-e-pagina.mjs';
import { ROOT } from '../canale-chiamate.mjs';
import {
  INTENTI_CONSEGNA, confermaImpronta, controllaFusione, deliver, fermataSenzaDomanda, testoConsegnaFuoriRamo, testoConsegnaRiuscita,
  testoConsegnaSospesa, testoImprontaDiversa, testoIntentoNonCapito,
} from '../canale-consegna.mjs';
import {
  consegnaDiRiallineamento, domandaCheFerma, novitaPrimaDiSpedire, spedisciPrimaDellaFermata, spedisciRiallineamento,
  testoRiallineamentoNonSpedito,
} from '../canale-spedizione.mjs';

export async function comandoDeliver({ args, data, datiPerizia }) {
  // deliver [<biglietto>] <intento> [--campo valore …]
  //
  // Il biglietto si può omettere: lo ritrova da solo (lo ha messo il
  // dispatcher dove chi consegna lo trova). Chiedere a chi lavora di
  // ricopiarlo a ogni consegna è la scommessa già persa sulla provenienza dei
  // feedback — su decine di ritrovamenti, uno solo risultava firmato giusto.
  // `--ticket` a mano è già davanti, al posto del biglietto (bigliettoAMano, più su).
  const INTENTI = INTENTI_CONSEGNA;
  let biglietto = args[0];
  let intento = args[1] || '';
  if (INTENTI.includes(args[0])) {
    intento = args[0];
    const { readTicket } = await import('../routine-ticket.mjs');
    biglietto = readTicket(ROOT);
    if (!biglietto) {
      // Uscita 1, non 3: per il contratto 3 è «canale giù, fermati», e qui il
      // server non è stato nemmeno chiamato.
      console.error('NESSUN BIGLIETTO: questa consegna non ha un lavoro a cui riferirsi, e il server non è stato chiamato. Ripeti lo stesso comando aggiungendo --ticket <codice> (il codice è nelle istruzioni con cui sei partito).');
      process.exit(1);
    }
  }
  // Un posizionale avanzato NON viene ignorato in silenzio. È la trappola in
  // cui questa riscrittura è già caduta: le ricette passavano il report come
  // ultimo argomento, il canale lo scartava, e la consegna usciva OK con le
  // note vuote — il feedback si chiudeva senza che l'owner leggesse niente.
  const avanzati = args.slice(INTENTI.includes(args[0]) ? 1 : 2);
  if (avanzati.length) {
    console.error(`Argomento non capito: "${avanzati[0].slice(0, 40)}". I dati si passano come --campo valore.`);
    console.error('Il report va in --notes "…", la frase per chi ha mandato il feedback in --frase "…", il testo di un feedback nuovo in --text "…".');
    process.exit(1);
  }
  // Senza intento una parola storta partiva verso il server COME biglietto, e dopo un biglietto COME
  // intento: la regola è una, l'intento storto si ferma qui con l'elenco.
  if (!intento) {
    console.error(testoIntentoNonCapito(haFormaDiBigliettoVero(biglietto) ? '' : biglietto));
    process.exit(1);
  }
  if (!INTENTI.includes(intento)) {
    console.error(testoIntentoNonCapito(intento));
    process.exit(1);
  }
  if (intento === 'perizia') {
    const p = datiPerizia(data);
    if (p.errore) { console.error(`${p.errore}: non ho consegnato niente.`); process.exit(1); }
    for (const k of Object.keys(data)) delete data[k];
    Object.assign(data, p.dati);
  }
  if (intento === 'secaudit') {
    const { datiSecaudit } = await import('../secaudit-canale.mjs');
    const s = datiSecaudit(data);
    if (s.errore) { console.error(s.errore); process.exit(1); }
    for (const k of Object.keys(data)) delete data[k];
    Object.assign(data, s.dati);
  } else if (data.nota !== undefined) {
    console.error('--nota vale solo su secaudit: il report di questa consegna va in --notes. Non ho consegnato niente.');
    process.exit(1);
  }
  // La versione in cui il fix confluisce la sa solo questa macchina (è quella
  // in costruzione, nel manifesto del progetto). Va timbrata da sola: è ciò
  // che regge il "questo è arrivato agli utenti" nella bacheca e
  // l'archiviazione automatica, e chiedere a chi lavora di ricordarsene
  // significa perderla.
  if (intento === 'status' && data.status === 'done' && !data.resolvedInVersion) {
    try {
      const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
      if (pkg.version) data.resolvedInVersion = pkg.version;
    } catch (_) { /* senza versione si chiude lo stesso: non è un motivo per fermarsi */ }
  }
  // Le consegne che passano il ramo a una verifica valgono per un commit:
  // la messa in revisione (il primo passaggio di chi risolve), la correzione
  // e il verdetto. Con modifiche non salvate la verifica dopo proverebbe il
  // ramo senza di esse e boccerebbe una cosa fatta: un giro sprecato. Lo
  // strumento delle routine (dispatch --record-*) respingeva già; da qui,
  // che è la strada della ricetta per il primo passaggio, no (verifica del
  // giro 3 su questo lavoro). Stessa regola, stessa fonte (lib/dirty-tree).
  // I due esiti RAGIONATI (la verifica funzionale e il controllo di
  // sicurezza) valgono per il commit esaminato, non per il nome del ramo:
  // lo sha si timbra qui, da solo, come la versione di `done`. Chiederlo a
  // chi consegna è la scommessa già persa sul biglietto e sulla firma dei
  // feedback — e un esito senza commit torna a essere una firma su una
  // cartella, buona anche dopo che il foglio è stato sostituito (#485).
  // E uno dichiarato può solo CONFERMARE la punta vera, mai sostituirla
  // (più sotto): è la stessa regola che questo canale applica già al nome
  // del ramo, dove nominarne un altro è un rifiuto messo a registro e non
  // una correzione silenziosa.
  //
  // Le consegne che valgono per UN COMMIT: la messa in revisione, la
  // correzione, la critica e il verdetto del controllo di sicurezza. Con
  // modifiche non salvate la punta si sposta dopo la registrazione e l'esito
  // finisce a parlare di un contenuto diverso da quello esaminato.
  const passaAllaVerifica = intento === 'verdict' || intento === 'fixed' || intento === 'secaudit'
    || (intento === 'status' && data.status === 'revision_capability');
  let guardia = null;
  if (passaAllaVerifica) {
    const cosa = intento === 'verdict' ? 'critica'
      : intento === 'fixed' ? 'consegna'
        : intento === 'secaudit' ? 'verdetto' : 'revisione';
    const quale = intento === 'verdict' ? 'critica non registrata' : intento === 'secaudit' ? 'verdetto non registrato' : 'consegna non registrata';
    // Parte solo dal ramo assegnato, e al server va il ramo VERO della cartella (#772; regola in guardiaConsegna).
    let sospensione = null;
    guardia = guardiaConsegna(ROOT, {
      dichiarato: data.branch,
      escalate: () => { sospensione = deliver(biglietto, 'status', { status: 'design', reason: 'loop', notes: escalationNote() }); },
    });
    let sospesa = null;
    if (sospensione) {
      try {
        const s = await sospensione;
        sospesa = { ok: s.outcome === 'ok', motivo: s.reason };
      } catch (e) { sospesa = { ok: false, motivo: String((e && e.message) || e) }; }
    }
    if (!guardia.ok) {
      console.error(testoConsegnaFuoriRamo(quale, guardia, sospesa));
      process.exit(1);
    }
    data.branch = guardia.branch;
    const stato = statoDirectory(ROOT);
    if (!stato.ok) {
      console.error(statoIllegibileText(stato.motivo, cosa));
      console.error('Niente è stato consegnato: senza lo stato della directory non so su quale commit varrebbe.');
      process.exit(1);
    }
    if (stato.lines.length) {
      console.error(dirtyTreeText(stato.lines, cosa));
      console.error('Niente è stato consegnato: porta la directory a un commit e rilancia lo stesso comando.');
      process.exit(1);
    }
    // Directory pulita: adesso l'impronta. Uno sha dichiarato può solo
    // CONFERMARE la punta vera. Senza questo la difesa si spegneva
    // scrivendo un argomento in più: bastava dichiarare l'impronta di un
    // commit che qui non c'è perché l'esito nascesse intestato a un
    // contenuto mai esaminato (verifica del giro 1 su questo lavoro).
    // Anche correzione e revisione (#1148): il registro del ramo confronta questa punta con quella che troverà chi
    // viene dopo, e una consegna senza impronta il server la segna come buco.
    const punta = headSha(ROOT);
    if (!punta) {
      console.error(`${quale}: non riesco a farmi dire su quale commit è la directory, e un esito vale per il contenuto esaminato, non per il nome del ramo.`);
      console.error('Niente è stato consegnato: sistema git (sei nel deposito? c\'è un\'operazione a metà?) e rilancia lo stesso comando.');
      process.exit(1);
    }
    // Confermare vuol dire riconoscere la stessa versione, non ricopiarla
    // lettera per lettera: la forma corta che gli strumenti stampano
    // dappertutto, e le maiuscole, sono lo stesso commit.
    const conferma = confermaImpronta(data.sha, punta);
    if (!conferma.ok) {
      console.error(testoImprontaDiversa(quale, data.sha, punta, conferma.motivo));
      process.exit(1);
    }
    data.sha = punta;
    if (intento === 'fixed') {
      const { readMarker } = await import('../routine-role.mjs');
      const marcatore = readMarker(ROOT);
      if (consegnaDiRiallineamento(marcatore, { ferma: data.stop, domanda: data.domanda })) {
        await novitaPrimaDiSpedire(ROOT, (r) => console.error(r));
        const sped = spedisciRiallineamento(ROOT, { presa: marcatore.mainAllaPresa });
        if (!sped.ok) { console.error(testoRiallineamentoNonSpedito(sped)); process.exit(1); }
        if (sped.avviso) console.error(sped.avviso);
        data.sha = sped.punta;
        const { reportDelRiallineamento, rigaRiallineamentoInvariato } = await import('../verifier-scope.mjs');
        const punte = { dal: marcatore.dal, punta: sped.punta };
        // In una consegna `fixed` il server legge solo `report`.
        if (rigaRiallineamentoInvariato(punte)) data.report = reportDelRiallineamento(data.report ?? data.notes, punte);
      }
    }
  }
  // Il piano di un lavoro grosso (SPEC-RIDISEGNO-LAVORO.md § 2) e la pagina di disegno (#3488): da file, interi, da soli.
  if (INTENTI_DA_FILE.includes(intento)) {
    const d = datiDaFile(intento, data);
    if (d.errore) { console.error(d.errore); process.exit(1); }
    Object.assign(data, d.dati);
    const prima = intento === 'pagina' ? commitGiaFatti(ROOT, cartellaCloneServer()) : null;
    if (prima !== null) data.commitPrima = prima;
  }
  // La consegna con la prova accanto (#2505): la messa in revisione la porta sempre, tranne quando una domanda la ferma.
  const inRevisione = intento === 'status' && data.status === 'revision_capability';
  if (data.consegna !== undefined || (inRevisione && !domandaCheFerma({ domanda: data.domanda }))) {
    const { FORMA_CONSEGNA, leggiConsegna } = await import('../consegna.mjs');
    if (!inRevisione) { console.error('--consegna vale solo con deliver status --status revision_capability (la ripresa la porta su dispatch --record-fixed): non ho consegnato niente.'); process.exit(1); }
    if (typeof data.consegna !== 'string') { console.error(`La messa in revisione vuole --consegna <file.json>, ${FORMA_CONSEGNA}: non ho consegnato niente.`); process.exit(1); }
    const l = leggiConsegna(data.consegna, ROOT);
    if (l.errore) { console.error(`${l.errore}\nNon ho consegnato niente.`); process.exit(1); }
    data.consegna = l.consegna;
  }
  // Già risolto su main: chiude senza ramo, con la fusione che lo prova, il report e la frase.
  // Un doppione (#2046) porta il numero dell'originale. Quale fusione è dell'originale lo decide solo il server, che
  // legge il suo ramo e la sua chiusura: un'approvazione dell'owner non ne cita il numero.
  if (intento === 'status' && (data.reason === 'gia_risolto' || data.fusione !== undefined || data['doppione-di'] !== undefined)) {
    const { numeroFeedback } = await import('../su-main.mjs');
    const originale = data['doppione-di'] === undefined ? '' : numeroFeedback(data['doppione-di']);
    const manca = data.status !== 'done' || data.reason !== 'gia_risolto' ? 'va con --status done --reason gia_risolto'
      : typeof data.fusione !== 'string' ? 'vuole --fusione <sha della fusione su main>'
        : data['doppione-di'] !== undefined && !originale ? `vuole in --doppione-di il numero dell'originale (#1776 o 1776), non "${String(data['doppione-di']).slice(0, 40)}"`
          : !String(data.notes || '').trim() ? 'vuole --notes "<cosa hai controllato>"'
            : !String(data.userNote || '').trim() ? 'vuole --frase "<cosa trova adesso chi ha segnalato>"' : '';
    if (manca) { console.error(`La chiusura «già risolto su main» ${manca}: non ho consegnato niente.`); process.exit(1); }
    const f = controllaFusione(ROOT, data.fusione);
    if (!f.ok) { console.error(`${f.errore} Non ho consegnato niente.`); process.exit(1); }
    data.fusione = f.sha;
    delete data['doppione-di'];
    if (originale) data.doppioneDi = originale;
  }
  // Una domanda all'owner (#1149) è un oggetto: arriva da file, controllata come la controlla il server.
  if (intento === 'domanda') {
    const altri = Object.keys(data).filter((k) => k !== 'domanda');
    if (typeof data.domanda !== 'string' || altri.length) {
      console.error(`deliver domanda vuole solo --domanda <file.json>${altri.length ? ` (non ${altri.map((k) => `--${k}`).join(', ')})` : ''}: non ho consegnato niente. In alternativa: node scripts/domanda.mjs chiedi <file.json>.`);
      process.exit(1);
    }
    let testo = '';
    try { testo = readFileSync(resolve(data.domanda), 'utf8'); } catch (e) {
      console.error(`Non leggo ${data.domanda} (${e.code || e.message}): non ho consegnato niente.`);
      process.exit(1);
    }
    const { leggiDomandaJson } = await import('../../domanda.mjs');
    const letta = leggiDomandaJson(testo, { conOrigine: false });
    if (letta.errore) { console.error(letta.errore); process.exit(1); }
    data.domanda = letta.domanda;
  }
  const fermata = fermataSenzaDomanda(intento, data);
  if (fermata) { console.error(fermata); process.exit(1); }
  const siFerma = (intento === 'status' && data.status === 'design')
    || (['status', 'fixed'].includes(intento) && domandaCheFerma({ ferma: data.stop, domanda: data.domanda }));
  if (siFerma) {
    const sped = spedisciPrimaDellaFermata(ROOT, biglietto);
    // La spedizione può rifare i commit (una copia di dati tolta dalla storia): la consegna porta la punta di adesso.
    if (data.sha && sped.ok && sped.punta) data.sha = sped.punta;
    for (const riga of sped.righe || []) console.error(riga);
    if (!sped.ok) {
      console.error(`Il ramo${sped.branch ? ` '${sped.branch}'` : ''} NON è su origin: ${sped.reason}`);
      console.error('Non ho consegnato la fermata: chi riparte cercherebbe il lavoro su un ramo che non lo ha. Se la causa sta nel ramo (detta qui sopra) sistemala e rilancia lo stesso comando; altrimenti è un guasto da dichiarare nel rilascio. Non spingere a mano.');
      process.exit(1);
    }
  }
  // Per ultima, a consegna già controllata qui: le schermate salgono nel deposito solo per una consegna che parte.
  if (data.prova !== undefined) {
    const { provaDaAllegare } = await import('../prova-allegata.mjs');
    const p = await provaDaAllegare(data.prova);
    if (!p.ok) { console.error(p.errore); process.exit(1); }
    data.prova = p.prova;
  }
  const r = await deliver(biglietto, intento, data);
  // L'esito è REGISTRATO: adesso resta scritto anche QUI su quale contenuto è
  // stato dato. Non è un doppione dello sha appena spedito: è la memoria su
  // cui si regge il rifiuto dell'ultimo passo, che prima la scriveva solo
  // l'altra strada — e bastava registrare l'ok da qui perché la fusione
  // ripartisse a foglio sostituito (feedback #485, giro 3). Una correzione la
  // cancella, perché è contenuto nuovo.
  if (r.outcome === 'ok' && ['verdict', 'secaudit', 'fixed'].includes(intento)) {
    try {
      const { ricordaEsitoSuCommit } = await import('../branch-integrity.mjs');
      const esito = ricordaEsitoSuCommit(ROOT, intento, String(data.sha || ''));
      // Astenersi si dice: se qui non resta niente, chi chiude deve saperlo
      // prima di credere che il controllo del contenuto sia stato fatto.
      if (!esito.scritto && intento !== 'fixed') {
        console.error(`nota: su questa macchina non resta scritto su quale commit vale questo esito (${esito.why}), quindi l'ultimo passo non potrà controllarlo da qui. Decide il server.`);
      }
    } catch (_) { /* best-effort: l'esito è già registrato */ }
  }
  if (r.outcome === 'ok' && (intento === 'status' || intento === 'fixed')) {
    // La consegna è REGISTRATA dal server: da questo istante il contenuto
    // della directory è la consegna, e il punto fermo va sigillato qui
    // (#507). Era la simmetria mancante: le consegne via dispatch
    // (--record-*) sigillavano, questa strada no — e il posizionamento
    // successivo nello stesso clone riportava il ramo alla base,
    // parcheggiando su discarded/ un lavoro intero già consegnato.
    try {
      const { sealCurrentWork } = await import('../branch-integrity.mjs');
      sealCurrentWork(ROOT, { by: `deliver:${intento}` });
    } catch (_) { /* best-effort: la consegna è già registrata */ }
  }
  if (r.outcome === 'ok' && guardia && guardia.id) azzeraRifiuti(ROOT, guardia.id);
  if (r.outcome === 'ok') {
    console.log(testoConsegnaRiuscita(r, data, intento));
    if (data.prova) {
      const { testoProvaConsegnata } = await import('../prova-allegata.mjs');
      console.log(testoProvaConsegnata(data.prova, r.prova));
    }
    process.exit(0);
  }
  if (r.outcome === 'refused') {
    const azzerata = testoVerificaAzzerata(r);
    console.error(`RIFIUTATO dal server: ${r.reason}${r.detail ? `: ${r.detail}` : ''}${azzerata ? `\n${azzerata}` : ''}`);
    process.exit(4);
  }
  console.error(testoConsegnaSospesa(r) || `guasto ${r.reason}`); process.exit(3);
}
