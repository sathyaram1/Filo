// Automazioni di Gestione, la parte dei modelli (#634): per classe di rischio, modello e sforzo per fase, timeout e
// tetto di spesa dei giudici; regole in src/shared/routineModelli.js. Il resto delle automazioni sta in
// manageAutomazioni.js. Tocca il DOM solo dentro init(pagina). Prove: tests/manage-modelli-per-fase.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const { sendToMain } = pagina;
    const BOZZE = window.SN_MANAGE_BOZZE;
    // I campi e le file dei salvataggi sono quelli delle automazioni: un'impostazione, una fila.
    const {
      mgFixInstructions, mgFixInstructionsSave, classiCampi, roleSelects, mgJudgeTimeout, mgJudgeTimeoutSave,
      mgJudgeCampi, AUTOMATION, inFila, nuovaScelta, salvaAuto, fotoAuto, ancoraVera, CAP_FIELDS,
      setCapMsg, saveFixInstructions, SESSIONS_NON_LETTO,
    } = pagina.automazioni;

    // Per classe di rischio (#2506): i campi li crea buildClassi, uno per `${classe}.${campo}`.
    const mgClassi          = document.getElementById('mgClassi');
    const mgClassiMsg       = document.getElementById('mgClassiMsg');

    const classiStime       = new Map();

    // Modello e sforzo per fase: le tendine le crea buildRoleModels, una per `${ruolo}.${campo}`.
    const mgRoleModels      = document.getElementById('mgRoleModels');
    const mgRoleModelsMsg   = document.getElementById('mgRoleModelsMsg');

    const roleStime         = new Map();
    const mgJudgeTimeoutMsg  = document.getElementById('mgJudgeTimeoutMsg');

    // ── Per classe di rischio (config/routines.classiVerifica, #2506) ─────────
    // Cosa parte dopo la consegna e i bilanci di ogni classe. Ogni campo salva la sua sola foglia appena cambia; un
    // campo non letto dal server resta senza scelta, e un salvataggio fallito torna al valore di prima, e lo dice.
    const CLASSI_GET = (window.SN_MSG?.MSG?.AUTOMATION_CLASSI_GET) || 'automation_classi_get';
    const CLASSI_SET = (window.SN_MSG?.MSG?.AUTOMATION_CLASSI_SET) || 'automation_classi_set';
    const CN = window.SN_CONSEGNA;
    const NOMI_CLASSE = { visibile: 'Visibile', nascosto: 'Nascosto', irreparabile: 'Irreparabile' };
    let classiLette = null;
    const CAMPI_CLASSE = (CN && CN.CAMPI_CLASSE) || [];
    const classiInAttesa = new Map();

    function setClassiMsg(testo, kind) {
      if (!mgClassiMsg) return;
      mgClassiMsg.textContent = testo || '';
      mgClassiMsg.classList.toggle('mg-ok', kind === 'ok');
      mgClassiMsg.classList.toggle('mg-err', kind === 'err');
    }

    function buildClassi() {
      if (!mgClassi || !CN || !RM) return;
      const cella = (cls, testo) => {
        const s = document.createElement('span');
        s.className = cls;
        s.textContent = testo;
        return s;
      };
      mgClassi.append(cella('mg-role-head', 'Cosa parte'), ...CN.CAP_CLASSE.map((k) => cella('mg-role-head', `Liv. ${k.slice(3)}`)));
      for (const classe of CN.CLASSI) {
        mgClassi.append(cella('mg-role-name', NOMI_CLASSE[classe] || classe));
        const sel = document.createElement('select');
        Object.assign(sel.dataset, { classe, campo: 'parte' });
        sel.setAttribute('aria-label', `Cosa parte: classe ${NOMI_CLASSE[classe]}`);
        for (const p of CN.PARTI) sel.append(new Option(RM.NOMI_PARTI[p], p));
        sel.selectedIndex = -1;
        sel.disabled = !pagina.isAdmin;
        sel.addEventListener('change', () => saveClasse(classe, 'parte', sel.value));
        mgClassi.append(sel);
        classiCampi.set(`${classe}.parte`, sel);
        for (const k of CN.CAP_CLASSE) {
          const inp = document.createElement('input');
          Object.assign(inp, { type: 'number', min: String(CN.CAP_MIN), max: String(CN.CAP_MAX), step: '1', className: 'mg-auto-number', disabled: !pagina.isAdmin });
          inp.inputMode = 'numeric';
          Object.assign(inp.dataset, { classe, campo: k });
          inp.setAttribute('aria-label', `Correzioni di livello ${k.slice(3)}: classe ${NOMI_CLASSE[classe]}`);
          inp.addEventListener('change', () => saveClasse(classe, k, inp.value));
          inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
          mgClassi.append(inp);
          classiCampi.set(`${classe}.${k}`, inp);
        }
        const s = cella('mg-role-stima', '');
        mgClassi.append(s);
        classiStime.set(classe, s);
      }
      aggiornaSegnaposto();
    }

    // La casella vuota vale il bilancio generale: lo mostra in grigio, o il trattino se non si conosce.
    function aggiornaSegnaposto() {
      if (!CN) return;
      for (const classe of CN.CLASSI) {
        for (const k of CN.CAP_CLASSE) {
          const inp = classiCampi.get(`${classe}.${k}`);
          const campo = CAP_FIELDS[k]?.input;
          // Il valore salvato, non una bozza.
          const generale = campo ? BOZZE.mostrato(campo) : '';
          if (inp) inp.placeholder = generale === '' ? '–' : String(generale);
        }
      }
    }

    function mostraClassi() {
      if (!CN) return;
      for (const classe of CN.CLASSI) {
        const letta = classiLette ? classiLette[classe] : null;
        // Una scelta ancora per strada sta sopra ciò che il server ha detto prima di riceverla.
        let r = letta;
        for (const campo of CAMPI_CLASSE) {
          const att = classiInAttesa.get(`${classe}.${campo}`);
          if (att) r = Object.assign({}, r, { [campo]: att.valore });
        }
        const sel = classiCampi.get(`${classe}.parte`);
        if (sel) { if (r) sel.value = r.parte; else sel.selectedIndex = -1; }
        for (const k of CN.CAP_CLASSE) {
          const inp = classiCampi.get(`${classe}.${k}`);
          if (inp) BOZZE.mostra(inp, r && r[k] !== null && r[k] !== undefined ? String(r[k]) : '');
        }
        const s = classiStime.get(classe);
        const stima = r && RM ? RM.stimaParte(classe, r.parte) : null;
        if (s) { s.textContent = stima ? stima.testo : ''; s.title = stima ? stima.perche : ''; }
      }
      bloccaInutili();
      aggiornaStime();
    }

    // Una manopola che non cambia niente resta al suo posto, grigia, col motivo nell'hover: un campo che ogni fase
    // sostituisce con la sua partenza.
    function bloccaInutili() {
      if (!RM) return;
      for (const [k, sel] of roleSelects) {
        const [ruolo, campo] = k.split('.');
        const motivo = RM.sostituitoDalleFasi(ruolo, campo);
        if (motivo) { sel.disabled = true; sel.title = motivo; }
      }
    }

    /** Cosa parte per la classe di una fase della verifica, per la sua stima ('' se la fase non ha classe o non è letta). */
    const parteDellaFase = (id) => {
      const r = RM && RM.RUOLI.find((x) => x.id === id);
      return r && r.classe && classiLette && classiLette[r.classe] ? classiLette[r.classe].parte : '';
    };

    async function loadClassi() {
      if (!CN || !mgClassi) return;
      let r = null;
      const foto = fotoAuto();
      try { r = await sendToMain({ type: CLASSI_GET }); } catch (_) { /* come una lettura fallita */ }
      if (r && r.ok && r.classi) {
        // Una casella salvata mentre la lettura era per strada tiene ciò che ha detto il suo salvataggio.
        const lette = CN.regoleClassi(r.classi);
        const unite = {};
        for (const classe of CN.CLASSI) {
          unite[classe] = Object.assign({}, lette[classe]);
          for (const campo of CAMPI_CLASSE) {
            if (!ancoraVera(foto, `classe:${classe}.${campo}`) && classiLette && classiLette[classe]) unite[classe][campo] = classiLette[classe][campo];
          }
        }
        classiLette = CN.regoleClassi(unite);
        if (mgClassiMsg?.classList.contains('mg-err')) setClassiMsg('', null);
      } else if (pagina.isAdmin) {
        setClassiMsg(SESSIONS_NON_LETTO, 'err');
      }
      mostraClassi();
    }

    function saveClasse(classe, campo, valore) {
      const esito = CN.validaSceltaClasse({ classe, campo, valore });
      const casella = `${classe}.${campo}`;
      // Uscire dalla casella la salva: da qui non è più una bozza, e un rifiuto rimette ciò che dice il server.
      const numero = campo === 'parte' ? null : classiCampi.get(casella);
      if (numero) BOZZE.segna(numero, numero.value);
      if (!esito.ok) {
        // Il rifiuto è la scelta più nuova della casella: un salvataggio di prima ancora per strada non lo copre.
        if (classiInAttesa.has(casella)) nuovaScelta(`classe:${casella}`);
        mostraClassi();
        setClassiMsg(esito.testo, 'err');
        return Promise.resolve(false);
      }
      setClassiMsg('Salvo…', null);
      const nome = NOMI_CLASSE[classe];
      // La fila è una per tutta la griglia: il server risponde con tutte le classi rilette dopo la sua scrittura.
      const attesa = { valore: esito.valore };
      classiInAttesa.set(casella, attesa);
      return salvaAuto(`classe:${casella}`, async (ultima) => {
        let r = null;
        try { r = await sendToMain({ type: CLASSI_SET, classe, campo, valore: esito.valore }); } catch (err) { console.error('[manage] salvataggio classe:', err); }
        if (classiInAttesa.get(casella) === attesa) classiInAttesa.delete(casella);
        if (!r || !r.ok) {
          if (r?.error) console.error('[manage] salvataggio classe:', r.error);
          mostraClassi();
          if (ultima()) setClassiMsg(`${nome}: salvataggio fallito, la scelta NON è cambiata.`, 'err');
          return false;
        }
        if (r.letto && r.classi) classiLette = CN.regoleClassi(r.classi);
        else classiLette = CN.regoleClassi(Object.assign({}, classiLette, { [classe]: Object.assign({}, classiLette && classiLette[classe], { [campo]: esito.valore }) }));
        mostraClassi();
        if (ultima()) setClassiMsg(r.letto ? `${nome}: salvato.` : `${nome}: salvato. Il resto non l'ho potuto rileggere dal server.`, 'ok');
        return true;
      }, 'classi');
    }

    if (mgFixInstructionsSave) mgFixInstructionsSave.addEventListener('click', saveFixInstructions);
    if (mgFixInstructions) mgFixInstructions.addEventListener('input', () => setCapMsg('fixInstructions', '', null));

    // ── Modello e sforzo per fase (config/routines.roleModels, #1193) ──────────
    // Ogni tendina salva la sua sola foglia appena cambia. Stesse regole delle sessioni (manageAutomazioni.js): mai un valore
    // non letto sullo schermo, e una risposta partita prima non riscrive una scelta confermata dopo (#675).
    const ROLE_GET = (window.SN_MSG?.MSG?.AUTOMATION_ROLE_MODELS_GET) || 'automation_role_models_get';
    const ROLE_SET = (window.SN_MSG?.MSG?.AUTOMATION_ROLE_MODELS_SET) || 'automation_role_models_set';
    const RM = window.SN_ROUTINE_MODELLI;
    const roleState = {};
    const roleNoti = new Set();
    const roleFermo = {};
    const roleInAttesa = [];
    let roleTick = 0;
    let roleAccolto = 0;
    // Prima della prima risposta la pagina non sa ancora niente, e non è il caso di dire «non letto».
    let roleTentato = false;
    let roleEsito = { testo: '', kind: null };

    function buildRoleModels() {
      if (!mgRoleModels || !RM) return;
      const cella = (cls, testo) => {
        const s = document.createElement('span');
        s.className = cls;
        s.textContent = testo;
        return s;
      };
      mgRoleModels.append(...RM.CAMPI.map((c) => cella('mg-role-head', RM.NOME_CAMPO[c])));
      for (const r of RM.RUOLI) {
        mgRoleModels.append(cella('mg-role-name', r.nome));
        for (const campo of RM.CAMPI) {
          const sel = document.createElement('select');
          sel.dataset.ruolo = r.id;
          sel.dataset.campo = campo;
          sel.setAttribute('aria-label', `${RM.NOME_CAMPO[campo]}: ${r.nome}`);
          sel.append(new Option(RM.vuotoDi(r.id, campo), ''));
          for (const s of RM.SCELTE[campo]) sel.append(new Option(s.nome, s.id));
          sel.disabled = !pagina.isAdmin;
          sel.addEventListener('change', () => saveRoleModel(r.id, campo, sel.value));
          mgRoleModels.append(sel);
          // Non letto finché il server non risponde: la prima voce sarebbe già una risposta.
          sel.selectedIndex = -1;
          roleSelects.set(`${r.id}.${campo}`, sel);
        }
        // Una fase con un costo da scegliere porta la stima accanto alla scelta (#2344).
        if (RM.stimaDi(r.id, '')) {
          const s = cella('mg-role-stima', '');
          s.dataset.ruolo = r.id;
          mgRoleModels.append(s);
          roleStime.set(r.id, s);
        }
      }
      aggiornaStime();
    }

    function aggiornaStime() {
      for (const [id, s] of roleStime) {
        // Non letta, la scelta non ha ancora un costo da mostrare: sarebbe già una risposta.
        const v = roleScelta(`${id}.effort`);
        const stima = v === null ? null : RM.stimaDi(id, v, parteDellaFase(id));
        s.textContent = stima ? stima.testo : '';
        s.title = stima ? stima.perche : '';
      }
    }

    const roleScelta = (chiave) => {
      for (let i = roleInAttesa.length - 1; i >= 0; i--) if (roleInAttesa[i].chiave === chiave) return roleInAttesa[i].valore;
      return roleNoti.has(chiave) ? roleState[chiave] : null;
    };

    function mostraRoleMsg() {
      if (!mgRoleModelsMsg) return;
      const ignoti = roleTentato && [...roleSelects.keys()].some((k) => roleScelta(k) === null);
      const avvisa = ignoti && (!roleEsito.testo || roleEsito.kind === 'err');
      mgRoleModelsMsg.textContent = avvisa ? [roleEsito.testo, SESSIONS_NON_LETTO].filter(Boolean).join(' ') : roleEsito.testo;
      mgRoleModelsMsg.classList.toggle('mg-ok', !avvisa && roleEsito.kind === 'ok');
      mgRoleModelsMsg.classList.toggle('mg-err', avvisa || roleEsito.kind === 'err');
    }

    function setRoleMsg(testo, kind) {
      roleEsito = { testo: testo || '', kind: kind || null };
      mostraRoleMsg();
    }

    function reflectRoleModels() {
      for (const [chiave, sel] of roleSelects) {
        const v = roleScelta(chiave);
        for (const o of [...sel.options]) if (o.dataset.fuori && o.value !== v) o.remove();
        // Non letto: nessuna voce scelta, nemmeno «definizione dell'agente», che sarebbe già una risposta.
        if (v === null) { sel.selectedIndex = -1; continue; }
        if (![...sel.options].some((o) => o.value === v)) {
          // Scritto a mano nel documento: si mostra com'è, e non si può riscegliere.
          const o = new Option(`${v} (fuori elenco)`, v);
          o.dataset.fuori = '1';
          o.disabled = true;
          sel.append(o);
        }
        sel.value = v;
      }
      aggiornaStime();
      mostraRoleMsg();
    }

    /** Una tabella intera dal server: vale se nessuna lettura partita dopo è già sullo schermo. */
    function accogliRuoli(tabella, nato) {
      if (nato < roleAccolto) return;
      roleAccolto = nato;
      const doc = RM.leggiDoc({ [RM.CAMPO]: tabella });
      for (const r of RM.RUOLI) {
        for (const campo of RM.CAMPI) {
          const k = `${r.id}.${campo}`;
          // Confermato da una scrittura arrivata dopo la partenza di questa lettura, che può averlo letto prima.
          if ((roleFermo[k] || 0) > nato) continue;
          roleState[k] = doc[r.id][campo];
          roleNoti.add(k);
        }
      }
    }

    function loadRoleModels() {
      if (!RM) return Promise.resolve();
      const nato = ++roleTick;
      return (async () => {
        let r = null;
        try { r = await sendToMain({ type: ROLE_GET }); } catch (_) { /* come una lettura fallita */ }
        if (nato < roleAccolto) return;
        roleTentato = true;
        if (r && r.ok) {
          accogliRuoli(r.roleModels, nato);
        } else {
          // Restano note solo le foglie confermate da una scrittura arrivata dopo la partenza di questa lettura.
          for (const k of [...roleNoti]) if ((roleFermo[k] || 0) <= nato) roleNoti.delete(k);
          if (roleEsito.kind === 'ok') roleEsito = { testo: '', kind: null };
        }
        reflectRoleModels();
      })();
    }

    function saveRoleModel(ruolo, campo, valore) {
      const esito = RM.valida({ ruolo, campo, valore });
      if (!esito.ok) {
        reflectRoleModels();
        setRoleMsg(esito.testo, 'err');
        return Promise.resolve(false);
      }
      const chiave = `${ruolo}.${campo}`;
      const scelta = { chiave, valore };
      roleInAttesa.push(scelta);
      aggiornaStime();
      setRoleMsg('Salvo…', null);
      const nome = RM.nomeRuolo(ruolo);
      // Una fila sola per tutte le tendine: le risposte arrivano nell'ordine delle scelte.
      return inFila('roleModels', async () => {
        const nato = ++roleTick;
        let r = null;
        let errore = null;
        try { r = await sendToMain({ type: ROLE_SET, ruolo, campo, valore }); } catch (err) { errore = err; }
        roleInAttesa.splice(roleInAttesa.indexOf(scelta), 1);
        if (!r || !r.ok) {
          reflectRoleModels();
          setRoleMsg(`${nome}: salvataggio fallito, la scelta NON è cambiata.`, 'err');
          const motivo = errore || r?.error;
          if (motivo) console.error('[manage] salvataggio modello per fase:', motivo);
          return false;
        }
        roleState[chiave] = valore;
        roleNoti.add(chiave);
        roleFermo[chiave] = ++roleTick;
        if (r.letto && r.roleModels) accogliRuoli(r.roleModels, nato);
        reflectRoleModels();
        // «Salvato» parla di quello che si vede: non mentre un'altra scelta è ancora per strada.
        if (!roleInAttesa.length) {
          setRoleMsg(r.letto ? `${nome}: salvato.` : `${nome}: salvato. Il resto non l'ho potuto rileggere dal server.`, 'ok');
        }
        return true;
      });
    }

    buildRoleModels();
    buildClassi();

    // Timeout dei giudici. Fonte: config/supportModels (`judgeTimeoutMs`, in MS), letto dal
    // backend a ogni chiamata; la UI lavora in SECONDI (PATCH per-campo: non tocca i modelli).
    const JT_DEF = AUTOMATION.JUDGE_TIMEOUT_DEFAULT_S || 60;
    const JT_MIN = AUTOMATION.JUDGE_TIMEOUT_MIN_S || 10;
    const JT_MAX = AUTOMATION.JUDGE_TIMEOUT_MAX_S || 300;
    // I limiti del campo vengono dal registro, non dall'HTML: scritti in due posti, alzare il tetto
    // in uno solo lascia il campo a rifiutare il valore nuovo.
    if (mgJudgeTimeout) {
      mgJudgeTimeout.min = String(JT_MIN);
      mgJudgeTimeout.max = String(JT_MAX);
    }
    for (const f of Object.values(CAP_FIELDS)) {
      if (!f.input) continue;
      f.input.min = String(Number.isFinite(f.min) ? f.min : AUTOMATION.CAP_MIN);
      f.input.max = String(Number.isFinite(f.max) ? f.max : AUTOMATION.CAP_MAX);
    }
    function clampJudgeTimeoutS(n) {
      const v = Math.round(Number(n));
      if (!Number.isFinite(v)) return JT_DEF;
      return Math.min(JT_MAX, Math.max(JT_MIN, v));
    }
    function setJudgeTimeoutMsg(text, kind) {
      if (!mgJudgeTimeoutMsg) return;
      mgJudgeTimeoutMsg.textContent = text || '';
      mgJudgeTimeoutMsg.classList.toggle('mg-ok', kind === 'ok');
      mgJudgeTimeoutMsg.classList.toggle('mg-err', kind === 'err');
    }
    async function loadJudgeTimeout() {
      if (!mgJudgeTimeout) return;
      let seconds = JT_DEF;
      try {
        const r = await sendToMain({ type: 'support_models_get' });
        const ms = r && r.ok !== false && r.models ? r.models.judgeTimeoutMs : null;
        if (ms != null && Number.isFinite(Number(ms))) seconds = clampJudgeTimeoutS(Number(ms) / 1000);
      } catch (_) { /* offline → resta il default */ }
      BOZZE.mostra(mgJudgeTimeout, String(seconds));
    }
    async function saveJudgeTimeout() {
      if (!mgJudgeTimeout) return;
      const seconds = clampJudgeTimeoutS(mgJudgeTimeout.value);
      mgJudgeTimeout.value = String(seconds); // normalizza i fuori-range
      try {
        const r = await sendToMain({ type: 'support_models_update', judgeTimeoutMs: seconds * 1000 });
        if (!r || r.ok === false) { setJudgeTimeoutMsg('Salvataggio fallito.', 'err'); return; }
        const savedMs = r.models && r.models.judgeTimeoutMs;
        const salvati = savedMs != null && Number.isFinite(Number(savedMs)) ? clampJudgeTimeoutS(Number(savedMs) / 1000) : seconds;
        BOZZE.salvato(mgJudgeTimeout, String(seconds), String(salvati));
        setJudgeTimeoutMsg('Salvato.', 'ok');
      } catch (err) {
        setJudgeTimeoutMsg('Salvataggio fallito.', 'err');
        console.error('[manage] salvataggio timeout giudici fallito:', err);
      }
    }
    if (mgJudgeTimeoutSave) mgJudgeTimeoutSave.addEventListener('click', saveJudgeTimeout);
    if (mgJudgeTimeout) mgJudgeTimeout.addEventListener('input', () => setJudgeTimeoutMsg('', null));

    // Tetto di spesa e lunghezza dei giudici per i non fidati (#1515). Regole in SN_SPESA_GIUDICI, comportamento del
    // campo (Invio, uscita dal campo, «Rimetti com'era») in SN_CAMPO_NUMERO; la spesa di oggi la scrive solo il server.
    const JUDGE_BUDGET_GET = (window.SN_MSG?.MSG?.AUTOMATION_JUDGE_BUDGET_GET) || 'automation_judge_budget_get';
    const JUDGE_BUDGET_SET = (window.SN_MSG?.MSG?.AUTOMATION_JUDGE_BUDGET_SET) || 'automation_judge_budget_set';
    const SG = window.SN_SPESA_GIUDICI;
    const giudiciCampi = new Map();
    let giudiciLetto = null; // l'ultima risposta del main: { tettoUsd, maxCaratteri, settimanaUsd, spesa, oraMs }

    // Il budget della settimana (#3435): la spesa la conta il server, per posto. `costi`: { righe, conto } o { error }.
    const COSTI_GET = (window.SN_MSG?.MSG?.COSTI_MODELLI_GET) || 'costi_modelli_get';
    const budgetBlocco = document.getElementById('mgModelBudgetBlock');
    let costi = null;

    function mostraBudget() {
      if (!budgetBlocco || !SG) return;
      const riga = SG.rigaBudget(costi && costi.conto, giudiciLetto ? giudiciLetto.settimanaUsd : null);
      const previsto = document.getElementById('mgModelBudgetPrevisto');
      document.getElementById('mgModelBudgetSpeso').textContent = riga.speso;
      previsto.textContent = riga.previsto;
      previsto.classList.toggle('is-sopra', riga.sopra);
      document.getElementById('mgModelBudgetSpesa').title = [costi && costi.error, riga.dettaglio].filter(Boolean).join(' ');
    }

    async function leggiCosti() {
      let r = null;
      try { r = await sendToMain({ type: COSTI_GET }); } catch (_) { r = null; }
      // Una rilettura fallita non cancella i numeri che ci sono: dice solo che non sono freschi.
      costi = r && r.ok ? r : { ...costi, error: (r && r.error) || 'Il server non ha dato la spesa dei modelli.' };
      mostraBudget();
    }

    if (budgetBlocco && SG) {
      budgetBlocco.addEventListener('contextmenu', (e) => {
        const I = window.SN_MENU_ICONS;
        const campo = giudiciCampi.get('settimanaUsd');
        if (!campo || !I || !I.apriVoci || !pagina.isAdmin) return;
        const fabbrica = SG.REGOLE.settimana.fabbrica;
        const posti = SG.perPosto(costi && costi.righe);
        const voci = [{ label: 'Rileggi la spesa', onClick: () => { leggiCosti(); } }];
        if (giudiciLetto && giudiciLetto.settimanaUsd !== fabbrica) {
          voci.unshift({ label: `Torna a ${fabbrica} $`, onClick: () => {
            document.getElementById('mgModelBudget').value = String(fabbrica);
            campo.salvaOra({ riprendiIlFuoco: false }).catch(() => {});
          } });
        }
        const spiegazione = posti ? ['Questa settimana, posto per posto:', ...(posti.length ? posti : ['ancora nessuna spesa'])].join('\n')
          : 'La spesa posto per posto non si è potuta leggere.';
        if (I.apriVoci({ x: e.clientX, y: e.clientY, voci, elemento: budgetBlocco, spiegazione })) e.preventDefault();
      });
    }

    function mostraSpesaGiudici() {
      const box = document.getElementById('mgJudgeSpesa');
      if (!box || !SG) return;
      const r = giudiciLetto;
      const riga = SG.rigaSpesa(r ? r.spesa : null, r ? r.tettoUsd : null, (r && r.oraMs) || Date.now());
      const nota = document.getElementById('mgJudgeSpesaNota');
      const barra = document.getElementById('mgJudgeSpesaBarra');
      document.getElementById('mgJudgeSpesaTesto').textContent = riga.testo;
      box.title = riga.dettaglio;
      box.classList.toggle('is-pieno', riga.pieno);
      // Il motivo si legge senza hover quando cambia qualcosa per l'owner: tetto pieno o spesa ignota.
      nota.textContent = riga.pieno || riga.quota === null ? riga.dettaglio : '';
      nota.hidden = !nota.textContent;
      barra.hidden = riga.quota === null;
      document.getElementById('mgJudgeSpesaQuota').style.width = `${Math.round((riga.quota || 0) * 100)}%`;
    }

    async function salvaGiudici(chiave, valore) {
      const r = await sendToMain({ type: JUDGE_BUDGET_SET, [chiave]: valore });
      if (!r || r.ok === false) return { ok: false, errore: String((r && r.error) || 'il server non ha risposto').replace(/\.\s*$/, '') };
      giudiciLetto = r.letto === false ? Object.assign({}, giudiciLetto, r) : r;
      mostraSpesaGiudici();
      mostraBudget();
      return { ok: true, valore: r[chiave] };
    }

    if (SG && window.SN_CAMPO_NUMERO) {
      for (const [chiave, [input, salvaBtn, rimetti, msg]] of Object.entries(mgJudgeCampi)) {
        if (!input) continue;
        const regole = SG.REGOLE_CAMPO[Object.keys(SG.CHIAVI).find((k) => SG.CHIAVI[k] === chiave)];
        giudiciCampi.set(chiave, window.SN_CAMPO_NUMERO.collega({
          input, salvaBtn, rimetti, msg, regole, salva: (valore) => salvaGiudici(chiave, valore),
        }));
      }
    }

    async function loadJudgeBudget() {
      let r = null;
      // Non si aspetta: il conto lo fa il server, e i campi si leggono anche senza.
      if (budgetBlocco && pagina.isAdmin) leggiCosti();
      try { r = await sendToMain({ type: JUDGE_BUDGET_GET }); } catch (_) { r = null; }
      giudiciLetto = r && r.ok !== false ? r : null;
      mostraSpesaGiudici();
      mostraBudget();
      for (const [chiave, campo] of giudiciCampi) {
        // Un numero scritto e non ancora partito resta sotto le dita di chi lo scrive.
        if (!campo.stato().pulito) continue;
        if (giudiciLetto) campo.mostra(giudiciLetto[chiave], { daCapo: true });
        else campo.dillo(`Non letto: ${String((r && r.error) || 'il server non ha risposto').replace(/\.\s*$/, '')}.`, 'is-error');
      }
    }

    return {
      aggiornaSegnaposto, bloccaInutili, loadClassi, loadRoleModels, loadJudgeTimeout, loadJudgeBudget,
    };
  }

  window.SN_MANAGE_FASI = { init };
})();
