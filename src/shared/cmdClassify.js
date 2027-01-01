// Classificatore di comandi shell → livello di sicurezza (#146.6).
//
// Filo può eseguire comandi da terminale, ma il LIVELLO non lo decide mai
// l'LLM: lo calcola QUI il main process sul comando EFFETTIVO che verrà
// eseguito (vedi src/main/services/handlers.js, caso ESEGUI_COMANDO). I tre
// livelli sono quelli del registro azioni (src/shared/actionLevels.js):
//
//   1 — sola lettura, in whitelist esplicita: esegue subito senza chiedere.
//   2 — modifica lo stato in modo recuperabile (popup di conferma).
//   3 — cancellazioni, comandi pericolosi e QUALSIASI comando non riconosciuto
//       (l'utente deve digitare "conferma").
//
// Principio della spec: "dato che è impossibile assegnare un livello ad ogni
// comando, i comandi non standard hanno livello 3 di default". Quindi la
// classificazione è una whitelist: si scende a 1 o 2 SOLO per programmi (e
// sotto-comandi) esplicitamente riconosciuti come sicuri; tutto il resto è 3.
//
// Sicurezza by-design:
//   • in SH, BASH e ZSH il comando diventa un albero secondo la grammatica della
//     shell (cmdGrammatica.js) e vale il suo pezzo peggiore (cmdAlbero.js); ciò
//     che la grammatica non legge è 3. I punti su sequenze e pipeline qui sotto
//     valgono per PowerShell e cmd, e per ogni comando semplice dell'albero.
//   • una SEQUENZA pura di comandi o pipeline separati da `&&`, `||` o `;` — e
//     composta solo da pezzi a loro volta riconoscibili — prende il livello MASSIMO
//     dei suoi pezzi. Così `cd Desktop && ls` (due letture) resta livello 1 invece
//     di salire a 3 solo perché concatenato; `ls && rm -rf x` resta 3 (per via
//     dell'rm). È sicuro perché il livello non scende mai sotto quello del pezzo
//     più pericoloso.
//   • una PIPELINE pura (solo `|`) scende a livello 1 SOLO se OGNI segmento è
//     una lettura riconosciuta, scriptblock inclusi (vedi segmentIsRead): la
//     shell di default su Windows è PowerShell, e lì leggere significa scrivere
//     pipeline. Un solo segmento non riconosciuto, o uno scriptblock che
//     potrebbe invocare qualcosa, e la pipeline resta 3.
//   • buttare via l'uscita (`2>$null`, `2>nul`) si toglie prima di misurare
//     (cmdScarto.js): non cambia cosa fa il comando.
//   • background (&), redirezioni (>, >>, <), `${...}`, backtick e newline NON
//     sono semplici sequenze: il comando non è "interamente riconoscibile" → 3,
//     sempre. Un falso positivo qui costa solo più attrito (digitare
//     "conferma"), mai un'esecuzione silenziosa indebita. I gruppi `( )`,
//     `@( )`, `$( )` e l'`if` di PowerShell si classificano per ciò che
//     eseguono (vedi `smonta`).
//   • le VIRGOLETTE vengono tolte prima di classificare (vedi `unquote`): tutte
//     le shell supportate eseguono `git checkout "."`, `git checkout .""` e
//     `git checkout .` allo stesso identico modo, quindi devono ricevere lo
//     stesso livello. Non è parsing del quoting — è una normalizzazione che può
//     solo far riconoscere PIÙ bersagli/flag pericolosi, mai di meno.
//   • un backstop di programmi distruttivi (rm/del/format/…) resta 3 anche se
//     per errore comparisse in una whitelist.
//   • la whitelist FIDA di un nome solo se invocato NUDO (nessun separatore di
//     percorso, nessuna estensione eseguibile, nessun prefisso `.\`/`.`/`&`).
//     Un file su disco chiamato come un comando fidato — `.\Get-ChildItem.exe`,
//     `C:\tmp\ls.exe`, `Get-ChildItem.exe` dal PATH — NON è quel comando: è un
//     eseguibile arbitrario e resta al livello 3 di default. Il backstop dei
//     distruttivi invece guarda il basename (così `/bin/rm` resta 3 col
//     percorso): catturare un nome pericoloso travestito è sempre giusto,
//     fidarsi di uno fidato travestito no.
//   • flag pericolosi (--force, --hard, -rf…) alzano un livello ≤2 a 3.
//   • SCARICARE DALLA RETE FACENDO ATTERRARE UN FILE SU DISCO è sempre livello 3
//     (digita "conferma"). L'invariante è sull'EFFETTO, non sul nome del flag:
//     wget scrive un file anche senza alcun flag di output, e la CARTELLA in cui
//     lo scrive la sceglie l'assistente da sé con un `cd` (livello 1, nessuna
//     conferma, persistente).
//     Quindi WGET È SEMPRE 3, senza eccezioni: l'unica sua forma che davvero non
//     fa atterrare niente (`--spider`) NON viene più esentata. Un'esenzione la si
//     decide per forza leggendo il TESTO del comando, ma chi il comando lo compone
//     può far comparire quella parola dove wget non la applica — dopo un `--`
//     (`wget -N -- http://x --spider`: da lì in poi sono indirizzi), dentro le
//     virgolette (`wget "http://x" " --spider "`), dentro l'URL stesso
//     (`wget "http://x#  --spider "`) — e riavere lo scaricamento con un solo
//     clic. Riconoscere "davvero un'opzione" richiederebbe di riprodurre il
//     parsing di getopt e del quoting: fuori dal principio del file. Toglierla
//     costa una conferma in più su un comando raro (per la sola verifica di un
//     indirizzo c'è `curl -I`, che stampa a schermo e resta 2) e chiude la porta.
//     curl invece, SENZA flag che scrivono o mandano dati, stampa a schermo e non
//     fa atterrare niente: resta 2. Due programmi che si comportano diversamente prendono
//     regole diverse — è l'effetto a decidere. Salgono a 3 i flag curl che fanno
//     atterrare qualcosa: il file scaricato, i dati accessori che il server influenza
//     (intestazioni, cookie, tracce) e la configurazione, che nasconde l'output dentro
//     un file di opzioni. L'elenco è uno solo, SALVANO in cmdRete.js.

(function (global) {
  'use strict';
  // Le parti del classificatore, nell'ordine in cui si caricano (#2493): senza il loader (test, moduli che lo chiedono
  // da soli) le carica l'entrata. Sentinella: tests/unit/cmdClassifyParti.test.mjs.
  const PARTI = ['cmdBase', 'cmdOpzioniRete', 'cmdGit', 'cmdPerimetro', 'cmdDestinazioni', 'cmdRete', 'cmdElenchi', 'cmdSovrascritture', 'cmdPacchetti',
<<<<<<< c945a0142ffd281469c1487e04a41a4eb5f0dba2
    'cmdGravi', 'cmdCosto', 'cmdPorte', 'cmdGruppi', 'cmdScarto', 'cmdPezzi', 'cmdUscita', 'cmdParoleIncerte', 'cmdRigaDiRete', 'cmdTestiRete', 'cmdDatiFilo'];
=======
    'cmdCosto', 'cmdPorte', 'cmdGrammatica', 'cmdGruppi', 'cmdAlbero', 'cmdCammino', 'cmdScarto', 'cmdPezzi', 'cmdUscita', 'cmdParoleIncerte', 'cmdRigaDiRete', 'cmdTestiRete', 'cmdDatiFilo'];
>>>>>>> origin/main
  if (typeof require === 'function') for (const parte of PARTI) require(`./${parte}.js`);
  const P = global.SN_CMD_PARTI;
  const {
    dequote, programOf, ALWAYS_3, eWhereExe, isBareName, tokens, segmentIsRead, classifyGit, classifyNpm, ARBITRARY_CODE,
    isVersionQuery, provaCalcola, LEVEL1, PS_PIPE_ONLY, qualeWhere, LEVEL1_MUTATES, LEVEL2, ROBOCOPY_DESTRUCTIVE_RE,
    DANGEROUS_FLAG_RE, lungaPericolosa, LUNGHE_PERICOLOSE, PS_READ, classifyDetail, fuoriDa, contesto, dove, MOTIVI,
    dentroCasa, PROFILO_APERTE, nomeNorm, CANCELLANO, GIT_READ, segniInterni, PROGRAMMI_RETE, subcommandOf, comeCmd,
    gitChiaveInerte, gitProgrammaScritto, gitIndiceSottoComando, LEVEL1_ESEGUE, SOLO_POSIX, qualeFind, opzioneLunga, mascheraSeparatori, famigliaDi,
  } = P;

  const UNO_ = { level: 1, motivo: '' };
  const tre = (motivo) => ({ level: 3, motivo });
  const due = (motivo) => ({ level: 2, motivo });
  // Le shell e chi lancia ciò che riceve; ssh e scp si collegano a un altro computer.
  const LANCIANO = new Set([...P.SHELL, 'eval', 'exec', 'sudo', 'su', 'doas']);
  function motivoSempreTre(prog) {
    if (CANCELLANO.has(prog)) return MOTIVI.cancella;
    if (LANCIANO.has(prog)) return MOTIVI.shell;
    return prog === 'ssh' || prog === 'scp' ? MOTIVI.rete : MOTIVI.sistemaCambia;
  }

  // Livello di un SINGOLO comando (senza metacaratteri di sequenza), col perché di ogni 2 e 3 (#2986).
  // `c`: il contesto, dove il programma dipende dal sistema (`find`).
  function classifyOneDettaglio(raw, shell = '', c = null) {
    // Si valuta sempre la forma senza virgolette: `git push "--force"` fa ciò che farebbe senza
    // e deve avere lo stesso livello. I metacaratteri erano già intercettati sul testo grezzo.
    const trimmed = dequote(raw);
    const prog = programOf(trimmed);
    if (!prog) return tre(MOTIVI.forma);
    if (ALWAYS_3.has(prog)) return tre(motivoSempreTre(prog)); // backstop: vale anche col percorso (`/bin/rm`)

    // Superato il backstop, la whitelist si fida solo di un nome invocato nudo: un file su
    // disco che si chiama come un comando fidato è un eseguibile arbitrario → 3.
    // where.exe senza percorso è il where di cmd, l'unico modo di chiamarlo da PowerShell: lo trova la stessa ricerca.
    if (eWhereExe(trimmed)) return UNO_;
    if (!isBareName(tokens(trimmed)[0]) || P.nomeConSpazi(raw)) return tre(MOTIVI.percorso);
    const blocco = () => (segmentIsRead(raw, false) ? UNO_ : tre(MOTIVI.blocco));
    // In PowerShell Where-Object e `?` sono il filtro di `where`: esegue solo il suo blocco (#2292).
    if ((prog === 'where-object' || prog === '?') && shell !== 'cmd') return blocco();

    if (prog === 'git') {
      const l = classifyGit(trimmed, raw);
      // `riceve`: la riga gli passa qualcosa in ingresso (cmdAlbero.js).
      if (l === 2 && c && c.riceve) {
        const t = tokens(trimmed).slice(1);
        if (!P.GIT_RICEVE_MODIFICHE.has(t[P.gitIndiceSottoComando(t)])) return tre(MOTIVI.gitRischia);
      }
      return l === 1 ? UNO_ : l === 2 ? due(MOTIVI.gitCambia) : tre(MOTIVI.gitRischia);
    }
    if (prog === 'npm' || prog === 'pip' || prog === 'pip3') {
      const { livello, motivo } = classifyNpm(raw, c);
      // `config edit` apre l'editor, che legge l'ingresso come fa quello di git.
      if (livello === 2 && c && c.riceve) return tre(MOTIVI.shell);
      return livello === 1 ? UNO_ : livello === 2 ? due(MOTIVI[motivo || 'pacchetti']) : tre(MOTIVI.script);
    }

    // Codice arbitrario → 3, salvo la sola interrogazione di versione o aiuto → 1.
    if (ARBITRARY_CODE.has(prog)) return isVersionQuery(trimmed, c) ? UNO_ : tre(MOTIVI.codice);

    if (LEVEL1.has(prog)) {
      // `test` e `[` sono letture solo in sh, bash e zsh; altrove sono un programma qualsiasi (#2392.2).
      if (SOLO_POSIX.has(prog) && !(c && P.shellPosix(c))) return { ...tre(MOTIVI.programma), pezzo: String(raw).trim() };
      if (SOLO_POSIX.has(prog) && provaCalcola(raw)) return tre(MOTIVI.calcolo);
      // `where` legge solo come where.exe di cmd: in PowerShell è Where-Object, che esegue il suo blocco (#2292).
      if (PS_PIPE_ONLY.has(prog) && qualeWhere(trimmed, shell) !== 'cmd') return blocco();
      // Sul Mac `arch <opzioni> programma` lancia il programma: legge solo da nudo.
      if (prog === 'arch' && tokens(trimmed).length > 1) return tre(MOTIVI.lancia);
      // `find` di Windows (FIND.EXE) cerca testo; quello di sh elenca nomi. Senza sapere quale, si chiede.
      if (prog === 'find' && !qualeFind(c)) return tre(MOTIVI.programma);
      // Anche su Windows: gli strumenti di Git possono mettere il find di sh prima di FIND.EXE.
      const esegue = LEVEL1_ESEGUE[prog] ? LEVEL1_ESEGUE[prog](trimmed) : '';
      if (esegue) return tre(MOTIVI[esegue]);
      // Quasi tutti i LEVEL1 restano 1 anche con flag; fanno eccezione i pochi che con certi
      // argomenti IMPOSTANO lo stato.
      const mutates = LEVEL1_MUTATES[prog];
      return mutates && mutates(trimmed) ? due(MOTIVI.imposta) : UNO_;
    }
    // Anche un comando LEVEL2 ridotto a `--version`/`--help` è sola lettura → 1.
    if (LEVEL2.has(prog)) {
      if (isVersionQuery(trimmed, c)) return UNO_;
      // wget SCARICA SEMPRE SU FILE: anche senza flag crea un file nella cwd, che l'assistente
      // sposta da sé con `cd`. Nessuna eccezione, `--spider` compreso: si deciderebbe dal testo.
      if (prog === 'wget') return tre(MOTIVI.salva);
      // Le parole come le divide la shell: un valore vuoto (`-A "" -o f`) conta, o `-o` sembrerebbe il valore di `-A`.
      if (prog === 'curl') {
        const cc = c || contesto();
        const testi = P.argomenti(raw, cc).slice(1).map((a) => a.testo);
        if (P.curlSalva(testi)) return tre(MOTIVI.salva);
        if (P.curlCambiaIlServer(testi, cc)) return tre(MOTIVI.manda);
      }
      // robocopy /MIR /PURGE (cancellano la destinazione) / /MOVE /MOV
      // (cancellano la sorgente): distruzione permanente → 3.
      if (prog === 'robocopy' && ROBOCOPY_DESTRUCTIVE_RE.test(trimmed)) return tre(MOTIVI.forza);
      if (ARCHIVI_ESEGUONO[prog] && ARCHIVI_ESEGUONO[prog](tokens(trimmed).slice(1))) return tre(MOTIVI.lancia);
      if (DANGEROUS_FLAG_RE.test(trimmed) || lungaPericolosa(trimmed, LUNGHE_PERICOLOSE)) return tre(MOTIVI.forza);
      return due(prog === 'curl' ? MOTIVI.internet : MOTIVI.modifica);
    }

    // Cmdlet PowerShell di lettura: 1 solo se superano anche i controlli strutturali.
    // Si passa `raw`, con le virgolette: i letterali quotati vanno riconosciuti inerti.
    if (PS_READ.has(prog)) return blocco();

    // Il pezzo non riconosciuto va nel riquadro, citato come il comando (#2873): da solo il perché non dice quale.
    return { ...tre(MOTIVI.programma), pezzo: String(raw).trim() };
  }
  const classifyOne = (raw, shell, c) => classifyOneDettaglio(raw, shell, c).level;
  Object.assign(P, { classifyOne, classifyOneDettaglio });

  // tar e zip lanciano il programma scritto in queste opzioni (#2986): lo fanno per quello che sono, non per i separatori.
  const ARCHIVI_ESEGUONO = {
    tar: (args) => args.some((t, i) => /^-[A-Za-z]*[IF]/.test(t) || (i === 0 && /^[A-Za-z]*[IF]/.test(t))
      || [['to-command', 4], ['checkpoint-action', 11], ['use-compress-program', 3], ['info-script', 3],
        ['new-volume-script', 3], ['rsh-command', 3], ['rmt-command', 3]].some(([n, m]) => opzioneLunga(t, n, m) != null)),
    zip: (args) => args.some((t) => /^-TT/.test(t) || opzioneLunga(t, 'unzip-command', 3) != null),
  };

  // Livello di sicurezza del comando: 1 | 2 | 3. Mai null: l'ignoto è 3.
  function classify(cmd, ctx) {
    return classifyDetail(cmd, ctx).level;
  }

  // Il costo 0–4 del comando nella tabella dell'autonomia (#1313), col perché e con quello che il riquadro deve dire:
  // i file che escono, quelli che vanno nel cestino prima di partire, gli autori di cui fidarsi, cosa arriva da fuori.
  // Il livello resta quello di `classify`, per perimetro e uscita. Mai il modello: tutto dal testo e dalle sonde del main.
  // Le righe date a un'altra shell (`sh -c "…"`, `cmd /c "…"`, `pwsh -Command "…"`) si misurano anche loro, ovunque stiano, con la
  // shell che le esegue (`note.interne`).
  const INTERNE_MAX = 64;
  function costoDettaglio(cmd, ctx, conto = { interne: 0 }) {
    const note = P.noteVuote();
    // `${HOME}` è `$HOME` per la shell: scritto così si legge dove porta.
    const c = { ...contesto(ctx), note };
    const testo = typeof cmd === 'string' ? P.senzaForme(cmd.replace(/\$\{(HOME|USERPROFILE)\}/g, '$$$1'), c) : '';
    note.risponde.push(...P.proxyNellAmbiente(testo));
    // In sh, bash e zsh chi cerca un programma nel testo riceve i comandi trovati dalla grammatica, uno per riga.
    const posix = P.shellPosix(c);
    const righe = posix ? P.righeDeiComandi(testo, c) : testo;
    // `git apply` e `git am` scrivono i file nominati da un testo della riga.
    // In PowerShell e cmd una modifica scritta nella riga vale già 3: è su più righe.
    if (posix) note.scritti = () => P.testiScritti(testo, c);
    try { note.arrivati.push(...P.scaricatiNelTubo(righe, c)); } catch (_) { /* senza, il lancio resta al costo del suo livello */ }
    const det = classifyDetail(posix ? cmd : testo, ctx, note);
    let costo = P.costoDi(det);
    let motivo = costo === 0 ? '' : det.motivoCosto || det.motivo;
    let pezzo = (det.motivoCosto ? det.pezzoCosto : det.pezzo) || '';
<<<<<<< c945a0142ffd281469c1487e04a41a4eb5f0dba2
    let noto = P.notoDi(det);
    let ignoto = P.ignotoDi(det);
    const sale = (r) => {
      noto = Math.max(noto, r.noto == null ? r.costo : r.noto);
      ignoto = ignoto || r.ignoto || '';
      if (r.costo > costo) { costo = r.costo; motivo = r.motivo; pezzo = r.pezzo || ''; }
    };
    sale(P.redirezioni(testo, c, note));
=======
    const sale = (r) => { if (r.costo > costo) { costo = r.costo; motivo = r.motivo; pezzo = r.pezzo || ''; } };
    // Una lettura non scrive: un `>` lì dentro è testo.
    if (det.level > 1) sale(P.redirezioni(posix ? P.scrittureDi(testo, c) : testo, c, note));
>>>>>>> origin/main
    sale(P.scrittureNet(testo, c, note));
    sale(P.costoScaricaELancia(posix ? P.righeDeiComandi(testo, c, false) : testo, c));
    sale(P.costoSpedizioniDalTesto(righe, c));
    // Le porte d'ingresso che possono nascere senza essere nominate (#3461). Il loro perché vale più di un file sostituito.
    const porte = P.costoDellePorte(testo, c);
    if (porte.motivo === P.MOTIVI_COSTO.ingresso && motivo === P.MOTIVI_COSTO.sovrascriveIgnoto) motivo = porte.motivo;
    sale(porte);
    // Chi scrive e nomina una porta d'ingresso in un pezzo che il livello non separa (`cd ~/.ssh && echo x > k`).
    if (costo < 4 && (note.scrive || P.scriveIlDet(det))) {
      const parole = (posix ? P.senzaTesti(testo, c) : testo).split(/[\s;&|<>()]+/).filter(Boolean);
      // Le chiavi che un pezzo ha solo letto (archiviate, copiate altrove) non sono una scrittura fra le chiavi. La
      // cartella dei propri programmi si nomina per lanciarli: se qualcuno ci scrive lo dice il suo pezzo.
      if (parole.some((t) => { const p = P.postoDelComando(t, c); return p && p.ingresso && !p.programmi && !note.soloLetti.has(p.assoluto); })) { costo = 4; motivo = P.MOTIVI_COSTO.ingresso; }
    }
    const viste = new Set();
    for (const { comando, ...altrove } of note.interne) {
      const chiave = JSON.stringify([comando, altrove]);
      if (viste.has(chiave)) continue;
      viste.add(chiave);
      if ((conto.interne += 1) > INTERNE_MAX) { sale({ costo: 4, motivo: MOTIVI.forma }); break; }
      // Il contesto si eredita, non si copia: le sonde del main (`esiste`, gli hook di git) non sono enumerabili.
      // Ciò che la riga ha scaricato è da fuori anche per la riga dentro (`curl … -o i.sh; bash -c "bash i.sh"`).
      const arrivati = [...c.fiducia.arrivati, ...note.arrivati];
      const interno = costoDettaglio(comando, ctx && typeof ctx === 'object' ? Object.assign(Object.create(ctx), altrove, { arrivati }) : ctx, conto);
      sale(interno);
      if (interno.altrui) note.altrui = true;
      for (const f of interno.esce) note.esce.add(f);
      for (const f of interno.cestino) note.cestino.add(f);
      for (const [f, s] of Object.entries(interno.servono)) note.servono.set(f, s);
      for (const { autore, cosa } of interno.fiducia) note.fiducia.set(autore, cosa);
      note.arrivati.push(...interno.arrivati);
    }
    const visti = new Set();
    const arrivati = note.arrivati.filter((a) => { const k = `${a.percorso}\n${a.autore}`; return !visti.has(k) && visti.add(k); });
    // Un gruppo smontato torna `(…)`; un altro segno interno nel pezzo non si mostra: meglio nessun pezzo che uno falso.
    pezzo = String(pezzo).split(P.SEGNAPOSTO).join('(…)');
    if ([...segniInterni()].some((s) => pezzo.includes(s))) pezzo = '';
    return {
      costo, motivo, livello: det.level, altrui: note.altrui,
      // Se c'è un pezzo che Filo non riconosce, e quanto valgono gli altri: sotto lì non si scende (#4501).
      ignoto: !!ignoto, noto,
      // Il pezzo che Filo non riconosce, quando il perché è quello: il riquadro lo cita (#2873).
      ...(pezzo && motivo === MOTIVI.programma ? { pezzo } : {}),
      esce: [...note.esce], cestino: [...note.cestino], arrivati,
      // Per ogni file del cestino, le sorgenti senza le quali il comando fallisce e non lo sostituisce.
      servono: Object.fromEntries([...note.servono].filter(([f]) => note.cestino.has(f))),
      fiducia: [...note.fiducia].map(([autore, cosa]) => ({ autore, cosa })),
    };
  }

  // La pulizia dei percorsi è una sola, quella della barra (urlNav.js, #1318): chi misura il perimetro e chi tocca il
  // disco devono vedere lo stesso file (#1499).
  function pulisciPercorso(percorso) {
    if (!global.SN_URL_NAV && typeof require === 'function') require('./urlNav.js');
    return global.SN_URL_NAV.pulisciPercorso(percorso);
  }

  // Un percorso singolo (LEGGI_DOCUMENTO): '' se sta nel perimetro, altrimenti il motivo.
  function fuoriPerimetro(percorso, ctx) {
    return fuoriDa(pulisciPercorso(percorso), contesto(ctx));
  }

  // Il percorso fa contattare a Windows (o al Mac, con /net) un altro computer della rete.
  function diRete(percorso, ctx) {
    const p = pulisciPercorso(percorso);
    return !!p && dove(p, contesto(ctx)) === MOTIVI.rete;
  }

  // Nella cartella personale ma privato per la lettura (nascosto, cartella di profilo come la Libreria del Mac): chi
  // legge in blocco non ci entra se la cartella chiesta non è già lì dentro (#947.3).
  function privato(percorso, ctx) {
    return fuoriPerimetro(percorso, ctx) === MOTIVI.nascosto;
  }

  // Le cartelle aperte dentro `percorso`, se è proprio una cartella di profilo: chi legge in blocco scende solo lì.
  function aperteDentro(percorso, ctx) {
    const c = contesto(ctx);
    const r = dove(String(percorso == null ? '' : percorso).trim(), c);
    if (!r || typeof r !== 'object' || !dentroCasa(r, c) || r.segs.length !== c.home.segs.length + 1) return [];
    return (PROFILO_APERTE[nomeNorm(r.segs[r.segs.length - 1])] || []).slice();
  }

  // Cancellare senza cestino (#1909): un comando che lo fa vuole la parola «conferma» a ogni livello, come ogni «per
  // sempre»; quanto vale battuto a mano lo dice ESEGUI_COMANDO in actionLevelsTerminale.js. Si guarda il programma di ogni pezzo (anche dopo sudo, xargs, `cmd /c`, `find -exec`, `git rebase -x` e negli scriptblock):
  // sbagliare per eccesso costa una parola da scrivere, per difetto il comando resta comunque al costo più alto.
  // Dopo un programma che non si sa se lancia altro (sudo, `pwsh -ExecutionPolicy Bypass -Command`, timeout, busybox,
  // `for …; do`) ogni parola può essere il comando lanciato: le opzioni coi loro valori non si sanno contare (#1909.3).
  // Gli argomenti sono solo dati dopo un programma che non lancia niente (`echo rm`, `git commit -m "rm"`).
  // `arch` con un argomento, `find -exec`, `rg --pre`, `tar --to-command` lanciano un programma.
  const INERTI = new Set([...LEVEL1, ...LEVEL2, ...PS_READ, 'git']
    .filter((p) => p !== 'arch' && !LEVEL1_ESEGUE[p] && !ARCHIVI_ESEGUONO[p]));
  // Gli script di una riga (python, node, ruby, .NET) che cancellano chiamando una funzione.
  const CANCELLA_IN_UNO_SCRIPT = /(?:\.|::)delete\s*\(|\b(?:os\.(?:remove|unlink|rmdir|removedirs)|shutil\.rmtree|fileutils\.rm(?:_rf|_r|dir)?)\s*\(|(?:\.|\b)(?:unlink|rmsync|unlinksync|rmdirsync|rmtree)\s*\(|\b(?:fs|fsp|promises|fse)\.(?:rm|rmdir|remove)\s*\(/;
  // --delete e le sue varianti (--del, --delete-after, --delete-excluded, --delete-missing-args…).
  const RSYNC_CANCELLA = /^--del(?:ete(?:-[a-z]+)*)?$/;
  const RCLONE_CANCELLA = new Set(['sync', 'bisync', 'delete', 'deletefile', 'purge', 'rmdir', 'rmdirs', 'cleanup']);
  // Perl e ruby chiamano senza parentesi (`unlink "x"`, `File.delete "x"`): si cercano solo dopo chi lancia altro.
  const CANCELLA_SENZA_PARENTESI = /(?:\.|::)(?:delete|unlink|rm_rf|rm_r|rm|rmdir|remove_entry(?:_secure)?)\b|\b(?:unlink|rmtree|remove_tree)\b/;
  // `pwsh -EncodedCommand …` nasconde il comando: non si legge, quindi vale come uno che cancella. PowerShell accetta
  // ogni prefisso del nome (`-enco`, `-encoded`, #1909.4), `-ec`, e anche `--` o `/` davanti.
  const PS_NASCOSTO = /^(?:--?|\/)e(?:c|n(?:c(?:o(?:d(?:e(?:d(?:c(?:o(?:m(?:m(?:a(?:n(?:d)?)?)?)?)?)?)?)?)?)?)?)?)?$/;
  // Programmi noti che lanciano un comando scritto nelle parole solo con questi sotto-comandi: altrimenti `npm run
  // format`, `docker rm x`, `brew unlink node` non cancellano file (#1909.4). pnpm no: un nome che non conosce lo lancia.
  // npm accetta i comandi accorciati (`exe`, `explo`) e sceglie con --script-shell il programma che lancia gli script.
  const LANCIANO_SOLO_CON = {
    npm: /^(?:x|exe|exec|explo|explor|explore|--script-shell(?:=.*)?)$/,
    yarn: /^(?:exec|dlx|node)$/,
    dotnet: /^(?:exec|tool|dnx)$/,
    docker: /^(?:run|exec)$/,
    brew: /^(?:sh|ruby|irb|exec)$/,
  };
  const nomeProgramma = (tok) => String(tok || '').split(/[\\/]/).pop().replace(/\.(exe|cmd|bat|ps1|com)$/, '');
  // Le parole dopo il programma sono solo dati: né lui né un'opzione scritta ne lanciano un'altra. `scritte`: le stesse
  // parole con le maiuscole di chi le ha scritte, che per le opzioni di tar contano. Un nome non nudo non si sa cosa fa.
  function nonLanciaAltro(tok, scritte = tok) {
    const prog = nomeProgramma(tok[0]);
    if (prog !== tok[0]) return false;
    if (INERTI.has(prog)) return true;
    if (LEVEL1_ESEGUE[prog]) return !LEVEL1_ESEGUE[prog](tok.join(' '));
    if (ARCHIVI_ESEGUONO[prog]) return scritte.length === tok.length && scritte.every((x, i) => x.toLowerCase() === tok[i]) && !ARCHIVI_ESEGUONO[prog](scritte.slice(1));
    const lanciaSolo = LANCIANO_SOLO_CON[prog];
    return !!lanciaSolo && !tok.slice(1).some((x) => lanciaSolo.test(x));
  }
  // Il comando che parte dalla parola `i` cancella senza cestino?
  function cancellaDa(tok, i) {
    const prog = nomeProgramma(tok[i]);
    if (CANCELLANO.has(prog) || /^mkfs(\.|$)/.test(prog)) return true;
    if (!/^(find|git|robocopy|rsync|rclone|foreach-object|foreach|%|powershell|pwsh)$/.test(prog)) return false;
    const resto = tok.slice(i + 1);
    if (prog === 'find' && resto.includes('-delete')) return true;
    if (prog === 'git' && resto[gitIndiceSottoComando(resto)] === 'clean') return true;
    if (prog === 'robocopy' && resto.some((x) => x === '/mir' || x === '/purge')) return true;
    // Gli allineamenti di cartelle del Mac e di Linux, come robocopy /MIR: tolgono dalla destinazione quello che
    // manca nella sorgente (#1909.5). rclone si guarda su ogni parola: un'opzione col valore sposta il sotto-comando.
    if (prog === 'rsync' && resto.some((x) => RSYNC_CANCELLA.test(x))) return true;
    if (prog === 'rclone' && resto.some((x) => RCLONE_CANCELLA.has(x))) return true;
    // `gci | ForEach-Object Delete`, `% Delete`: il metodo che cancella chiamato per nome.
    if (/^(foreach-object|foreach|%)$/.test(prog) && resto.filter((x) => !x.startsWith('-'))[0] === 'delete') return true;
    return (prog === 'powershell' || prog === 'pwsh') && resto.some((x) => PS_NASCOSTO.test(x));
  }
  // Le virgolette di PowerShell sono queste (#2986.1); ‟ per lui è una lettera.
  const senzaVirgolette = (s) => s.replace(/[‘-„'"`^]/g, '');
  const PEZZI = /[;&|(){}\r\n]|\s-(?:exec|execdir|ok|okdir)\s/i;
  const minuscole = (l) => l.map((x) => x.toLowerCase());
  // Un comando solo, le parole com'è scritto: le opzioni di tar distinguono le maiuscole (`-I` lancia, `-i` no).
  function pezzoCancella(scritte) {
    let tok = minuscole(scritte);
    // `git rebase -x "rm …"`, `git submodule foreach rm …`: il programma che git lancia da sé si guarda al posto di git.
    while (nomeProgramma(tok[0]) === 'git') {
      const p = gitProgrammaScritto(tok.slice(1));
      if (!p || !p.length) break;
      tok = p;
    }
    if (!tok.length) return false;
    if (cancellaDa(tok, 0)) return true;
    // rg e find senza le opzioni che lanciano o cancellano cercano un testo: `rg "prezzo del"` non cancella (#2986).
    // Così tar e zip: `zip -r foto.zip "Foto del mare"` non cancella (#2986.1). Dopo un comando che git lancia da sé
    // le parole scritte non sono più quelle del pezzo: lì tar e zip restano da guardare parola per parola.
    if (nonLanciaAltro(tok, scritte)) return false;
    if (CANCELLA_SENZA_PARENTESI.test(` ${tok.slice(1).join(' ')}`)) return true;
    // Il programma può stare nel valore di un'opzione: `--script-shell=rm`, `--to-command=rm`.
    const conValori = tok.flatMap((x, i) => (i && /^-[^=]*=./.test(x) ? [x, x.slice(x.indexOf('=') + 1)] : [x]));
    return conValori.some((_, i) => i > 0 && cancellaDa(conValori, i));
  }
  // `$x = Remove-Item …`: l'assegnazione davanti non cambia il comando.
  const paroleDi = (pezzo) => pezzo.replace(/^\s*(?:\[[\w.]+\]\s*)?\$[\w:]+\s*=\s*/, '').trim().split(/\s+/).filter(Boolean);
  const testoCancella = (s) => CANCELLA_IN_UNO_SCRIPT.test(s.toLowerCase()) || s.split(PEZZI).some((pezzo) => pezzoCancella(paroleDi(pezzo)));

  // In sh, bash e zsh si guardano i comandi trovati dalla grammatica, col nome che riceve la shell (#2401): `r\m x` cancella,
  // «del» in un commento, in un ciclo o in un documento no. Gli argomenti contano solo per chi lancia altro.
  function comandiCancellano({ comandi, documenti }) {
    const inerte = ({ parole, dati }) => !!parole[0] && nonLanciaAltro(minuscole(dati), dati);
    const cancella = (x) => {
      if (cancellaDa(x.parole.map((p) => (p ?? '').toLowerCase()), 0)) return true;
      if (inerte(x) && nomeProgramma(x.parole[0]) !== 'git') return false;
      // Un programma scritto da una variabile o da un altro comando non si sa quale sia.
      const parole = senzaVirgolette([...(x.parole[0] === null ? ['$'] : []), ...x.dati].join(' ').replace(/[;&|(){}\r\n]/g, ' '));
      return parole.split(PEZZI).some((pezzo) => pezzoCancella(paroleDi(pezzo)));
    };
    const scritto = (l) => l.some((s) => testoCancella(senzaVirgolette(s)));
    // L'indice di una variabile si calcola, e può lanciare un comando: `test -v 'a[$(rm x)]'` (#3782).
    const indici = (l) => l.filter((s) => /\[[^\]]*(?:\$\(|`)/.test(s));
    if (comandi.some((x) => cancella(x) || scritto(x.davanti) || scritto(indici(x.dati)))) return true;
    return !comandi.every(inerte) && (scritto(documenti) || CANCELLA_IN_UNO_SCRIPT.test(comandi.flatMap((x) => x.dati).join(' ').toLowerCase()));
  }
  function cancellaPerSempre(cmd, ctx) {
    if (typeof cmd !== 'string' || !cmd.trim()) return false;
    const c = contesto(ctx);
    if (!P.shellPosix(c)) return nelTestoCancella(P.senzaCommenti(cmd, c), c);
    return P.comandiScritti(cmd, c).some((x) => (x ? comandiCancellano(x) : nelTestoCancella(cmd, c)));
  }
  function nelTestoCancella(cmd, c) {
    // Un separatore fra virgolette chiuse è un dato (#2986): resta uno spazio, perché dopo chi lancia altro ogni parola
    // può ancora essere il comando (`bash -c "ls|rm x"`), mentre dopo una lettura è testo (`Select-String "rm|del"`).
    const senzaSeparatori = mascheraSeparatori(cmd, famigliaDi(c)).replace(/[-]/g, ' ');
    return testoCancella(senzaVirgolette(senzaSeparatori));
  }

  // Le righe di `git config --list --show-scope --includes`: true se una chiave locale o del worktree non è inerte
  // (l'elenco sta in cmdGit.js, con la regola di chi le scrive).
  // Con `-z` (la forma della sonda) i campi sono separati da NUL e la chiave finisce al ritorno a capo: senza, un «=»
  // nel nome di un remoto (`[remote "a.url=x"]`) spostava il confine e la chiave passava per un'altra.
  function gitConfigLancia(righe) {
    const testo = String(righe || '');
    const voci = [];
    if (testo.includes('\u0000')) {
      const p = testo.split('\u0000');
      for (let i = 0; i + 1 < p.length; i += 2) {
        const a = p[i + 1].indexOf('\n');
        voci.push([p[i], a < 0 ? p[i + 1] : p[i + 1].slice(0, a), a < 0 ? '' : p[i + 1].slice(a + 1)]);
      }
    } else {
      for (const riga of testo.split(/\r?\n/)) {
        const m = /^(local|worktree)\t([^=]+)=?(.*)$/.exec(riga);
        if (m) voci.push([m[1], m[2], m[3]]);
      }
    }
    return voci.some(([ambito, k, valore]) => {
      if (ambito !== 'local' && ambito !== 'worktree') return false;
      return !gitChiaveInerte(k, valore, false);
    });
  }

  // Le regole del livello in breve, per il prompt della chat a terminale acceso (#2986). Ogni frase porta i suoi esempi e
  // compare solo se nella shell data il classificatore li mette tutti al livello che promette: il testo non resta indietro.
  const ESEMPI_LETTURE = {
    powershell: ['Get-ChildItem', 'Get-Content', 'Select-String', 'Measure-Object', 'Sort-Object', 'Test-Path', 'git status', 'git log'],
    cmd: ['dir', 'type', 'findstr', 'find', 'where', 'git status', 'git log'],
    sh: ['ls', 'cat', 'head', 'grep', 'rg', 'find', 'wc', 'git status', 'git log'],
  };
  const PER_SHELL = {
    powershell: { leggi: 'Get-Content', cerca: 'Select-String', fuori: '..\\x.txt', nascosto: '.gitconfig' },
    cmd: { leggi: 'type', cerca: 'findstr', fuori: '..\\x.txt', nascosto: '.gitconfig' },
    sh: { leggi: 'cat', cerca: 'grep', fuori: '../x.txt', nascosto: '.gitconfig' },
  };
  // [frase, esempi] con `{…}` riempiti da PER_SHELL e dalla cartella personale.
  const REGOLE_GUARDIANO = [
    ['cercare in una cartella intera (git grep, rg su una cartella, grep -r)', ['git grep foo', 'rg foo', 'grep -r foo src']],
    ['leggere fuori dalla cartella personale o un file nascosto', ['{leggi} {fuori}', '{leggi} {casa}{sep}{nascosto}']],
    ['creare, copiare o spostare file', ['mkdir nuova', 'cp a.txt nuovo', 'mv a.txt nuovo']],
    ['scrivere in un file con >', ['{leggi} a.txt > b.txt']],
    ['git che cambia qualcosa', ['git commit -m x', 'git checkout main']],
    ['curl', ['curl x']],
    ['scaricare (wget)', ['wget x', 'curl -o y x']],
    ['un pacchetto molto usato', ['npm install express', 'pip install requests']],
  ];
  const REGOLE_CONFERMA = [
    ['git push', ['git push']],
    ['programmi che Filo non conosce', ['frobnicate']],
    ['${…}', ['echo ${env:x}']],
    ['backtick', ['ls `pwd`']],
<<<<<<< c945a0142ffd281469c1487e04a41a4eb5f0dba2
    ['leggere con <', ['{leggi} < a.txt']],
=======
    ['redirezioni (>)', ['{leggi} a.txt > b.txt']],
    ['<', ['{leggi} < a.txt']],
>>>>>>> origin/main
    ['&', ['{leggi} a.txt &']],
    ['più righe', ['{leggi} a.txt\n{leggi} b.txt']],
    ['blocchi che chiamano altri comandi', ['gci | Where-Object { Remove-Item x }']],
    ['pacchetti poco usati', ['npm install reqeusts']],
    ['codice scaricato o appena clonato', ['npm install tizio/progetto']],
  ];
  function regoleInBreve(shell) {
    const s = shell === 'powershell' || shell === 'cmd' ? shell : 'sh';
    const win = s !== 'sh';
    // Una cartella personale qualsiasi: gli esempi si misurano lì dentro.
    const casa = win ? ['C:', 'u'].join('\\') : '/home/u';
    const ctx = { shell: s, win, cwd: casa, home: casa };
    const v = { ...PER_SHELL[s], casa, sep: win ? '\\' : '/' };
    const riempi = (cmd) => cmd.replace(/\{(\w+)\}/g, (_, k) => v[k]);
    // Le frasi seguono il costo (#1313) a livello Normale (#4501): fino a 1 parte, 2 lo guarda il guardiano, da 3 chiede.
    const gradino = (cmd) => { const k = costoDettaglio(cmd, ctx).costo; return k <= 1 ? 1 : k === 2 ? 2 : 3; };
    const vale = (esempi, prova) => esempi.every((e) => prova(gradino(riempi(e))));
    const frasi = (regole, prova) => regole.filter(([, esempi]) => vale(esempi, prova)).map(([f]) => f);
    const esempi = ESEMPI_LETTURE[s].filter((n) => gradino(n) === 1).join(', ');
    const tubo = vale([`{leggi} a.txt | {cerca} x`], (l) => l === 1) ? ', anche in un tubo dove ogni pezzo è una lettura' : '';
    const virgolette = !vale(['{cerca} "a|b;c&d<e>f" a.txt'], (l) => l === 1) ? ''
      : s === 'cmd' ? ' | ; & < > fra virgolette doppie chiuse sono testo.' : ' | ; & < > fra virgolette chiuse sono testo.';
    const forzano = [...LUNGHE_PERICOLOSE.slice(0, 3).map((n) => `--${n}`), '-rf'].filter((o) => vale([`cp ${o} a.txt nuovo`], (l) => l >= 3));
    const conferma = frasi(REGOLE_CONFERMA, (l) => l >= 3);
    if (forzano.length) conferma.push(`opzioni che forzano o cancellano (${forzano.join(', ')})`);
    const forme = s === 'powershell'
      ? 'Select-String e -Filter invece di Where-Object con comandi dentro'
      : s === 'cmd' ? 'findstr con /c:"testo" per una frase' : 'grep -e a -e b per più parole';
    return 'Il livello di un comando lo calcola Filo, non tu; queste regole (a Normale) servono a scegliere la forma.\n'
      + `- Parte da solo: una lettura nota chiamata col nome nudo (${esempi})${tubo}, `
      + `dentro la cartella personale e fuori dai file nascosti.${virgolette}\n`
      + `- Parte se serve alla richiesta: ${frasi(REGOLE_GUARDIANO, (l) => l === 2).join(', ')}.\n`
      + `- Chiede all'utente: ${conferma.join(', ')}.\n`
      + `Forme da preferire: git grep -e a -e b; ${forme}; file(leggi) per leggere un file solo. `
      + 'Fra due forme equivalenti usa quella che chiede meno; sali solo quando serve.';
  }

  global.SN_CMD_CLASSIFY = {
    regoleInBreve,
    gitConfigLancia,
    // Per la sentinella che prova su ogni nome le forme che scrivono o eseguono: chi aggiunge un nome la deve aggiornare.
    nomiDiLettura: () => ({ level1: [...LEVEL1], ps: [...PS_READ], git: [...GIT_READ] }),
    // Per la sentinella che prova ogni segno interno scritto a mano.
    segniInterni,
    cancellaPerSempre, PROGRAMMI_RETE, hostNelleLetture: P.hostNelleLetture,
    // Per chi cerca dove un comando va in rete (indirizziDelComando.js): la stessa lettura delle parole e delle opzioni.
    perLaRete: () => ({
      nomi: P.NOMI_RETE, git: P.GIT_RETE, fileNegliAltri: P.FILE_NEGLI_ALTRI, opzioni: P.argomentiDiRete, contesto,
      argomenti: P.argomenti, pezzi: P.pezziDelComando, linguaggi: P.LINGUAGGI, eInterprete: P.eInterprete, leggeLoStdin: P.leggeLoStdin, shellInterna: P.shellInterna, nominaRete: P.nominaRete, nomeProgramma, nonLanciaAltro, indiceGit: gitIndiceSottoComando, gitColValore: P.GIT_GLOBALI_COL_VALORE, gitLancia: gitProgrammaScritto,
      hostNelleLetture: P.hostNelleLetture, proxyNellAmbiente: P.proxyNellAmbiente,
    }),
    // Fuori si vede solo il livello col suo perché: il costo e le sue note li dà costoDettaglio.
    classify, classifyDetail: (cmd, ctx) => {
      const d = classifyDetail(cmd, ctx);
      return { level: d.level, motivo: d.motivo, ...(d.pezzo && d.motivo === MOTIVI.programma ? { pezzo: d.pezzo } : {}) };
    }, costoDettaglio, usaPacchettiNoti: P.usaPacchettiNoti, fuoriPerimetro, pulisciPercorso, diRete, privato, aperteDentro, programOf, subcommandOf, comeCmd,
    // Il confine della cartella dati di Filo (#810.14): il comando, o il percorso pulito come lo legge il disco.
    toccaDatiFilo: P.toccaDatiFilo, comeToccaDatiFilo: P.comeToccaDatiFilo,
    datiFiloNel: (percorso, ctx) => P.percorsoEDatiFilo(pulisciPercorso(percorso), ctx),
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
