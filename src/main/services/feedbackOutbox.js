// Outbox del feedback: invio "fire-and-forget" con ritentativo in background.
//
// PERCHÉ ESISTE (feedback #341)
//   Quando l'utente invia un feedback senza rete, il vecchio flusso restava
//   bloccato sul box con un errore ("Errore invio: timeout — controlla la rete")
//   e costringeva a ritentare a mano. L'attrito è negativo: alla pressione di
//   "Invia" il box deve sparire SUBITO e Filo deve farsi carico dell'invio,
//   ritentando da solo appena la connessione torna. L'utente non deve gestire
//   nulla — coerente con "il software deve poter essere usato male".
//
// COME
//   Il main tiene una piccola coda persistita (sopravvive al riavvio: un
//   feedback accodato offline e l'app chiusa parte al prossimo avvio). Ogni
//   voce viene ritentata con backoff crescente (max ~30s) finché l'invio riesce:
//   così "quando c'è connessione" significa "entro ~30s dal ritorno della rete".
//   L'invio è idempotente lato server (submissionId → dedup), quindi ritentare
//   la stessa voce non crea mai duplicati.
//
// DIPENDENZE (da globalThis, caricate prima dal loader)
//   SN_STORAGE   getRaw/setRaw per persistere la coda
//   SN_FEEDBACK  submit(payload) + fallbackName(text)
//   SN_CONST     STORAGE_KEYS.FEEDBACK_OUTBOX
//
// API
//   init({ prepare, onDone, onGiveUp, onAttesaOwner, tokenOwner, log, backoffMin, backoffMax })  — una volta all'avvio
//     onGiveUp(item, motivo) torna `false` se l'avviso non è arrivato a
//     nessuno: quella voce resta in coda finché non si riesce a dirlo.
//     tokenOwner() -> idToken admin fresco o '' (#595): chiesto a ogni
//     spedizione di una voce dell'owner, MAI salvato nella coda.
//     onAttesaOwner(item, perche) -> boolean: la voce dell'owner aspetta il suo accesso (#912: mai da anonima);
//     perche 'assente' | 'rifiutato'; `false` = non detto. Un tokenOwner che lancia è la rete: si riprova zitti.
//     onScaduta(item): la voce esce dopo MAX_AGE_MS di soli fallimenti (#986).
//   A coda piena enqueue lancia un errore con `codaPiena` e la frase per chi ha scritto.
//   enqueue(payload, { dallOwner, attendiMs }) -> { id, queued:true, tentativo? }  — accoda + prova subito (payload.name =
//     titolo già scelto); con attendiMs, `tentativo` è la Promise dell'esito del primo tentativo (vedi attendiTentativo).
//     Con `trattieni` la voce è salvata ma non parte finché non la si rilascia (la rilettura L0, #1403); il segno
//     non si salva, così la voce che un riavvio trova ancora trattenuta parte. `nuova` dice se la voce è nata adesso.
//   rilascia(id, { attendiMs }) -> { tentativo? }            — la voce trattenuta parte
//   completa(id, campi) -> Promise<boolean>                  — aggiunge campi a una voce trattenuta
//   ritira(id) -> Promise<boolean>                           — la voce trattenuta esce dalla coda senza partire
//   annulla(id) -> Promise<{ tolta, tentata }>               — chi l'ha mandata la ritira prima che parta (#1400);
//     `tentata`: un tentativo c'è stato e può essere arrivato lo stesso, quindi va ritirata anche dal server
//   ritiraAppenaPuo(feedbackId)                              — il server non ha risposto al ritiro: la coda lo riprova
//   flush() -> Promise<boolean>                             — tenta tutta la coda una volta (true se svuotata)
//   accessoCambiato()                                       — l'owner è rientrato: riprova subito tutte le voci
//   size()                                                  — voci in coda

(function (global) {
  'use strict';

  function storage() { return global.SN_STORAGE; }
  function feedback() { return global.SN_FEEDBACK; }
  function key() {
    return (global.SN_CONST && global.SN_CONST.STORAGE_KEYS
      && global.SN_CONST.STORAGE_KEYS.FEEDBACK_OUTBOX) || 'feedbackOutbox';
  }

  // Ogni voce si porta gli allegati interi, e la coda si riscrive tutta a ogni giro: piena, rifiuta la nuova mentre chi
  // l'ha scritta l'ha ancora davanti, invece di buttarne una vecchia (#4313.3).
  const MAX_ITEMS = 50;
  const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
  // L'età conta solo dopo questi tentativi falliti da quando Filo è aperto (circa quattro minuti): al primo la rete del
  // computer appena acceso può non esserci ancora.
  const TENTATIVI_PRIMA_DI_SCADERE = 10;

  let queue = [];        // mirror in memoria del persistito
  let loaded = false;
  let flushing = false;
  let ancora = false;    // chiesto un giro mentre un altro era in corso
  let timer = null;
  let auto = true;       // scheduling automatico (disattivabile nei test)
  let prepareFn = null;  // async (payload) -> name (titolo generato al momento dell'invio)
  let onDoneFn = null;   // (item, result) -> void  (es. avvisare di allegati non caricati)
  // (item, motivo) -> boolean  (#602: rinuncia definitiva, va DETTA; `false`
  // = non c'era nessuno a cui dirlo, la voce resta in coda e si riprova)
  let onGiveUpFn = null;
  let tokenOwnerFn = null;
  let onAttesaOwnerFn = null;
  let onScadutaFn = null;
  let logFn = function () { try { console.log.apply(console, ['[feedback-outbox]'].concat([].slice.call(arguments))); } catch (_) {} };
  let backoffMin = 3000;
  let backoffMax = 30000;
  let backoff = backoffMin;

  function serialize(it) {
    return {
      id: it.id, payload: it.payload, name: it.name, prepared: !!it.prepared,
      queuedAt: it.queuedAt, attempts: it.attempts || 0, dallOwner: !!it.dallOwner,
      // #602 — una voce che aspetta solo di essere ANNUNCIATA (non partirà
      // mai): si persiste come le altre, così l'avviso sopravvive a un riavvio.
      rinuncia: !!it.rinuncia, motivoRinuncia: it.motivoRinuncia || '',
      attesaAccesso: !!it.attesaAccesso, avvisatoAccesso: it.avvisatoAccesso || '',
      ...(it.ritiro ? { ritiro: it.ritiro } : {}),
    };
  }

  async function persist() {
    try { await storage()?.setRaw(key(), queue.map(serialize)); }
    catch (e) { logFn('persist fallito:', e?.message || e); }
  }

  async function load() {
    if (loaded) return;
    loaded = true;
    try {
      const raw = await storage()?.getRaw(key(), []);
      if (Array.isArray(raw)) {
        queue = raw
          .filter((x) => x && (x.payload || x.ritiro))
          .map((x) => ({
            id: x.id || `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            payload: x.payload,
            name: x.name || null,
            prepared: !!x.prepared,
            queuedAt: Number(x.queuedAt) || Date.now(),
            attempts: Number(x.attempts) || 0,
            dallOwner: !!x.dallOwner,
            rinuncia: !!x.rinuncia,
            motivoRinuncia: x.motivoRinuncia || '',
            attesaAccesso: !!x.attesaAccesso,
            avvisatoAccesso: x.avvisatoAccesso === true ? 'assente' : String(x.avvisatoAccesso || ''),
            ritiro: String(x.ritiro || ''),
          }));
      }
    } catch (e) { logFn('load fallito:', e?.message || e); }
  }

  function init(opts) {
    opts = opts || {};
    if (typeof opts.prepare === 'function') prepareFn = opts.prepare;
    if (typeof opts.onDone === 'function') onDoneFn = opts.onDone;
    if (typeof opts.onGiveUp === 'function') onGiveUpFn = opts.onGiveUp;
    if (typeof opts.tokenOwner === 'function') tokenOwnerFn = opts.tokenOwner;
    if (typeof opts.onAttesaOwner === 'function') onAttesaOwnerFn = opts.onAttesaOwner;
    if (typeof opts.onScaduta === 'function') onScadutaFn = opts.onScaduta;
    if (typeof opts.log === 'function') logFn = opts.log;
    if (Number.isFinite(opts.backoffMin)) { backoffMin = opts.backoffMin; backoff = opts.backoffMin; }
    if (Number.isFinite(opts.backoffMax)) backoffMax = opts.backoffMax;
    // Un feedback accodato offline riparte al prossimo avvio.
    load().then(() => { if (queue.length) scheduleFlush(0); }).catch(() => {});
  }

  // I contatori del servizio (#1472): rinunce e attese d'accesso per motivo, mai la voce.
  function conta(nome, ...a) {
    try { require('./contatoriServizio').misura(nome, ...a); } catch (_) {}
  }

  function scheduleFlush(delay) {
    if (!auto || timer) return;
    timer = setTimeout(() => { timer = null; flush().catch(() => {}); }, Math.max(0, delay | 0));
    if (timer && typeof timer.unref === 'function') timer.unref(); // non tenere vivo il processo
  }

  // Chi ha premuto «Invia» aspetta il primo tentativo della sua voce, così dice «inviato» solo a consegna avvenuta
  // (#1667). Esito: 'consegnato' | 'in_coda' | 'rinuncia'; allo scadere di `entroMs` è 'in_coda'.
  // Con `manutenzione` la voce aspetta il server, non la rete.
  const attese = new Map(); // id -> [risolvi]
  function rispondi(id, esito) {
    const l = attese.get(id);
    if (!l || !l.length) return false;
    attese.delete(id);
    for (const r of l) r(esito);
    return true;
  }
  function attendiTentativo(id, entroMs) {
    // Senza giri automatici (le prove) nessun tentativo è in arrivo.
    if (!auto) return Promise.resolve({ esito: 'in_coda' });
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        const l = (attese.get(id) || []).filter((r) => r !== fine);
        if (l.length) attese.set(id, l); else attese.delete(id);
        resolve({ esito: 'in_coda' });
      }, entroMs);
      if (typeof t.unref === 'function') t.unref();
      function fine(esito) { clearTimeout(t); resolve(esito); }
      attese.set(id, (attese.get(id) || []).concat(fine));
    });
  }

  async function enqueue(payload, opts) {
    await load();
    const id = (payload && payload.submissionId)
      ? String(payload.submissionId)
      : `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const dallOwner = !!(opts && opts.dallOwner);
    // Un titolo già scritto (quello che Filo propone in chat e l'utente conferma) non si rigenera.
    const titolo = payload && typeof payload.name === 'string' && payload.name.trim() ? payload.name : null;
    // Dedup su submissionId: due invii della stessa bozza non accodano due voci.
    const nuova = !queue.some((it) => it.id === id);
    const trattieni = nuova && !!(opts && opts.trattieni);
    if (nuova) {
      if (piena()) {
        conta('rinuncia', 'troppe', 1);
        throw Object.assign(new Error(`La segnalazione non è partita: ${MAX_ITEMS} stanno già aspettando la rete, e Filo non ne tiene di più. Rimandala quando torna la connessione.`), { codaPiena: true });
      }
      queue.push({ id, payload, name: titolo, prepared: !!titolo, queuedAt: Date.now(), attempts: 0, dallOwner, trattenuta: trattieni });
      await persist();
    }
    if (trattieni) return { id, queued: true, nuova, trattenuta: true };
    return { ...parti(id, opts), id, queued: true, nuova };
  }

  function parti(id, opts) {
    const entroMs = Number(opts && opts.attendiMs) || 0;
    const tentativo = entroMs > 0 ? attendiTentativo(id, entroMs) : null;
    // Un invio nuovo si prova adesso, non al giro di backoff fissato per una voce vecchia (fino a mezzo minuto).
    if (timer && !flushing) { clearTimeout(timer); timer = null; }
    scheduleFlush(0);
    return tentativo ? { tentativo } : {};
  }

  function rilascia(id, opts) {
    const it = queue.find((x) => x.id === String(id));
    if (!it) return {};
    it.trattenuta = false;
    return parti(it.id, opts);
  }

  // Campi che arrivano quando la voce è già al sicuro in coda (versione ed errori, #2117): solo su una trattenuta, che
  // non è ancora partita. → false se la voce non c'è più o è già libera.
  async function completa(id, campi) {
    await load();
    const it = queue.find((x) => x.id === String(id) && x.trattenuta);
    if (!it || !campi || typeof campi !== 'object') return false;
    Object.assign(it.payload, campi);
    await persist();
    return true;
  }

  async function ritira(id) {
    await load();
    const trovata = queue.some((it) => it.id === String(id) && it.trattenuta);
    if (!trovata) return false;
    remove(String(id));
    await persist();
    return true;
  }

  // Una voce che sta partendo adesso non si ferma a metà: si aspetta il suo tentativo, che la manda o la lascia in coda.
  async function annulla(id) {
    await load();
    const it = queue.find((x) => x.id === String(id));
    if (!it) return { tolta: false, tentata: false };
    if (it.inVolo) await it.inVolo;
    if (!queue.includes(it)) return { tolta: false, tentata: true };
    remove(it.id);
    await persist();
    rispondi(it.id, { esito: 'in_coda' });
    return { tolta: true, tentata: it.attempts > 0 };
  }

  // Un ritiro che il server non ha ancora sentito (#1742): sta in coda come una voce sua e si riprova finché risponde.
  // Senza `payload`, così una versione vecchia di Filo che rileggesse la coda la scarta invece di mandarla.
  async function ritiraAppenaPuo(feedbackId) {
    await load();
    const id = `ritiro:${feedbackId}`;
    if (!queue.some((it) => it.id === id)) queue.push({ id, ritiro: String(feedbackId), queuedAt: Date.now(), attempts: 0 });
    await persist();
    scheduleFlush(backoff);
  }

  // Ogni risposta chiude il ritiro: fatto, mai arrivata, già risolta (che la bacheca dirà da sé). Un guasto si riprova.
  async function finisciRitiro(it) {
    try {
      await global.SN_FEEDBACK_INGRESSO.ritira(it.ritiro);
      return true;
    } catch (e) {
      if (e && e.rifiutato) return true;
      it.attempts = (it.attempts || 0) + 1;
      logFn('ritiro non arrivato (riprovo):', it.ritiro, e?.message || e);
      return false;
    }
  }

  const piena = () => queue.filter((it) => !it.ritiro).length >= MAX_ITEMS;
  function remove(id) { queue =queue.filter((it) => it.id !== id); }

  // #602 — DIRLO È PARTE DEL BUTTARE VIA.
  //
  // Una segnalazione che non si può cifrare non partirà mai, e chi l'ha mandata
  // ha già letto «inviato». L'unica cosa che le resta è l'avviso: finché quello
  // non è arrivato a qualcuno, la voce NON si toglie dalla coda (che è
  // persistita, quindi regge anche un riavvio). Prima l'avviso partiva una
  // volta sola, verso chi c'era in quel momento: all'avvio, o con Filo in
  // secondo piano, non lo vedeva nessuno e la segnalazione spariva in silenzio.
  //
  // Chi riceve l'avviso risponde `false` quando non c'era nessuno a cui dirlo.
  // Tutto il resto (nessun avvisatore, un valore qualunque, un'eccezione)
  // conta come detto: una coda che non si svuota più per un avvisatore rotto
  // sarebbe un guasto peggiore di quello che cura.
  function annunciaRinuncia(it) {
    if (!onGiveUpFn) return true;
    try { return onGiveUpFn(it, it.motivoRinuncia) !== false; }
    catch (_) { return true; }
  }

  // Detto una volta per voce e per motivo; un avvisatore che risponde `false` (nessuno a cui dirlo) riprova al giro dopo.
  function attendiAccesso(it, motivo, perche) {
    if (it.attesaContata !== perche) { it.attesaContata = perche; conta('attesaAccesso', perche); }
    it.attesaAccesso = true;
    logFn('voce dell\'owner ferma finché torna il suo accesso:', it.id, motivo);
    if (it.avvisatoAccesso === perche || !onAttesaOwnerFn) return;
    let detto = true;
    try { detto = onAttesaOwnerFn(it, perche) !== false; } catch (_) { detto = true; }
    if (detto) it.avvisatoAccesso = perche;
  }

  // #912: col token rifiutato ogni giro consumava un numero del contatore comune e ricaricava gli allegati, ogni
  // mezzo minuto e per sempre. Si riprova solo quando l'owner rientra o al riavvio (il segno non si salva).
  // Chi rientra non aspetta il giro del backoff già fissato, che può cadere mezzo minuto dopo (#1212).
  function accessoCambiato() {
    for (const it of queue) it.tokenRifiutato = false;
    if (!queue.length) return;
    if (timer) { clearTimeout(timer); timer = null; }
    backoff = backoffMin;
    scheduleFlush(0);
  }

  // Tenta di inviare TUTTA la coda una volta. Ritorna true se la coda è vuota
  // dopo il tentativo. Su fallimento (offline) le voci restano in coda e, se
  // `auto`, viene pianificato un nuovo tentativo con backoff crescente.
  async function flush() {
    // Il giro in corso ha già scelto le voci e letto il token: chi arriva adesso (un invio, un rientro) ne vuole
    // un altro appena finisce, o resterebbe fermo fino al prossimo invio.
    if (flushing) { ancora = true; return queue.length === 0; }
    flushing = true;
    ancora = false;
    let anyFail = false;
    try {
      await load();
      for (const it of queue.slice()) {
        // Annullata mentre il giro era sulle altre.
        if (it.trattenuta || !queue.includes(it)) continue;
        if (it.ritiro) {
          if (await finisciRitiro(it)) remove(it.id);
          else anyFail = true;
          continue;
        }
        // Voce già rinunciata: non si tenta più di spedirla e non scade, si
        // prova solo a dirlo. Detto, esce dalla coda.
        if (it.rinuncia) {
          if (annunciaRinuncia(it)) remove(it.id);
          else anyFail = true;
          continue;
        }
        if (it.tokenRifiutato) { rispondi(it.id, { esito: 'in_coda' }); continue; }
        const fb = feedback();
        if (!fb || typeof fb.submit !== 'function') { anyFail = true; break; }
        let atterrata;
        it.inVolo = new Promise((ok) => { atterrata = ok; });
        try {
          // Titolo calcolato UNA volta all'invio e riusato dai ritentativi (offline: ripiego).
          if (!it.prepared) {
            let name = '';
            if (prepareFn) {
              try { name = await prepareFn(it.payload); }
              catch (_) { name = (fb.fallbackName && fb.fallbackName(it.payload && it.payload.text)) || ''; }
            }
            it.name = name || '';
            it.prepared = true;
          }
          const payload = it.name ? Object.assign({}, it.payload, { name: it.name }) : it.payload;
          let idToken = '';
          if (it.dallOwner) {
            try { idToken = (tokenOwnerFn && await tokenOwnerFn()) || ''; } catch (e) {
              it.attempts = (it.attempts || 0) + 1;
              anyFail = true;
              rispondi(it.id, { esito: 'in_coda' });
              logFn('token dell\'owner non ottenuto (rete, riprovo):', it.id, e?.message || e);
              continue;
            }
            if (!idToken) { attendiAccesso(it, 'nessun accesso valido', 'assente'); rispondi(it.id, { esito: 'in_coda' }); anyFail = true; continue; }
          }
          // #912: la voce dell'owner parte con la prova o non parte; da anonima diventerebbe un utente che nessuno riprende.
          const result = idToken ? await fb.submit(payload, { idToken, soloAdmin: true }) : await fb.submit(payload);
          remove(it.id);
          logFn('inviato:', it.id);
          const saltati = ((result && result.failed) || []).length;
          rispondi(it.id, { esito: 'consegnato', id: result && result.id, ...(saltati ? { saltati } : {}) });
          try { onDoneFn && onDoneFn(it, result); } catch (_) {}
          backoff = backoffMin; // successo → azzera il backoff
        } catch (e) {
          // #602 — una cifratura che non si può fare NON è la rete che manca.
          // Riprovare non cambia niente finché quella copia di Filo resta com'è,
          // e intanto chi ha mandato la segnalazione ha già letto «inviato»:
          // restava in coda un giorno intero e poi spariva senza una parola.
          // Qui si smette subito e glielo si dice. Lo stesso per un feedback rimasto vuoto per sempre (#1667) e per
          // uno che il server non accetta (#1400).
          const vuotoPerSempre = !!(e && e.vuoto && e.permanente);
          const rifiutata = !!(fb.isRifiutato && fb.isRifiutato(e));
          if ((fb.isEncryptionError && fb.isEncryptionError(e)) || vuotoPerSempre || rifiutata) {
            logFn('rinuncio, non partirà mai:', it.id, e?.message || e);
            if (rifiutata) conta('rinuncia', 'rifiutata');
            else if (!vuotoPerSempre) conta('rinuncia', 'cifratura');
            it.rinuncia = true;
            it.motivoRinuncia = e?.message || String(e);
            // Chi aspetta il primo tentativo (il riquadro) lo dice lui e lo annuncia se nessuno lo legge più: un
            // secondo avviso nella cornice ripeterebbe la stessa frase (#1681).
            if (rispondi(it.id, { esito: 'rinuncia', motivo: it.motivoRinuncia })) { remove(it.id); continue; }
            if (annunciaRinuncia(it)) remove(it.id);
            else anyFail = true; // nessuno a cui dirlo: si riprova, non si butta
            continue;
          }
          if (it.dallOwner && e && e.accessoOwner) {
            it.tokenRifiutato = true;
            attendiAccesso(it, e.message || 'token rifiutato', 'rifiutato');
            rispondi(it.id, { esito: 'in_coda' });
            continue;
          }
          it.attesaAccesso = false;
          it.attempts = (it.attempts || 0) + 1;
          it.fallitiOra = (it.fallitiOra || 0) + 1;
          rispondi(it.id, { esito: 'in_coda', ...(global.SN_MANUTENZIONE?.eManutenzione(e) ? { manutenzione: true } : {}) });
          if (it.fallitiOra >= TENTATIVI_PRIMA_DI_SCADERE && Date.now() - it.queuedAt > MAX_AGE_MS) {
            logFn('voce scaduta dopo troppi tentativi, rinuncio:', it.id);
            conta('rinuncia', 'scaduta');
            remove(it.id);
            try { onScadutaFn && onScadutaFn(it); } catch (_) {}
            continue;
          }
          anyFail = true;
          logFn('invio fallito (riprovo):', it.id, e?.message || e);
        } finally {
          it.inVolo = null;
          atterrata();
        }
      }
      await persist();
    } finally {
      flushing = false;
    }
    if (ancora && queue.length) {
      ancora = false;
      if (timer) { clearTimeout(timer); timer = null; }
      scheduleFlush(0);
    } else if (anyFail && queue.length) {
      const d = backoff;
      backoff = Math.min(backoffMax, Math.round(backoff * 1.7));
      scheduleFlush(d);
    }
    return queue.length === 0;
  }

  global.SN_FEEDBACK_OUTBOX = {
    init,
    enqueue,
    rilascia,
    completa,
    ritira,
    annulla,
    ritiraAppenaPuo,
    flush,
    accessoCambiato,
    size: () => queue.length,
    // Per i contatori (#1472): quante segnalazioni aspettano e da quanto la più vecchia, solo numeri.
    stato: () => {
      const voci = queue.filter((it) => !it.ritiro);
      const t = voci.map((it) => Number(it.queuedAt)).filter((x) => Number.isFinite(x));
      return { voci: voci.length, piuVecchiaMs: t.length ? Math.max(0, Date.now() - Math.min(...t)) : null };
    },
    // helper per i test (logica pura, nessun effetto in produzione)
    _peek: () => queue.map(serialize),
    _setAuto: (v) => { auto = !!v; if (!auto && timer) { clearTimeout(timer); timer = null; } },
    _reset: () => {
      queue = []; loaded = false; flushing = false; ancora = false; auto = true;
      prepareFn = null; onDoneFn = null; onGiveUpFn = null; tokenOwnerFn = null; onAttesaOwnerFn = null; onScadutaFn = null; backoff = backoffMin;
      if (timer) { clearTimeout(timer); timer = null; }
      for (const id of [...attese.keys()]) rispondi(id, { esito: 'in_coda' });
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
