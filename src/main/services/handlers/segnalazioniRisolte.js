// Le segnalazioni di questa installazione che sono state chiuse, dette una volta sola alla home (#583, #678, #1338).
// Legge le schede pubbliche, mai i feedback: da qui non si apre niente che sia di altri.

require('../../../shared/feedbackThread.js');
const Disco = require('../../shim/storage');
const CHIAVI_RITIRATE = require('../chiaviRitirate');

const ANNUNCIATE_KEY = 'segnalazioniAnnunciate';

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const FB = globalThis.SN_FEEDBACK;

  async function annunciate() {
    const v = await globalThis.SN_STORAGE.getRaw(ANNUNCIATE_KEY, null);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  }
  async function segnaAnnunciate(ids) {
    if (!ids.length) return;
    await globalThis.SN_STORAGE.setRaw(ANNUNCIATE_KEY, { ...(await annunciate()), ...Object.fromEntries(ids.map((id) => [id, true])) });
  }

  // Lo stato dei crediti teneva anche quali segnalazioni erano già state annunciate: prima di buttarlo passano di qua,
  // o chi aggiorna si rivedrebbe annunciare tutto. Se qualcosa va storto le chiavi restano, e si riprova.
  let pulizia = null;
  function dopoIlVecchioMotore() {
    if (!pulizia) pulizia = Disco.runNormale(pulisci).catch((e) => { pulizia = null; throw e; });
    return pulizia;
  }
  async function pulisci() {
    const S = globalThis.SN_STORAGE;
    const vecchio = await S.getRaw('credits', null);
    if (vecchio && typeof vecchio === 'object') {
      const gia = Object.keys((vecchio.rewardedFeedback && typeof vecchio.rewardedFeedback === 'object') ? vecchio.rewardedFeedback : {});
      await segnaAnnunciate(gia);
      const avevaSegnalato = gia.length > 0
        || (Array.isArray(vecchio.rewards) && vecchio.rewards.some((r) => r && r.kind === 'feedback_sent'));
      await globalThis.SN_FEEDBACK_MINE?.inauguraSeServe(Date.now(), avevaSegnalato);
    }
    await chrome.storage.local.remove([...CHIAVI_RITIRATE]);
    const Mem = globalThis.SN_FILO_MEMORY;
    if (!Mem?.listNotifications) return;
    for (const n of (await Mem.listNotifications()) || []) {
      if (n && n.action && n.action.tipo === 'crediti-owner') await Mem.dismissNotification(n.id);
    }
  }
  setTimeout(() => { dopoIlVecchioMotore().catch((e) => console.warn('[segnalazioni] chiavi vecchie non tolte:', e?.message || e)); }, 2000).unref?.();

  // Cosa legge chi ha segnalato quando gli si dice che è risolto. La scelta — la frase in
  // chiaro sì, il report cifrato mai — sta nella logica pura, dove si può provare.
  function resolutionExplanation(f) {
    const FBT = globalThis.SN_FEEDBACK_THREAD;
    if (FBT?.explanationForReporter) return FBT.explanationForReporter(f);
    // Senza il modulo condiviso: la frase se c'è, altrimenti niente. Mai il ciphertext.
    const frase = String((f && f.userNote) || '').trim();
    if (frase) return frase;
    const raw = String((f && f.notes) || '').trim();
    return raw.startsWith('FENC') ? '' : raw;
  }

  function installata() {
    try { return require('electron').app.getVersion(); } catch (_) { return ''; }
  }

  // Le schede fra cui cercare le segnalazioni di prima del registro: tutte la prima volta, poi le cambiate da `da` più
  // le proprie già note. Troppe cambiate per una pagina sola: si rileggono tutte.
  async function schedeEredita(da, note) {
    if (da) {
      const { rows, complete } = await FB.listPublicChangedSince({ since: da, pageSize: FB.LIST_PAGE_SIZE, timeoutMs: 15000 });
      if (complete) {
        const lette = new Set(rows.map((r) => r._id));
        const mancano = note.filter((fid) => !lette.has(fid));
        return mancano.length ? rows.concat(await FB.getManyPublic(mancano, { timeoutMs: 15000 })) : rows;
      }
    }
    return FB.listAllPublic({ timeoutMs: 15000 });
  }

  on(MSG.GET_FEEDBACK_REWARDS, async () => {
    const empty = { ok: true, rewards: [] };
    try {
      // Appena aggiornato non si aspettano le quattro ore: la correzione che mancava alla versione di prima è arrivata ora.
      // Vale la versione dell'ultimo controllo: quella del riquadro delle novità resta indietro dopo un'uscita che non
      // racconta, e serve solo a chi non ha ancora un controllo con la versione scritta. Si legge per prima, perché
      // intanto il riquadro può segnarla.
      let vista = '';
      try { vista = await globalThis.SN_STORAGE.getRaw(globalThis.SN_CONST.STORAGE_KEYS.LAST_SEEN_VERSION, '') || ''; } catch (_) {}
      await dopoIlVecchioMotore();
      const id = await globalThis.SN_STORAGE?.getRaw?.('sn_feedback_client_id', null);
      if (!id || !FB) return empty;

      // #678: si chiedono le PROPRIE schede, per id, e non tutte: leggere l'intera bacheca per cercarsi dentro costava
      // una lettura per scheda esistente, a ogni scheda nuova. Così costa una lettura per propria segnalazione non
      // ancora annunciata, al massimo ogni quattro ore, salvo che l'utente abbia appena mandato o riaperto qualcosa.
      const MINE = globalThis.SN_FEEDBACK_MINE;
      if (!MINE) return empty;
      const adesso = Date.now();
      const dette = await annunciate();
      const registro = await MINE.leggi();
      const versione = installata();
      const aggiornato = !!(registro.versione || vista) && (registro.versione || vista) !== versione;

      // L'eredità: chi segnalava già prima del registro si cerca le schede una volta al giorno.
      const scansione = MINE.toccaScansione(registro, adesso);
      if (!scansione && !aggiornato && !MINE.scaduto(registro, adesso)) return empty;
      // #1338 — sono proprie anche le voci dell'elenco «Le tue segnalazioni», qualunque strada le abbia
      // mandate: dalla chat e da «Ancora rotto?» partono con un'impronta che non è quella dell'installazione.
      let dallElenco = { tutti: [], aperti: [] };
      try { dallElenco = (await globalThis.SN_SEGNALAZIONI_MIE?.numeri?.()) || dallElenco; } catch (_) {}
      const proprie = new Set(dallElenco.tutti.map(String));
      const aperte = new Set(dallElenco.aperti.map(String));
      // Le aperte entrano nel registro: così si richiedono finché l'annuncio non è fatto, anche a voce già chiusa.
      const imparati = [...aperte].filter((fid) => !registro.ids.includes(fid));
      const guardati = registro.ids.concat(imparati);
      // Una voce ancora aperta nell'elenco si chiede anche ad annuncio già fatto: il suo stato non dipende da quello.
      const daChiedere = guardati.filter((fid) => !dette[fid] || aperte.has(fid));
      if (!scansione && daChiedere.length === 0) {
        await MINE.segnaControllo(adesso, { visti: guardati, versione });
        return empty;
      }

      let lette;
      try {
        lette = scansione
          ? await schedeEredita(MINE.scansioneDa(registro), daChiedere)
          : await FB.getManyPublic(daChiedere, { timeoutMs: 15000 });
      }
      catch (e) {
        // Il registro NON si segna come controllato: una rete caduta non è una
        // risposta, e chiedere di nuovo fra poco è giusto.
        console.warn('[segnalazioni] schede dei feedback non disponibili:', e?.message || e);
        return empty;
      }

      // Dal più recente: la lettura completa arriva in ordine di identificativo, cioè a caso.
      // Si ordina una COPIA: sono le stesse righe che legge chi gestisce i feedback.
      const all = (Array.isArray(lette) ? lette.slice() : []).sort((a, b) => {
        const ta = Date.parse(a?.createdAt || '');
        const tb = Date.parse(b?.createdAt || '');
        const va = Number.isFinite(ta);
        const vb = Number.isFinite(tb);
        if (va && vb && ta !== tb) return tb - ta;
        if (va !== vb) return va ? -1 : 1;
        return String(b?._id || '').localeCompare(String(a?._id || ''));
      });

      // Hash del clientId locale, calcolato una volta per tutti i confronti.
      let localIdHash = '';
      try {
        const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
        if (H && H.hashClientId) localIdHash = await H.hashClientId(id);
      } catch (_) {}

      const rewards = [];
      const daSegnare = [];
      for (const f of all) {
        // Questa macchina non ha la chiave privata: dello stato vede solo l'enum in chiaro.
        // La regola sta in SN_FB_STATUS, accanto alla mappa che lo determina (#476).
        const FBS = globalThis.SN_FB_STATUS;
        const isResolved = FBS && FBS.isResolvedForUser
          ? FBS.isResolvedForUser(f)
          : f.statusPublic === 'closed';
        if (!f || !isResolved) continue;
        // L'impronta sulla scheda è di QUELLA scheda, non dell'installazione: chi legge la bacheca
        // non può raggruppare i fix per segnalatore, quindi si ricalcola scheda per scheda (#583).
        const matched = proprie.has(String(f._id || '')) || await (async () => {
          if (!f.clientIdTag || !localIdHash) return false;
          try {
            const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
            if (!H || !H.cardTag) return false;
            return f.clientIdTag === await H.cardTag(f._id, localIdHash);
          } catch (_) { return false; }
        })();
        if (!matched) continue; // solo i feedback DI questo install
        const fid = f._id;
        // La scansione dell'eredità è anche il momento in cui il registro
        // impara gli id di prima: dalla volta dopo bastano quelli.
        if (scansione && fid) { imparati.push(fid); guardati.push(fid); }
        if (!fid) continue;
        const giaDetta = !!dette[fid];
        if (giaDetta && !aperte.has(fid)) continue;
        const num = FB.formatNum ? FB.formatNum(f.seq, f.subSeq) : '';
        const name = String(f.name || '').slice(0, 200);
        const explanation = resolutionExplanation(f);
        const risolta = f.status === 'done' || !f.status;
        // #986, #1338 — la copia locale passa a «risolta» o «chiusa» appena la scheda lo è, annuncio o no: dopo, non torna.
        let voce = null;
        try {
          voce = await globalThis.SN_SEGNALAZIONI_MIE?.chiusa?.(fid, {
            stato: risolta ? 'risolta' : 'chiusa',
            creataIl: f.createdAt, num, titolo: name, risposta: explanation,
            versione: risolta ? f.resolvedInVersion : '',
          });
        } catch (_) {}
        if (giaDetta) continue;
        // «Provalo» vale solo su una versione che ha la correzione: fino all'aggiornamento non si annuncia (#3487).
        const MR = globalThis.SN_MANAGE_REVIEW;
        if (risolta && MR?.isShipped && !MR.isShipped(f, installata())) continue;
        daSegnare.push(fid);
        // Chiusa senza modifiche: cambia stato in «Le tue segnalazioni», col motivo, e la home non ringrazia.
        if (!risolta) continue;
        rewards.push({
          id: fid, num, name, explanation,
          daFilo: !!(voce && voce.daFilo),
          prova: globalThis.SN_PATCH_NOTES?.apriDi?.(num) || '',
        });
      }
      await segnaAnnunciate(daSegnare);
      await MINE.segnaControllo(adesso, { visti: guardati, impara: imparati, scansione, versione });
      return { ok: true, rewards };
    } catch (e) {
      console.warn('[segnalazioni] GET_FEEDBACK_REWARDS fallito:', e?.message || e);
      return empty;
    }
  });
};
