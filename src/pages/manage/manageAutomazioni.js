// Automazioni di Gestione (#634): interruttori delle routine, fiducia, lavori server, bilanci dei giri, sessioni e
// pause, letti e scritti dal main una scelta alla volta. I modelli stanno in manageFasi.js, le fusioni in
// manageFusioni.js. Tocca il DOM solo dentro init(pagina). Prove: tests/manage-automazioni-*.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      mgLavoriServer, TH, sendToMain, renderList, alignedFeedbacks,
    } = pagina;
    const BOZZE = window.SN_MANAGE_BOZZE;

    const mgAutoSwitch = document.getElementById('mgAutoSwitch');
    const mgAutoToggle = document.getElementById('mgAutoToggle');
    const mgAutoState  = document.getElementById('mgAutoState');
    const mgAutoMsg    = document.getElementById('mgAutoMsg');
    // Un interruttore per livello di fiducia (SPEC-DOMANDE.md §10: il mittente non dà permessi): la chiave è il gruppo
    // di SN_FEEDBACK_THREAD.AUTO_APPROVE_GROUPS.
    const mgAutoApprove = {
      fidato:     document.getElementById('mgAutoApproveFidato'),
      non_fidato: document.getElementById('mgAutoApproveNonFidato'),
    };
    const mgRoutinesSwitch = document.getElementById('mgRoutinesSwitch');
    const mgRoutinesToggle = document.getElementById('mgRoutinesToggle');
    const mgRoutinesState  = document.getElementById('mgRoutinesState');
    const mgRoutinesMsg    = document.getElementById('mgRoutinesMsg');

    const mgLavoriServerSwitch = document.getElementById('mgLavoriServerSwitch');
    const mgLavoriServerMsg    = document.getElementById('mgLavoriServerMsg');
    // La routine riservati (#2069): accesa o spenta, quante sessioni sue, e lo stato che scrive il pacemaker.
    const mgRiservati          = document.getElementById('mgRiservati');
    const mgRiservatiSwitch    = document.getElementById('mgRiservatiSwitch');
    const mgRiservatiMsg       = document.getElementById('mgRiservatiMsg');
    const mgRiservatiTetto     = document.getElementById('mgRiservatiTetto');
    const mgRiservatiTettoSave = document.getElementById('mgRiservatiTettoSave');
    const mgRiservatiTettoMsg  = document.getElementById('mgRiservatiTettoMsg');
    // I bilanci dei giri di correzione, uno per livello (feedback #561): cap3 =
    // giri per i rilievi di livello 3, cap2 = per i 2, cap1 = per gli 1; più il
    // testo in coda alla risposta (fixInstructions).
    const mgCap3     = document.getElementById('mgCap3');
    const mgCap3Save = document.getElementById('mgCap3Save');
    const mgCap3Msg  = document.getElementById('mgCap3Msg');
    const mgCap2     = document.getElementById('mgCap2');
    const mgCap2Save = document.getElementById('mgCap2Save');
    const mgCap2Msg  = document.getElementById('mgCap2Msg');
    const mgCap1     = document.getElementById('mgCap1');
    const mgCap1Save = document.getElementById('mgCap1Save');
    const mgCap1Msg  = document.getElementById('mgCap1Msg');
    // Il tetto totale delle verifiche di un lavoro (#2338): superato, decide il manutentore come coi bilanci finiti.
    const mgTettoVerifiche     = document.getElementById('mgTettoVerifiche');
    const mgTettoVerificheSave = document.getElementById('mgTettoVerificheSave');
    const mgTettoVerificheMsg  = document.getElementById('mgTettoVerificheMsg');
    // Il tetto giornaliero della spesa a consumo (#3116): sopra, il server sveglia il manutentore.
    const mgCostiTetto     = document.getElementById('mgCostiTetto');
    const mgCostiTettoSave = document.getElementById('mgCostiTettoSave');
    const mgCostiTettoMsg  = document.getElementById('mgCostiTettoMsg');
    // La soglia del conto Google, euro al giorno (#2824).
    const mgGoogleSoglia     = document.getElementById('mgGoogleSoglia');
    const mgGoogleSogliaSave = document.getElementById('mgGoogleSogliaSave');
    const mgGoogleSogliaMsg  = document.getElementById('mgGoogleSogliaMsg');
    // Quanto una priorità 3 fuori dall'ordine aspetta il manutentore (#2970).
    const mgTreAttesa    = document.getElementById('mgTreAttesa');
    const mgTreAttesaSave = document.getElementById('mgTreAttesaSave');
    const mgTreAttesaMsg  = document.getElementById('mgTreAttesaMsg');
    const mgFixInstructions     = document.getElementById('mgFixInstructions');
    const mgFixInstructionsSave = document.getElementById('mgFixInstructionsSave');
    const mgFixInstructionsMsg  = document.getElementById('mgFixInstructionsMsg');
    const classiCampi       = new Map();
    // Come partono le sessioni delle routine: quante insieme, da quale account
    // per prima, quali account sono esclusi.
    const mgMaxSessions     = document.getElementById('mgMaxSessions');
    const mgMaxSessionsSave = document.getElementById('mgMaxSessionsSave');
    const mgMaxSessionsMsg  = document.getElementById('mgMaxSessionsMsg');
    const mgPriorityAccountMsg = document.getElementById('mgPriorityAccountMsg');
    const mgPriorityRadios  = Array.from(document.querySelectorAll('input[name="mgPriorityAccount"]'));
    const mgAccountA        = document.getElementById('mgAccountA');
    const mgAccountB        = document.getElementById('mgAccountB');
    const mgAccountsMsg     = document.getElementById('mgAccountsMsg');
    const mgManutentoreAcceso = document.getElementById('mgManutentoreAcceso');
    const mgManutentoreMsg  = document.getElementById('mgManutentoreMsg');
    const mgAccountsWarn    = document.getElementById('mgAccountsWarn');
    const mgPriorityWarn    = document.getElementById('mgPriorityWarn');
    const roleSelects       = new Map();
    const mgJudgeTimeout     = document.getElementById('mgJudgeTimeout');
    const mgJudgeTimeoutSave = document.getElementById('mgJudgeTimeoutSave');
    // Tetto di spesa e lunghezza dei giudici per i non fidati (#1515): un campo per chiave della risposta del main.
    const mgJudgeCampi = {
      tettoUsd: ['mgJudgeBudget', 'mgJudgeBudgetSave', 'mgJudgeBudgetRimetti', 'mgJudgeBudgetMsg'],
      maxCaratteri: ['mgJudgeChars', 'mgJudgeCharsSave', 'mgJudgeCharsRimetti', 'mgJudgeCharsMsg'],
    };
    for (const k of Object.keys(mgJudgeCampi)) mgJudgeCampi[k] = mgJudgeCampi[k].map((id) => document.getElementById(id));

    const AUTO_MODE_KEY = (window.SN_CONST?.STORAGE_KEYS?.AUTO_MODE) || 'filo_auto_mode';

    const AUTOMATION_GET = (window.SN_MSG?.MSG?.AUTOMATION_GET) || 'automation_get';
    const AUTOMATION_SET = (window.SN_MSG?.MSG?.AUTOMATION_SET) || 'automation_set';

    const CAP3_KEY = (window.SN_CONST?.STORAGE_KEYS?.AUTOMATION_CAP3) || 'filo_automation_cap3';
    const CAP2_KEY = (window.SN_CONST?.STORAGE_KEYS?.AUTOMATION_CAP2) || 'filo_automation_cap2';
    const CAP1_KEY = (window.SN_CONST?.STORAGE_KEYS?.AUTOMATION_CAP1) || 'filo_automation_cap1';
    const TETTO_KEY = (window.SN_CONST?.STORAGE_KEYS?.AUTOMATION_TETTO_VERIFICHE) || 'filo_automation_tetto_verifiche';
    const AUTOMATION = window.SN_CONST?.AUTOMATION || { CAP_MIN: 0, CAP_MAX: 10 };
    const TRE_ATTESA = window.SN_FB_TRANSITIONS?.TRE_ATTESA || { minuti: 30, min: 0, max: 1440 };
    // Nessun default dei bilanci nel codice: i numeri stanno solo nel documento del server; un
    // campo che lì non c'è si mostra vuoto, e lo si dice.

    // Una fila per impostazione: due scelte sulla stessa arrivano al server
    // nell'ordine in cui sono state fatte, senza trattenere le altre (#675).
    const fileSalvataggi = new Map();
    function inFila(chiave, fn) {
      const giro = (fileSalvataggi.get(chiave) || Promise.resolve()).then(fn, fn);
      fileSalvataggi.set(chiave, giro.catch(() => {}));
      return giro;
    }

    // Campi dell'automazione: una lettura vale per un campo solo se nessun suo salvataggio era per strada né è
    // partito o arrivato nel frattempo; la risposta di un salvataggio superato da una scelta più nuova dello stesso
    // campo tace (`ultima()` falsa), parla solo l'ultima. `fila` separata dalla chiave per i campi che il server
    // rilegge insieme (#675.1).
    const mosseAuto = { enabled: 0, routinesEnabled: 0, autoApprove: 0, lavoriServer: 0 };
    const inVoloAuto = {};
    const scelteAuto = {};
    function nuovaScelta(chiave) {
      const mia = (scelteAuto[chiave] || 0) + 1;
      scelteAuto[chiave] = mia;
      return () => scelteAuto[chiave] === mia;
    }
    function salvaAuto(chiave, fn, fila = chiave) {
      const ultima = nuovaScelta(chiave);
      mosseAuto[chiave] = (mosseAuto[chiave] || 0) + 1;
      inVoloAuto[chiave] = (inVoloAuto[chiave] || 0) + 1;
      return inFila(fila, () => fn(ultima)).finally(() => {
        mosseAuto[chiave] += 1;
        inVoloAuto[chiave] -= 1;
      });
    }
    const fotoAuto = () => Object.fromEntries(Object.keys(mosseAuto).map((k) => [k, inVoloAuto[k] ? -1 : mosseAuto[k]]));
    const ancoraVera = (foto, k) => foto[k] !== -1 && (foto[k] || 0) === (mosseAuto[k] || 0);

    // ── Switch "Routine autonome" (interruttore master) ───────────────────────
    // Vive nel doc Firestore config/routines, che le routine leggono SENZA
    // credenziali: è l'unico modo perché "spento" arrivi davvero alle loro
    // macchine (le altre impostazioni stavano in un documento che loro non
    // possono leggere, e infatti non le hanno mai viste — vedi #451).
    //
    // Spento non è "meno lavoro": è nessun lavoro. Le impostazioni che valgono
    // solo per le routine restano modificabili: si preparano prima di riaccendere.
    function reflectRoutines(on) {
      if (mgRoutinesToggle) mgRoutinesToggle.checked = !!on;
      if (mgRoutinesState)  mgRoutinesState.textContent = on ? 'On' : 'Off';
    }

    function setRoutinesMsg(text, kind) {
      if (!mgRoutinesMsg) return;
      mgRoutinesMsg.textContent = text || '';
      mgRoutinesMsg.classList.toggle('mg-ok', kind === 'ok');
      mgRoutinesMsg.classList.toggle('mg-err', kind === 'err');
    }

    let routinesScelte = 0;
    if (mgRoutinesToggle) {
      mgRoutinesToggle.addEventListener('change', () => {
        const on = mgRoutinesToggle.checked;
        const mia = ++routinesScelte;
        reflectRoutines(on);
        setRoutinesMsg('', null);
        return salvaAuto('routinesEnabled', async () => {
          try {
            const r = await sendToMain({ type: AUTOMATION_SET, routinesEnabled: on });
            if (!r || r.ok === false) throw new Error(r?.error || 'errore sconosciuto');
            // Un clic più nuovo è in fila: lo schermo lo dice già, e parlerà lui.
            if (mia !== routinesScelte) return;
            reflectRoutines(r.routinesEnabled !== false);
            // Spegnere vale dal prossimo giro: chi sta già lavorando finisce il suo
            // compito. Senza dirlo, sembrerebbe non aver fatto niente.
            setRoutinesMsg(on ? 'Salvato.' : 'Salvato. Un lavoro già in corso arriva in fondo, poi non ne parte nessun altro.', 'ok');
          } catch (err) {
            console.error('[manage] salvataggio interruttore routine fallito:', err);
            if (mia !== routinesScelte) return;
            // Non scritto = non cambiato: lo switch non deve dire il contrario.
            reflectRoutines(!on);
            setRoutinesMsg('Salvataggio fallito: le routine NON sono cambiate.', 'err');
          }
        });
      });
    }

    // Switch «Modalità automatica». Fonte di verità: config/automation (`enabled`), letto dal
    // backend dei giudici; chrome.storage.local è solo cache e ripiego se l'IPC tace.
    function reflectAutoMode(on) {
      mgAutoToggle.checked = !!on;
      mgAutoState.textContent = on ? 'On' : 'Off';
    }

    function setAutoModeMsg(text, kind) {
      if (!mgAutoMsg) return;
      mgAutoMsg.textContent = text || '';
      mgAutoMsg.classList.toggle('mg-ok', kind === 'ok');
      mgAutoMsg.classList.toggle('mg-err', kind === 'err');
    }

    async function loadAutoMode() {
      try {
        const data = await chrome.storage.local.get(AUTO_MODE_KEY);
        reflectAutoMode(!!data[AUTO_MODE_KEY]);
      } catch (_) {
        reflectAutoMode(false);
      }
      try {
        const foto = fotoAuto();
        const r = await sendToMain({ type: AUTOMATION_GET });
        if (r && r.ok) {
          if (ancoraVera(foto, 'enabled')) {
            reflectAutoMode(Boolean(r.enabled));
            chrome.storage.local.set({ [AUTO_MODE_KEY]: Boolean(r.enabled) }).catch(() => {});
          }
          if (ancoraVera(foto, 'autoApprove')) reflectAutoApprove(r.autoApprove);
          if (ancoraVera(foto, 'routinesEnabled')) reflectRoutines(r.routinesEnabled !== false);
          if (mgLavoriServer && ancoraVera(foto, 'lavoriServer') && mgLavoriServer.checked !== (r.lavoriServer === true)) {
            mgLavoriServer.checked = r.lavoriServer === true;
            if (pagina.dataLoaded) renderList();
          }
        }
      } catch (_) { /* resta la cache */ }
    }

    let autoScelte = 0;
    mgAutoToggle.addEventListener('change', () => {
      const on = mgAutoToggle.checked;
      const mia = ++autoScelte;
      reflectAutoMode(on);
      setAutoModeMsg('', null);
      return salvaAuto('enabled', async () => {
        try {
          const foto = fotoAuto();
          const r = await sendToMain({ type: AUTOMATION_SET, enabled: on });
          if (!r || r.ok === false) throw new Error(r?.error || 'errore sconosciuto');
          if (ancoraVera(foto, 'autoApprove')) reflectAutoApprove(r.autoApprove);
          if (mia !== autoScelte) return;
          reflectAutoMode(Boolean(r.enabled));
          chrome.storage.local.set({ [AUTO_MODE_KEY]: Boolean(r.enabled) }).catch(() => {});
          // Accendere l'automatica vale da ORA in avanti: agisce al momento del
          // giudizio, quindi i feedback già in attesa restano dove sono. Senza
          // dirlo, accendere lo switch sembra di nuovo non fare niente — e i già in
          // attesa hanno il loro pulsante, due righe più in là.
          const pending = r.enabled ? alignedFeedbacks(true).length : 0;
          setAutoModeMsg(
            pending
              ? `Salvato. I ${pending} già in attesa restano nei Ricevuti: usa «Approva tutti gli allineati».`
              : 'Salvato.',
            'ok',
          );
        } catch (err) {
          console.error('[manage] salvataggio modalità automatica fallito:', err);
          if (mia !== autoScelte) return;
          // Ripristina lo stato precedente: se non è stato scritto su Firestore, non
          // è attivo — e lo switch non deve dire il contrario.
          reflectAutoMode(!on);
          setAutoModeMsg('Salvataggio fallito: la modalità automatica NON è cambiata.', 'err');
        }
      });
    });

    // ── Auto-approvazione per fiducia (#446, §10) ─────────────────────────────
    // Con l'automatica accesa, questi decidono quale fiducia basta per entrare in
    // coda senza passare dall'owner. Spenta non contano, ma si possono preparare:
    // valgono solo al giudizio, scriverli non muove niente.
    // Il main rilegge e riscrive la mappa intera: i salvataggi stanno in una fila
    // sola, e le scelte ancora in fila stanno sopra ogni mappa che arriva prima.
    let autoApproveServer = null;
    const autoApproveInAttesa = [];
    function reflectAutoApprove(map) {
      if (map !== undefined) autoApproveServer = map;
      // Il ripiego sulla mappa per mittente vive nel modulo condiviso: una mappa
      // salvata prima non deve mostrare acceso ciò che l'owner aveva spento.
      const base = autoApproveServer;
      const resolved = (TH && TH.resolveAutoApprove) ? TH.resolveAutoApprove(base) : null;
      const m = Object.assign({}, resolved || ((base && typeof base === 'object') ? base : {}));
      for (const s of autoApproveInAttesa) m[s.group] = s.want;
      for (const [group, el] of Object.entries(mgAutoApprove)) {
        if (el) el.checked = m[group] !== false;
      }
    }

    for (const [group, el] of Object.entries(mgAutoApprove)) {
      if (!el) continue;
      el.addEventListener('change', () => {
        const scelta = { group, want: el.checked };
        autoApproveInAttesa.push(scelta);
        setAutoModeMsg('', null);
        return salvaAuto('autoApprove', async () => {
          let r = null;
          let errore = null;
          try { r = await sendToMain({ type: AUTOMATION_SET, autoApprove: { [group]: scelta.want } }); } catch (err) { errore = err; }
          autoApproveInAttesa.splice(autoApproveInAttesa.indexOf(scelta), 1);
          if (r && r.ok !== false) return reflectAutoApprove(r.autoApprove);
          // Non scritto = non cambiato. Mai letta la mappa: l'unico stato noto è quello di prima del clic.
          if (autoApproveServer !== null) reflectAutoApprove();
          else if (!autoApproveInAttesa.some((s) => s.group === group)) el.checked = !scelta.want;
          setAutoModeMsg('Salvataggio fallito: l\'impostazione NON è cambiata.', 'err');
          console.error('[manage] salvataggio auto-approvazione fallito:', errore || r?.error);
        });
      });
    }

    // ── Lavori server alle routine (#1159) ─────────────────────────────────────
    // Spento (o mai scritto): i lavori server restano alle sessioni locali, come prima.
    let lavoriServerScelte = 0;
    if (mgLavoriServer) {
      mgLavoriServer.addEventListener('change', () => {
        const want = mgLavoriServer.checked;
        const mia = ++lavoriServerScelte;
        if (mgLavoriServerMsg) { mgLavoriServerMsg.textContent = ''; mgLavoriServerMsg.classList.remove('mg-err'); }
        return salvaAuto('lavoriServer', async () => {
          try {
            const r = await sendToMain({ type: AUTOMATION_SET, lavoriServer: want });
            if (!r || r.ok === false) throw new Error(r?.error || 'errore sconosciuto');
            if (mia !== lavoriServerScelte) return;
            mgLavoriServer.checked = r.lavoriServer === true;
            // Le schede dei lavori server dicono chi li porta avanti: le routine o una sessione.
            renderList();
          } catch (err) {
            console.error('[manage] salvataggio lavori server fallito:', err);
            if (mia !== lavoriServerScelte) return;
            mgLavoriServer.checked = !want;
            if (mgLavoriServerMsg) {
              mgLavoriServerMsg.textContent = 'Salvataggio fallito: l\'impostazione NON è cambiata.';
              mgLavoriServerMsg.classList.add('mg-err');
            }
          }
        });
      });
    }

    function applyAutoModeGate() {
      mgAutoToggle.disabled = !pagina.isAdmin;
      mgAutoSwitch.classList.toggle('mg-switch--disabled', !pagina.isAdmin);
      if (mgRoutinesToggle) mgRoutinesToggle.disabled = !pagina.isAdmin;
      if (mgRoutinesSwitch) mgRoutinesSwitch.classList.toggle('mg-switch--disabled', !pagina.isAdmin);
      // Solo l'essere owner decide: nessuna impostazione dipende da un'altra
      // accesa, perché si preparano prima di riaccendere (richiesta owner).
      if (mgLavoriServerSwitch) mgLavoriServerSwitch.classList.toggle('mg-switch--disabled', !pagina.isAdmin);
      if (mgRiservatiSwitch) mgRiservatiSwitch.classList.toggle('mg-switch--disabled', !pagina.isAdmin);
      for (const el of [mgCap3, mgCap3Save, mgCap2, mgCap2Save, mgCap1, mgCap1Save, mgTettoVerifiche, mgTettoVerificheSave, mgCostiTetto, mgCostiTettoSave,
        mgGoogleSoglia, mgGoogleSogliaSave, mgTreAttesa, mgTreAttesaSave, mgFixInstructions, mgFixInstructionsSave, mgLavoriServer, mgMaxSessions, mgMaxSessionsSave,
        mgRiservati, mgRiservatiTetto, mgRiservatiTettoSave,
        mgAccountA, mgAccountB, mgManutentoreAcceso, ...mgPriorityRadios,...roleSelects.values(), ...classiCampi.values(), mgJudgeTimeout, mgJudgeTimeoutSave, ...Object.values(mgAutoApprove),
        ...Object.values(mgJudgeCampi).flatMap(([input, salva, rimetti]) => [input, salva, rimetti])]) {
        if (el) el.disabled = !pagina.isAdmin;
      }
      pagina.FASI.bloccaInutili();
    }

    // ── I bilanci dei giri di correzione, uno per livello (tab Automazioni) ──
    // Quattro campi sul doc Firestore config/routines (feedback #561, §4; #2339):
    //   cap3/cap2/cap1  giri per i rilievi di livello 3/2/1 (come si
    //         spendono: decideRound in verifierRound.js);
    //   fixInstructions  il testo che il server aggiunge in coda alla risposta
    //         a una critica (vuoto = il testo del server).
    // Li applica il SERVER quando registra la critica; chrome.storage.local è
    // solo una CACHE per mostrare subito un valore (e un ripiego offline).
    // Nel range, o null se non è un numero (un campo vuoto non è uno zero). `decimali`: scritto anche con la virgola.
    function clampCap(n, { min = AUTOMATION.CAP_MIN, max = AUTOMATION.CAP_MAX, decimali = 0 } = {}) {
      if (n === null || n === undefined || !String(n).trim()) return null;
      const perUno = 10 ** decimali;
      n = Math.round(Number(decimali ? String(n).trim().replace(',', '.') : n) * perUno) / perUno;
      if (!Number.isFinite(n)) return null;
      return Math.min(max, Math.max(min, n));
    }
    const scritto = (f, v) => (f.decimali ? String(v).replace('.', ',') : String(v));

    const CAPS_GET = (window.SN_MSG?.MSG?.AUTOMATION_CAPS_GET) || 'automation_caps_get';
    const CAPS_SET = (window.SN_MSG?.MSG?.AUTOMATION_CAPS_SET) || 'automation_caps_set';

    // I bilanci condividono il meccanismo: descrizione una volta sola. L'ordine
    // e i nomi sono quelli di VERIFIER_CAP_KEYS (una sentinella li confronta).
    const CAP_FIELDS = {
      cap3: { input: mgCap3, save: mgCap3Save, msg: mgCap3Msg, cacheKey: CAP3_KEY, min: AUTOMATION.CAP_MIN },
      cap2: { input: mgCap2, save: mgCap2Save, msg: mgCap2Msg, cacheKey: CAP2_KEY, min: AUTOMATION.CAP_MIN },
      cap1: { input: mgCap1, save: mgCap1Save, msg: mgCap1Msg, cacheKey: CAP1_KEY, min: AUTOMATION.CAP_MIN },
      // Il tetto totale accanto ai bilanci (#2338): stesso meccanismo, intervallo suo.
      tettoVerifiche: {
        input: mgTettoVerifiche, save: mgTettoVerificheSave, msg: mgTettoVerificheMsg, cacheKey: TETTO_KEY,
        min: AUTOMATION.TETTO_VERIFICHE_MIN, max: AUTOMATION.TETTO_VERIFICHE_MAX,
      },
      // Facoltativo (#3116): vuoto vuol dire nessun tetto, e salvarlo vuoto lo toglie.
      costiTettoGiorno: {
        input: mgCostiTetto, save: mgCostiTettoSave, msg: mgCostiTettoMsg, cacheKey: 'filo_automation_costi_tetto',
        min: AUTOMATION.COSTI_TETTO_MIN, max: AUTOMATION.COSTI_TETTO_MAX, facoltativo: true,
      },
      // Facoltativa (#2824): senza, la riga del conto Google dice che non c'è allarme.
      googleSogliaGiorno: {
        input: mgGoogleSoglia, save: mgGoogleSogliaSave, msg: mgGoogleSogliaMsg, cacheKey: 'filo_automation_google_soglia',
        min: AUTOMATION.GOOGLE_SOGLIA_MIN, max: AUTOMATION.GOOGLE_SOGLIA_MAX, decimali: 2, facoltativo: true, tolto: 'Tolta.',
        dopo: (v) => window.SN_MANAGE_COSTI_GOOGLE?.soglia(v),
      },
      // Facoltativo anche lui (#2970): vuoto vale la partenza del server, che il segnaposto mostra.
      treAttesaMinuti: {
        input: mgTreAttesa, save: mgTreAttesaSave, msg: mgTreAttesaMsg, cacheKey: 'filo_automation_tre_attesa',
        min: TRE_ATTESA.min, max: TRE_ATTESA.max, facoltativo: true, tolto: `Tolto: vale la partenza, ${TRE_ATTESA.minuti} minuti.`,
      },
    };

    function setCapMsg(field, text, kind) {
      const el = field === 'fixInstructions' ? mgFixInstructionsMsg : CAP_FIELDS[field]?.msg;
      if (!el) return;
      el.textContent = text || '';
      el.classList.toggle('mg-ok', kind === 'ok');
      el.classList.toggle('mg-err', kind === 'err');
    }

    async function loadCaps() {
      const remote = {};
      // Sorgente autorevole: Firestore via main. Se la lettura riesce vale quello che dice il
      // server anche quando un campo MANCA; la cache serve solo a chi non ha potuto leggere.
      let lettoDalServer = false;
      const foto = fotoAuto();
      try {
        const r = await sendToMain({ type: CAPS_GET });
        if (r && r.ok) {
          lettoDalServer = true;
          for (const k of Object.keys(CAP_FIELDS)) if (r[k] != null) remote[k] = r[k];
          if (typeof r.fixInstructions === 'string') remote.fixInstructions = r.fixInstructions;
        }
      } catch (_) {}
      for (const [field, f] of Object.entries(CAP_FIELDS)) {
        if (!f.input) continue;
        let val = null;
        if (remote[field] != null) {
          val = clampCap(remote[field], f);
          if (val !== null) chrome.storage.local.set({ [f.cacheKey]: val }).catch(() => {});
        } else if (!lettoDalServer) {
          // Ripiego sulla cache locale (non admin / offline).
          try {
            const data = await chrome.storage.local.get(f.cacheKey);
            if (data[f.cacheKey] != null) val = clampCap(data[f.cacheKey], f);
          } catch (_) {}
        }
        if (!ancoraVera(foto, field)) continue;
        // Sul server manca: si mostra vuoto e si dice. Senza questo numero la
        // verifica (server e locale) si ferma con un errore, non usa un default.
        if (f.dopo) f.dopo(lettoDalServer ? val : undefined);
        if (!BOZZE.mostra(f.input, val === null ? '' : scritto(f, val))) continue;
        if (val === null && lettoDalServer && f.facoltativo) setCapMsg(field, '', null);
        else if (val === null && lettoDalServer) setCapMsg(field, `Non impostato sul server: scrivi un numero${f.min === 0 ? ' (0 compreso)' : ''} e salva.`, 'err');
        else if (val !== null) setCapMsg(field, '', null);
      }
      if (mgFixInstructions && typeof remote.fixInstructions === 'string' && ancoraVera(foto, 'fixInstructions')) BOZZE.mostra(mgFixInstructions, remote.fixInstructions);
      // I bilanci generali sono il valore di una casella vuota per classe: la sua scritta grigia li segue.
      pagina.FASI.aggiornaSegnaposto();
    }

    async function saveCap(field) {
      const f = CAP_FIELDS[field];
      if (!f.input) return;
      // Un campo vuoto non è uno zero (per il livello 3 lo 0 ferma il lavoro
      // al primo rilievo) e non è nemmeno «torno al default»: un default non
      // c'è più (2026-09-16). Vuoto = non si salva, e la scritta lo dice.
      const val = clampCap(f.input.value, f);
      if (val === null && f.facoltativo && !String(f.input.value).trim()) {
        return salvaAuto(field, async (ultima) => {
          let r = null;
          try { r = await sendToMain({ type: CAPS_SET, [field]: false }); } catch (err) { console.error(`[manage] salvataggio ${field} fallito:`, err); }
          if (r && r.ok) chrome.storage.local.remove(f.cacheKey).catch(() => {});
          if (!ultima()) return;
          if (r && r.ok) BOZZE.salvato(f.input, '', '');
          if (r && r.ok && f.dopo) f.dopo(null);
          if (r && r.ok) setCapMsg(field, f.tolto || 'Tolto: nessun tetto.', 'ok');
          else setCapMsg(field, 'Salvataggio fallito.', 'err');
        });
      }
      if (val === null) {
        // Anche un rifiuto è la scelta più nuova: un salvataggio di prima ancora per strada non lo copre.
        nuovaScelta(field);
        setCapMsg(field, `Vuoto o non numerico: non salvato. Scrivi un numero${f.min === 0 ? ', 0 compreso' : ''}.`, 'err');
        return;
      }
      f.input.value = scritto(f, val); // normalizza eventuali fuori-range
      return salvaAuto(field, async (ultima) => {
        // Scrive su Firestore (la config che il server della critica legge); il main applica il gate
        // admin e ri-clampa, quindi si usa il valore confermato.
        let r = null;
        try { r = await sendToMain({ type: CAPS_SET, [field]: val }); } catch (err) { console.error(`[manage] salvataggio ${field} fallito:`, err); }
        if (!r || !r.ok) {
          if (r?.error) console.error(`[manage] salvataggio ${field}:`, r.error);
          if (ultima()) setCapMsg(field, 'Salvataggio fallito.', 'err');
          return;
        }
        const confermato = clampCap(r[field] != null ? r[field] : val, f);
        const saved = confermato === null ? val : confermato;
        if (!ultima()) return;
        chrome.storage.local.set({ [f.cacheKey]: saved }).catch(() => {});
        BOZZE.salvato(f.input, scritto(f, val), scritto(f, saved));
        if (f.dopo) f.dopo(saved);
        setCapMsg(field, 'Salvato.', 'ok');
        pagina.FASI.aggiornaSegnaposto();
      });
    }

    async function saveFixInstructions() {
      if (!mgFixInstructions) return;
      const text = String(mgFixInstructions.value || '');
      // Oltre il tetto il server taglia: meglio dirlo che salvare un testo mozzato con un
      // «Salvato.».
      const max = Number(AUTOMATION.FIX_INSTRUCTIONS_MAX) || 8000;
      if (text.length > max) {
        nuovaScelta('fixInstructions');
        setCapMsg('fixInstructions', `Troppo lungo: ${text.length.toLocaleString('it-IT', { useGrouping: true })} caratteri, il massimo è ${max.toLocaleString('it-IT', { useGrouping: true })}. Non salvato.`, 'err');
        return;
      }
      return salvaAuto('fixInstructions', async (ultima) => {
        let r = null;
        try { r = await sendToMain({ type: CAPS_SET, fixInstructions: text }); } catch (err) { console.error('[manage] salvataggio fixInstructions fallito:', err); }
        if (!r || !r.ok) {
          if (r?.error) console.error('[manage] salvataggio fixInstructions:', r.error);
          if (ultima()) setCapMsg('fixInstructions', 'Salvataggio fallito.', 'err');
          return;
        }
        if (!ultima()) return;
        BOZZE.salvato(mgFixInstructions, text, typeof r.fixInstructions === 'string' ? r.fixInstructions : text);
        setCapMsg('fixInstructions', text.trim() ? 'Salvato.' : 'Salvato: vale il testo del server.', 'ok');
      });
    }

    // Il segnaposto è la partenza del server: vuoto vale quella (#2970).
    if (mgTreAttesa) Object.assign(mgTreAttesa, { placeholder: String(TRE_ATTESA.minuti), min: String(TRE_ATTESA.min), max: String(TRE_ATTESA.max) });
    for (const [field, f] of Object.entries(CAP_FIELDS)) {
      if (f.save) f.save.addEventListener('click', () => saveCap(field));
      // Digitando si azzera l'esito precedente; Invio salva come il pulsante.
      if (f.input) {
        f.input.addEventListener('input', () => setCapMsg(field, '', null));
        f.input.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' || f.input.disabled) return;
          e.preventDefault();
          saveCap(field);
        });
      }
    }

    // ── Come partono le sessioni delle routine ────────────────────────────────
    // Quattro campi su config/routines che legge il server quando accende le
    // sessioni. Restano manovrabili a routine spente: escludere un account è una
    // cosa che si decide PRIMA di riaccendere.
    const SESSIONS_GET = (window.SN_MSG?.MSG?.AUTOMATION_SESSIONS_GET) || 'automation_sessions_get';
    const SESSIONS_SET = (window.SN_MSG?.MSG?.AUTOMATION_SESSIONS_SET) || 'automation_sessions_set';
    const RS = window.SN_ROUTINE_SESSIONI;
    // I limiti dei due campi vengono dal registro, non dall'HTML: scritti in due
    // posti divergono e vince quello sbagliato.
    for (const campo of RS ? [mgMaxSessions, mgRiservatiTetto] : []) {
      if (!campo) continue;
      const { min, max } = RS.limiti();
      campo.min = String(min);
      campo.max = String(max);
    }

    let sessionsState = RS ? RS.leggiDoc({}) : null;
    // Campi che vengono dal server: gli altri sono valori di partenza e non si
    // mostrano per veri (campo vuoto, nessuna pillola, nessun avviso).
    const sessionsNoti = new Set();
    const SESSIONS_NON_LETTO = 'Non ho potuto leggere dal server: quello che vedi qui non viene da lì.';
    // Orologio delle richieste: un documento intero vale solo se è partito dopo
    // l'ultimo accolto, e mai sopra un campo confermato da una scrittura arrivata
    // dopo la sua partenza (può averlo letto prima di quella scrittura).
    let sessionsTick = 0;
    let sessionsAccolto = 0;
    const sessionsFermo = {};
    // Scelte partite e non ancora confermate: stanno sopra ogni risposta che le precede.
    const sessionsInAttesa = [];

    // Righe che dicono di non aver riletto il resto, col testo che resta quando
    // un documento intero arriva: da lì in poi l'avviso sarebbe falso (#675).
    const avvisiLettura = new Map();
    const righeSessions = [[mgMaxSessionsMsg, ['maxSessions']], [mgPriorityAccountMsg, ['priorityAccount']], [mgAccountsMsg, ['accountAOff', 'accountBOff']], [mgManutentoreMsg, ['manutentoreAcceso']],
      [mgRiservatiMsg, ['riservatiOff']], [mgRiservatiTettoMsg, ['riservatiTetto']]];
    // Ultimo esito di ogni riga; l'avviso «non letto» non è un esito: lo decide mostraSessionsMsg.
    const esitiSessions = new Map();
    const sceltePendenti = () => Object.assign({}, ...sessionsInAttesa.map((s) => s.valori));
    const notoSessions = (...chiavi) => {
      const scelte = sceltePendenti();
      return chiavi.every((k) => sessionsNoti.has(k) || k in scelte);
    };

    // Regola unica (#675): una riga con un campo mai letto dal server lo dice
    // sempre, anche accanto a un fallimento; tace solo davanti a un esito riuscito o in corso.
    function mostraSessionsMsg(el) {
      const riga = righeSessions.find(([e]) => e === el);
      const esito = esitiSessions.get(el) || { testo: '', kind: null };
      const avvisa = Boolean(riga) && !notoSessions(...riga[1]) && (!esito.testo || esito.kind === 'err');
      el.textContent = avvisa ? [esito.testo, SESSIONS_NON_LETTO].filter(Boolean).join(' ') : esito.testo;
      el.classList.toggle('mg-ok', !avvisa && esito.kind === 'ok');
      el.classList.toggle('mg-err', avvisa || esito.kind === 'err');
    }

    function setSessionsMsg(el, text, kind, dopoLettura) {
      if (!el) return;
      if (dopoLettura === undefined) avvisiLettura.delete(el);
      else avvisiLettura.set(el, dopoLettura);
      esitiSessions.set(el, { testo: text || '', kind: kind || null });
      mostraSessionsMsg(el);
    }

    /** Solo i campi scritti da una richiesta: sono veri anche se il resto della risposta non lo è più. */
    function accogliCampiSessions(valori, scritti) {
      for (const k of scritti) {
        sessionsState[k] = valori[k];
        sessionsNoti.add(k);
        sessionsFermo[k] = ++sessionsTick;
      }
    }

    // Campi confermati da una scrittura arrivata dopo la partenza della richiesta `nato`.
    const fermiDopo = (nato) => RS.CHIAVI.filter((k) => (sessionsFermo[k] || 0) > nato);

    /** Un documento intero dal server: da qui in poi niente sullo schermo è «non letto». */
    function accogliSessions(raw, nato, scritti = []) {
      const doc = RS.leggiDoc(raw);
      if (nato < sessionsAccolto) return accogliCampiSessions(doc, scritti);
      sessionsAccolto = nato;
      for (const k of fermiDopo(nato)) doc[k] = sessionsState[k];
      sessionsState = doc;
      for (const k of RS.CHIAVI) sessionsNoti.add(k);
      accogliCampiSessions(doc, scritti);
      for (const [el, resta] of [...avvisiLettura]) setSessionsMsg(el, resta, 'ok');
    }

    function reflectSessions() {
      if (!RS) return;
      const vista = RS.leggiDoc(Object.assign({}, sessionsState, sceltePendenti()));
      const noto = notoSessions;
      if (mgMaxSessions) BOZZE.mostra(mgMaxSessions, noto('maxSessions') ? String(vista.maxSessions) : '');
      for (const r of mgPriorityRadios) r.checked = noto('priorityAccount') && r.value === vista.priorityAccount;
      if (mgAccountA) mgAccountA.checked = !vista.accountAOff;
      if (mgAccountB) mgAccountB.checked = !vista.accountBOff;
      if (mgManutentoreAcceso) mgManutentoreAcceso.checked = noto('manutentoreAcceso') && vista.manutentoreAcceso;
      if (mgRiservati) mgRiservati.checked = !vista.riservatiOff;
      if (mgRiservatiTetto) BOZZE.mostra(mgRiservatiTetto, noto('riservatiTetto') ? String(vista.riservatiTetto) : '');
      // Esclusi tutti e due non parte niente; escluso il solo prioritario si
      // lavora sull'altro. Due stati che a guardare gli interruttori non si
      // capiscono, quindi si scrivono.
      const resta = RS.prioritarioIgnorato(vista);
      if (mgAccountsWarn) mgAccountsWarn.hidden = !noto('accountAOff', 'accountBOff') || !RS.nessunAccount(vista);
      if (mgPriorityWarn) {
        mgPriorityWarn.hidden = !noto(...RS.CHIAVI) || !resta;
        if (resta) mgPriorityWarn.textContent = `L'account ${vista.priorityAccount} è escluso: le sessioni partono da ${resta}.`;
      }
      for (const [el] of righeSessions) if (el) mostraSessionsMsg(el);
    }

    function sessionsNonLette(nato) {
      const fermi = fermiDopo(nato);
      const tenuti = {};
      for (const k of fermi) tenuti[k] = sessionsState[k];
      sessionsState = RS.leggiDoc(tenuti);
      sessionsNoti.clear();
      for (const k of fermi) sessionsNoti.add(k);
      // L'esito di prima parlava di valori che adesso non sono più letti.
      for (const [el, chiavi] of righeSessions) if (el && !notoSessions(...chiavi)) setSessionsMsg(el, '', null);
      reflectSessions();
    }

    function loadSessions() {
      if (!RS) return Promise.resolve();
      const nato = ++sessionsTick;
      return (async () => {
        let r = null;
        try { r = await sendToMain({ type: SESSIONS_GET }); } catch (_) { /* come una lettura fallita */ }
        // Un documento più nuovo è già sullo schermo: questa lettura non ha niente da aggiungere.
        if (nato < sessionsAccolto) return;
        if (!r || !r.ok) return sessionsNonLette(nato);
        accogliSessions(r, nato);
        reflectSessions();
      })();
    }

    function saveSessions(patch, msgEl) {
      const esito = RS.valida(patch);
      if (!esito.ok) {
        setSessionsMsg(msgEl, esito.testo, 'err');
        return Promise.resolve(false);
      }
      // Partito, il numero non è più una bozza: un salvataggio fallito rimette quello del server.
      if ('maxSessions' in esito.valori && mgMaxSessions) BOZZE.segna(mgMaxSessions, String(esito.valori.maxSessions));
      if ('riservatiTetto' in esito.valori && mgRiservatiTetto) BOZZE.segna(mgRiservatiTetto, String(esito.valori.riservatiTetto));
      const scelta = { valori: esito.valori, msgEl };
      sessionsInAttesa.push(scelta);
      // In coda dietro un'altra richiesta può aspettare: si vede che è partita.
      setSessionsMsg(msgEl, 'Salvo…', null);
      // «Salvato.» parla del valore che si vede: non se una scelta più nuova sulla
      // stessa riga è ancora per strada, né accanto a un numero riscritto dopo Salva.
      const confermaSessions = (testo, dopoLettura) => {
        if (sessionsInAttesa.some((s) => s.msgEl === msgEl)) return;
        if ('maxSessions' in esito.valori && mgMaxSessions && mgMaxSessions.value !== String(esito.valori.maxSessions)) return;
        if ('riservatiTetto' in esito.valori && mgRiservatiTetto && mgRiservatiTetto.value !== String(esito.valori.riservatiTetto)) return;
        setSessionsMsg(msgEl, testo, 'ok', dopoLettura);
      };
      const scritti = Object.keys(esito.valori);
      return inFila(`sessioni:${scritti.join(',')}`, async () => {
        const nato = ++sessionsTick;
        let r = null;
        let errore = null;
        try { r = await sendToMain(Object.assign({ type: SESSIONS_SET }, esito.valori)); } catch (err) { errore = err; }
        sessionsInAttesa.splice(sessionsInAttesa.indexOf(scelta), 1);
        if (!r || !r.ok) {
          // Non scritto = non cambiato: la pagina rimette quello che c'è sul
          // server invece di mostrare una scelta che non è mai arrivata.
          reflectSessions();
          setSessionsMsg(msgEl, 'Salvataggio fallito: l\'impostazione NON è cambiata.', 'err');
          const motivo = errore || r?.error;
          if (motivo) console.error('[manage] salvataggio sessioni:', motivo);
          return false;
        }
        if (r.letto === false) {
          // Scritto sì, riletto no: quello che è appena partito ora è noto, il
          // resto no. Rimettere i valori di partenza spegnerebbe una scelta salvata.
          accogliCampiSessions(esito.valori, scritti);
          reflectSessions();
          // Un documento partito dopo questa richiesta è già sullo schermo: il resto è letto.
          if (nato < sessionsAccolto) confermaSessions('Salvato.');
          else confermaSessions('Salvato. Il resto non l\'ho potuto rileggere dal server.', 'Salvato.');
          return true;
        }
        accogliSessions(r, nato, scritti);
        reflectSessions();
        confermaSessions('Salvato.');
        return true;
      });
    }

    if (mgMaxSessions) {
      // Un campo numerico che contiene qualcosa che numero non è risponde
      // `value === ''`: senza `badInput` si direbbe «vuoto» a chi ha scritto «tre».
      const letto = () => (mgMaxSessions.validity && mgMaxSessions.validity.badInput ? 'NaN' : mgMaxSessions.value);
      const salva = () => saveSessions({ maxSessions: letto() }, mgMaxSessionsMsg);
      if (mgMaxSessionsSave) mgMaxSessionsSave.addEventListener('click', salva);
      mgMaxSessions.addEventListener('input', () => setSessionsMsg(mgMaxSessionsMsg, '', null));
      mgMaxSessions.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || mgMaxSessions.disabled) return;
        e.preventDefault();
        salva();
      });
    }

    for (const radio of mgPriorityRadios) {
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        saveSessions({ priorityAccount: radio.value }, mgPriorityAccountMsg);
      });
    }

    if (mgManutentoreAcceso) {
      mgManutentoreAcceso.addEventListener('change', () => saveSessions({ manutentoreAcceso: mgManutentoreAcceso.checked }, mgManutentoreMsg));
    }

    for (const [el, campo, msg] of [[mgAccountA, 'accountAOff', mgAccountsMsg], [mgAccountB, 'accountBOff', mgAccountsMsg], [mgRiservati, 'riservatiOff', mgRiservatiMsg]]) {
      if (!el) continue;
      el.addEventListener('change', () => {
        // Acceso = in uso, quindi l'interruttore e il campo dicono l'opposto.
        saveSessions({ [campo]: !el.checked }, msg);
      });
    }

    if (mgRiservatiTetto) {
      const letto = () => (mgRiservatiTetto.validity && mgRiservatiTetto.validity.badInput ? 'NaN' : mgRiservatiTetto.value);
      const salva = () => saveSessions({ riservatiTetto: letto() }, mgRiservatiTettoMsg);
      if (mgRiservatiTettoSave) mgRiservatiTettoSave.addEventListener('click', salva);
      mgRiservatiTetto.addEventListener('input', () => setSessionsMsg(mgRiservatiTettoMsg, '', null));
      mgRiservatiTetto.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || mgRiservatiTetto.disabled) return;
        e.preventDefault();
        salva();
      });
    }

    // ── Le pause in corso (#996) ───────────────────────────────────────────────
    // Dal server: A, B, le routine server o quelle riservati fermi dopo un'accensione rifiutata, col
    // motivo. Nessun tetto giornaliero: è la pausa a fermare un account, quindi si vede qui, accanto a chi la subisce.
    const PAUSE_GET = (window.SN_MSG?.MSG?.AUTOMATION_PAUSE_GET) || 'automation_pause_get';
    const mgAccountsPausa = document.getElementById('mgAccountsPausa');
    const mgServerPausa = document.getElementById('mgServerPausa');
    const mgRiservatiPausa = document.getElementById('mgRiservatiPausa');
    const mgRiservatiStato = document.getElementById('mgRiservatiStato');
    // null = non chiesto o non per te; { errore } = non letto; { pause, voci, scartoMs } = letto (scarto: orologio locale − server).
    let pauseLette = null;
    let pauseTick = 0;
    let pauseTimer = null;

    function rigaPausa(classe, testo, dettaglio) {
      const p = document.createElement('p');
      p.className = classe;
      p.textContent = testo;
      if (dettaglio) p.title = dettaglio;
      return p;
    }

    // La pausa di una voce tolta a mano (#2560): il server azzera i colpi, il pacemaker riprova al giro dopo.
    const PAUSE_TOGLI = (window.SN_MSG?.MSG?.AUTOMATION_PAUSE_TOGLI) || 'automation_pause_togli';
    // Per voce: { inCorso } | { ok: true, gia } | { error }. Vale fino alla prossima apertura della scheda.
    const pauseTolte = new Map();

    async function togliPausa(voce) {
      if ((pauseTolte.get(voce) || {}).inCorso) return;
      pauseTolte.set(voce, { inCorso: true });
      reflectPause();
      let r = null;
      try { r = await sendToMain({ type: PAUSE_TOGLI, voce }); } catch (err) { r = { ok: false, error: String((err && err.message) || err) }; }
      if (r && r.ok) {
        // Una lettura partita prima della scrittura riporterebbe la pausa.
        pauseTick += 1;
        if (pauseLette && pauseLette.pause) delete pauseLette.pause[voce];
        pauseTolte.set(voce, { ok: true, gia: r.gia === true });
      } else {
        pauseTolte.set(voce, { error: String((r && r.error) || 'Il server non ha risposto: riprova.') });
      }
      reflectPause();
    }

    // La riga di una voce: la sua pausa col tasto per toglierla o, appena tolta, l'esito al suo posto. null senza niente da dire.
    function rigaVoce(chi, voce, p) {
      const tolta = pauseTolte.get(voce) || {};
      if (!p && !tolta.ok) return null;
      const riga = document.createElement('div');
      riga.className = 'mg-pausa-riga';
      riga.dataset.voce = voce;
      if (!p) {
        riga.append(rigaPausa('mg-action-msg mg-ok', tolta.gia ? `${chi} non era più in pausa.` : `${chi}: pausa tolta, riprova entro dieci minuti.`));
        return riga;
      }
      const togli = document.createElement('button');
      togli.type = 'button';
      togli.className = 'sn-btn sn-btn-secondary';
      togli.textContent = 'Togli la pausa';
      togli.title = 'Riprova al prossimo giro, entro dieci minuti';
      togli.disabled = tolta.inCorso === true;
      togli.addEventListener('click', () => { togliPausa(voce); });
      riga.append(rigaPausa('mg-auto-warn', tolta.error ? `${p.testo} Pausa non tolta. ${tolta.error}` : p.testo, p.dettaglio), togli);
      riga.addEventListener('contextmenu', (e) => {
        const menu = window.SN_MANAGE_MENU;
        if (!menu) return;
        e.preventDefault();
        e.stopPropagation();
        menu.apri(e.clientX, e.clientY, [
          { testo: 'Togli la pausa', titolo: togli.title, azione: () => { togliPausa(voce); } },
          { testo: 'Rileggi dal server', azione: () => { loadPause(); } },
        ], { spiegazione: p.dettaglio });
      });
      return riga;
    }

    function reflectPause() {
      if (!RS) return;
      clearTimeout(pauseTimer);
      const ora = Date.now();
      const righe = [];
      const righeServer = [];
      const righeRiservati = [];
      let prossima = Infinity;
      const metti = (dove, chi, nome, opzioni) => {
        const voce = pauseLette.pause[nome];
        const v = voce && typeof voce === 'object' ? Object.assign({}, voce, { finoMs: Number(voce.finoMs) + pauseLette.scartoMs }) : null;
        const p = v && RS.pausaInParole(chi, v, ora, opzioni);
        if (p) prossima = Math.min(prossima, v.finoMs);
        const riga = rigaVoce(chi, nome, p);
        if (riga) dove.push(riga);
        return !!p;
      };
      if (pauseLette && pauseLette.errore) {
        righe.push(rigaPausa('mg-auto-block-desc', 'Non ho potuto leggere dal server se un account è in pausa.'));
      } else if (pauseLette) {
        for (const k of ['A', 'B']) {
          const p = leggi(`Account ${k}`, pauseLette.pause[k]);
          if (p) righe.push(rigaConTogli(k, p, mgAccountsMsg));
        }
        // Una routine server per account (#1426): ognuna ha la sua pausa.
        for (const k of ['A', 'B']) {
          const p = leggi(`La routine server dell'account ${k}`, pauseLette.pause[`server${k}`], { primaCorta: true });
          if (p) righeServer.push(rigaConTogli(`server${k}`, p, mgLavoriServerMsg));
        }
        // Tutte ferme con lavoro pronto (#2560): cosa si perde sta in cima, i motivi nelle righe sotto.
        const fermo = pauseLette.voci.server && pauseLette.voci.server.fermo;
        const aspettano = fermo && righeServer.length
          ? RS.fermoInParole(Object.assign({}, fermo, { ripresaMs: Number(fermo.ripresaMs) + pauseLette.scartoMs }), ora) : '';
        if (aspettano) righeServer.unshift(rigaPausa('mg-auto-warn', aspettano));
        // Una routine riservati per account (#2069): conta le accensioni sue, manutentore compreso.
        for (const k of ['A', 'B']) {
          const p = leggi(`La routine riservati dell'account ${k}`, pauseLette.pause[`riservati${k}`], { contoDi: 'routine' });
          if (p) righeRiservati.push(rigaConTogli(`riservati${k}`, p, mgRiservatiMsg));
        }
      }
      // Cosa ha deciso il pacemaker su di lei all'ultimo giro: senza, «accesa» sull'interruttore non dice se parte.
      if (mgRiservatiStato) {
        const stato = pauseLette && !pauseLette.errore ? RS.statoRiservati(pauseLette.voci.riservati) : '';
        mgRiservatiStato.textContent = stato;
        mgRiservatiStato.hidden = !stato;
      }
      if (mgAccountsPausa) {
        mgAccountsPausa.replaceChildren(...righe);
        mgAccountsPausa.hidden = righe.length === 0;
      }
      if (mgServerPausa) {
        mgServerPausa.replaceChildren(...righeServer);
        mgServerPausa.hidden = righeServer.length === 0;
      }
      if (mgRiservatiPausa) {
        mgRiservatiPausa.replaceChildren(...righeRiservati);
        mgRiservatiPausa.hidden = righeRiservati.length === 0;
      }
      // Una pausa che scade sparisce da sola, senza ricaricare la pagina.
      if (prossima < Infinity) pauseTimer = setTimeout(reflectPause, Math.min(Math.max(0, prossima - ora) + 1000, 2 ** 31 - 1));
    }

    function loadPause() {
      const nato = ++pauseTick;
      return (async () => {
        let r = null;
        try { r = await sendToMain({ type: PAUSE_GET }); } catch (_) { /* come una lettura fallita */ }
        if (nato !== pauseTick) return;
        if (r && (r.code === 'forbidden' || r.code === 'not_admin')) pauseLette = null;
        else if (!r || !r.ok) {
          pauseLette = { errore: true };
          if (r && r.error) console.error('[manage] pause delle routine:', r.error);
        } else {
          const oraServer = Number(r.oraMs);
          pauseLette = {
            pause: r.pause && typeof r.pause === 'object' ? r.pause : {},
            voci: r.voci && typeof r.voci === 'object' ? r.voci : {},
            scartoMs: Number.isFinite(oraServer) && oraServer > 0 ? Date.now() - oraServer : 0,
          };
        }
        reflectPause();
      })();
    }

    // A ogni apertura di Automazioni: una pausa nasce e scade mentre la pagina resta aperta.
    document.addEventListener('mg-scheda', (e) => {
      if (e.detail.tab === 'automation') loadPause();
    });

    return {
      mgFixInstructions, mgFixInstructionsSave, classiCampi, roleSelects, mgJudgeTimeout, mgJudgeTimeoutSave,
      mgJudgeCampi, AUTOMATION, inFila, nuovaScelta, salvaAuto, fotoAuto, ancoraVera, loadAutoMode, applyAutoModeGate,
      CAP_FIELDS, setCapMsg, loadCaps, saveFixInstructions, SESSIONS_NON_LETTO, loadSessions, loadPause,
    };
  }

  window.SN_MANAGE_AUTOMAZIONI = { init };
})();
