// Fusioni in attesa del via libera in Gestione (#634): le richieste lette dal main, Approva e Scarta, le orfane in
// Automazioni e le decise nel Log; il disegno è di src/shared/mergeApprovals.js. Tocca il DOM solo dentro
// init(pagina), che manage.js chiama. Prove: tests/manage-fusion*.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      mgSideBody, FB, MR, sendToMain, descriviFeedbackDi, apriFeedbackDi, updateSezioniCounts, segnaArrivi,
      ridisegnaListaPresto,
    } = pagina;

    const MERGE_APPROVALS_GET = (window.SN_MSG?.MSG?.MERGE_APPROVALS_GET) || 'merge_approvals_get';

    const MERGE_APPROVAL_APPROVE = (window.SN_MSG?.MSG?.MERGE_APPROVAL_APPROVE) || 'merge_approval_approve';
    const MERGE_APPROVAL_DISCARD = (window.SN_MSG?.MSG?.MERGE_APPROVAL_DISCARD) || 'merge_approval_discard';

    // ── Fusioni in attesa del via libera (docs/SPEC-RIDISEGNO-MAX.md §10) ─────────
    //
    // UNA FUSIONE FERMA È UNA SEGNALAZIONE COL QUADRATO ROSSO (contratto
    // 2026-09-13). Prima viveva in un riquadro suo, in cima ai Ricevuti: due
    // posti per la stessa pratica — la scheda del feedback da una parte, il ramo
    // che ne è uscito dall'altra — e nessuno dei due diceva dell'altro. Adesso
    // la richiesta si apre dal quadrato della scheda, coi tasti Approva/Scarta
    // di sempre (il disegno resta del modulo condiviso, src/shared/mergeApprovals.js).
    //
    // Restano fuori le richieste che non nascono da una segnalazione — un ramo
    // locale chiuso con `npm run finish`, che un numero non ce l'ha: non hanno
    // una scheda dove vivere, e finiscono in Automazioni con gli stessi tasti.
    // Nasconderle sarebbe un ramo fermo per sempre senza dirlo.
    //
    // Le decisioni già prese restano elencate nel Log: un'eccezione ai controlli
    // di sicurezza deve lasciare una traccia che si può guardare. In Automazioni
    // costringevano a scorrere prima delle impostazioni (#1110).
    const mgMergeApprovalsOrphans = document.getElementById('mgMergeApprovalsOrphans');
    const mgMergeApprovalsRecent = document.getElementById('mgMergeApprovalsRecent');
    const mgMergeApprovalsPreapproved = document.getElementById('mgMergeApprovalsPreapproved');
    const mgFusioniSection = document.getElementById('mgFusioniSection');
    const mgFusioniEmpty = document.getElementById('mgFusioniEmpty');

    // La colonna delle fusioni decise si mostra solo con un elenco letto davvero:
    // prima, o a lettura fallita, un «nessuna» sarebbe un dato inventato.
    function aggiornaSezioneFusioni(letto) {
      if (!mgFusioniSection) return;
      mgFusioniSection.hidden = !letto;
      if (!mgFusioniEmpty) return;
      const vuota = [mgMergeApprovalsRecent, mgMergeApprovalsPreapproved].every((el) => !el || el.hidden);
      mgFusioniEmpty.hidden = !vuota;
    }

    // Gli elenchi del server come sono arrivati: quadrati e bordi li leggono da qui, così una
    // scheda aperta ridisegna senza rileggere.
    let fusioni = { pending: [], failed: [], recent: [], preapproved: [] };
    let fusioniLette = false;
    let fusioniOk = false;      // l'ultima lettura delle fusioni è riuscita: senza, Routine non dice numeri
    // L'esito di quel tentativo, per richiesta: il riquadro in basso e la riga
    // del dettaglio sono un posto solo, e chi arriva dopo cancella chi c'era.
    const esitiTentati = new Map();
    // Al più un'approvazione in volo per richiesta: tasto, segno e segno da fuori aspettano la
    // stessa, e una card disegnata nel frattempo la mostra coi tasti spenti (#702).
    const approvazioniInVolo = new Map();
    const IN_VOLO = { kind: 'wait', text: 'Fusione già in corso: il server ci sta lavorando…' };
    function approvaUnaVolta(req, attesa) {
      const gia = approvazioniInVolo.get(req.id);
      if (gia) return gia.risposta;
      const UI = window.SN_MERGE_APPROVALS;
      const risposta = Promise.resolve()
        .then(() => sendToMain({ type: MERGE_APPROVAL_APPROVE, id: req.id }))
        .catch((e) => ({ ok: false, error: e?.message || String(e) }));
      // L'istante del sì: una card ridisegnata a metà volo conta il tempo da qui (#2250).
      const volo = { risposta, attesa, daMs: Date.now() };
      approvazioniInVolo.set(req.id, volo);
      // Registrata per prima: chi aspetta la stessa risposta trova già l'esito al suo posto.
      risposta.then((reply) => {
        approvazioniInVolo.delete(req.id);
        if (UI) esitiTentati.set(req.id, UI.outcomeMessage(reply, req));
        statoFusioniCambiato();
      });
      if (UI) UI.seguiSulPosto(document, req.id, volo);
      statoFusioniCambiato();
      return risposta;
    }

    // Dove sta una richiesta ferma, per le frasi che dicono se aspetta l'owner: in volo, già
    // decisa (fusa, scartata, sostituita) in attesa della rilettura, o ferma davvero (null).
    function statoRichiesta(req) {
      if (!req) return null;
      if (approvazioniInVolo.has(req.id)) return 'volo';
      const UI = window.SN_MERGE_APPROVALS;
      return UI && UI.richiestaChiusa(esitiTentati.get(req.id)) ? 'decisa' : null;
    }
    function opzioniLivelli(fb) {
      return { fusioni, fusioniLette: fusioniOk, dettaglioLetto: !FB.soloLista(fb), statoRichiesta };
    }
    // Una richiesta che parte, arriva o viene decisa cambia lista, quadrato in cima e testo del pannello insieme: un
    // segno rimasto indietro direbbe «bloccato» su una fusione in volo.
    function statoFusioniCambiato() {
      if (pagina.dataLoaded) ridisegnaListaPresto();
      const fb = pagina.selectedId && pagina.allFeedbacks.find((f) => f._id === pagina.selectedId);
      if (fb) pagina.LIVELLI.renderLivelliRow(fb);
      pagina.LIVELLI.aggiornaTestoQuadrato();
    }

    // `already` è l'elenco già pronto quando ad avvisare è il main: una pagina aperta deve
    // accorgersi di una richiesta nuova. Le opzioni sono del modulo condiviso: stesso esito.
    function opzioniFusioni(extra) {
      const UI = window.SN_MERGE_APPROVALS;
      return Object.assign({
        onDone: () => { setTimeout(() => loadMergeApprovals(null, { fresco: true }), 1200); },
        esitoIniziale: (req) => esitiTentati.get(req.id) || null,
        inVolo: (req) => approvazioniInVolo.get(req.id) || null,
        // L'esito resta scritto anche se la card si ridisegna appena la conferma è finita.
        onApprove: (req) => approvaUnaVolta(req, null),
        onDiscard: (req) => decidiFusione(MERGE_APPROVAL_DISCARD, req),
        onFeedback: (req) => apriFeedbackDi(req.feedbackId, UI ? UI.feedbackNum(req) : ''),
        descriviFeedback: (req) => descriviFeedbackDi(req.feedbackId, UI ? UI.feedbackNum(req) : ''),
      }, extra || {});
    }

    // Uno scarto in volo è una decisione già presa: il segno arrivato intanto non la fonde.
    const scartiInVolo = new Set();
    async function decidiFusione(type, req) {
      const UI = window.SN_MERGE_APPROVALS;
      scartiInVolo.add(req.id);
      let reply;
      try { reply = await sendToMain({ type, id: req.id }); } finally { scartiInVolo.delete(req.id); }
      if (UI) esitiTentati.set(req.id, UI.outcomeMessage(reply, req));
      statoFusioniCambiato();
      return reply;
    }

    // Il segno manda a fondere solo ciò che aspetta davvero: in volo o già decisa da qui, il
    // server la rifiuterebbe e la pagina direbbe un esito falso (#702).
    function daDecidere(req) {
      return !scartiInVolo.has(req.id) && statoRichiesta(req) !== 'decisa';
    }

    // I ridisegni automatici del pannello aspettano che una conferma a metà finisca (#550).
    function quandoPannelloLibero(fn) {
      const UI = window.SN_MERGE_APPROVALS;
      if (UI && mgSideBody) UI.quandoLibera(mgSideBody, fn);
      else fn();
    }

    // Le richieste ferme che NON hanno una scheda in questa lista. Finché i
    // feedback non sono arrivati la lista è vuota e ci finiscono tutte: meglio
    // mostrarle due volte per un istante che perderne una.
    function fusioniOrfane() {
      const ferme = (fusioni.pending || []).concat(fusioni.failed || []);
      return MR.fusioniSenzaFeedback(ferme, pagina.allFeedbacks);
    }

    function renderFusioniOrfane() {
      const UI = window.SN_MERGE_APPROVALS;
      if (!mgMergeApprovalsOrphans || !UI) return 0;
      const orfane = fusioniOrfane();
      const inAttesa = orfane.filter((r) => !r.used);
      const fallite = orfane.filter((r) => r.used);
      return UI.render(mgMergeApprovalsOrphans, opzioniFusioni({
        requests: inAttesa, failed: fallite,
      }));
    }

    // `fresco`: dopo una decisione, che cambia gli elenchi; senza, il main risponde con la copia letta da poco (#2470).
    let fusioniRiletturaTimer = null;
    async function loadMergeApprovals(already, { fresco = false, dalGiro = false } = {}) {
      const UI = window.SN_MERGE_APPROVALS;
      if (!UI) return 0;
      const spegni = () => {
        fusioni = { pending: [], failed: [], recent: [], preapproved: [] };
        fusioniOk = false;
        if (mgMergeApprovalsOrphans) {
          mgMergeApprovalsOrphans.replaceChildren();
          mgMergeApprovalsOrphans.hidden = true;
        }
        if (mgMergeApprovalsRecent) {
          mgMergeApprovalsRecent.replaceChildren();
          mgMergeApprovalsRecent.hidden = true;
        }
        if (mgMergeApprovalsPreapproved) {
          mgMergeApprovalsPreapproved.replaceChildren();
          mgMergeApprovalsPreapproved.hidden = true;
        }
        aggiornaSezioneFusioni(false);
        riflettiFusioni();
        return 0;
      };
      if (!pagina.isAdmin) return spegni();
      let r = already || null;
      try {
        if (!r) r = await sendToMain({ type: MERGE_APPROVALS_GET, ...(fresco ? { fresco: true } : {}) });
      } catch (err) {
        console.error('[manage] fusioni in attesa:', err);
        return spegni();
      }
      if (!r || r.ok === false) return spegni();
      // Un cambio di stato visto dal giro può voler dire una richiesta appena aperta dal server, che la copia del main
      // non ha ancora: la si richiede quando la copia scade.
      if (dalGiro && r.daCopia && Number(r.scadeTraMs) > 0 && !fusioniRiletturaTimer) {
        fusioniRiletturaTimer = setTimeout(() => { fusioniRiletturaTimer = null; loadMergeApprovals(); }, Number(r.scadeTraMs) + 500);
      }
      // Una richiesta nuova sposta la pratica nei Ricevuti: quello è un arrivo come un cambio di stato.
      // Non alla prima lettura, dove niente è «arrivato» mentre la pagina era aperta.
      const primaDelleFusioni = fusioniLette ? pagina.live.fotoSezioni() : null;
      fusioni = pagina.LIVE.fusioniDa(r, fusioni);
      fusioniLette = true;
      fusioniOk = true;
      if (primaDelleFusioni && pagina.dataLoaded) segnaArrivi(primaDelleFusioni, pagina.allFeedbacks);
      // Una richiesta che non c'è più non ha un esito da raccontare.
      const vive = new Set(fusioni.pending.concat(fusioni.failed).map((req) => req.id));
      for (const id of Array.from(esitiTentati.keys())) if (!vive.has(id)) esitiTentati.delete(id);
      const n = renderFusioniOrfane();
      // Una richiesta nuova deve vedersi subito, senza riaprire la pagina.
      riflettiFusioni();
      updateSezioniCounts();
      UI.renderRecent(mgMergeApprovalsRecent, { recent: r.recent || [] });
      // Le fuse senza chiedere: il controllo a posteriori del lavoro fidato e dei rami di prima. Quando il main avvisa
      // di un cambiamento manda solo l'elenco in attesa: quello che c'era resta finché non si rilegge.
      if (mgMergeApprovalsPreapproved && (Array.isArray(r.preapproved) || !already)) {
        UI.renderPreapproved(mgMergeApprovalsPreapproved, {
          preapproved: r.preapproved || [],
          preapprovedTotal: r.preapprovedTotal,
          onFeedback: (req) => apriFeedbackDi(req.feedbackId, UI.feedbackNum(req)),
          descriviFeedback: (req) => descriviFeedbackDi(req.feedbackId, UI.feedbackNum(req)),
        });
      }
      aggiornaSezioneFusioni(true);
      return n;
    }

    // Un cambiamento nelle fusioni si vede in due posti insieme: il quadrato della scheda aperta e
    // le card della lista (una fusione ferma le colora come un blocco).
    function riflettiFusioni() {
      if (pagina.selectedId && pagina.allFeedbacks.some((f) => f._id === pagina.selectedId)) {
        const fb = pagina.allFeedbacks.find((f) => f._id === pagina.selectedId);
        pagina.LIVELLI.renderLivelliRow(fb);
        ridisegnaPannelloAperto();
      }
      // Ogni apertura di Ricevuti, Automazioni e Log rilegge gli elenchi: di solito sono quelli di prima (#3413).
      const impronta = JSON.stringify([fusioni, fusioniOk]);
      if (impronta === improntaInLista) return;
      improntaInLista = impronta;
      if (pagina.dataLoaded) ridisegnaListaPresto();
    }
    let improntaInLista = '';

    // Il pannello aperto su un livello si riempie di nuovo: se era il quadrato,
    // dentro c'è una richiesta che potrebbe non esistere più, o che sta fondendo.
    function ridisegnaPannelloAperto() {
      if (!pagina.livelloAperto) return;
      quandoPannelloLibero(() => {
        const ora = pagina.selectedId && pagina.allFeedbacks.find((f) => f._id === pagina.selectedId);
        if (ora && pagina.livelloAperto) pagina.LIVELLI.openSidebarLivello(ora, pagina.livelloAperto);
      });
    }

    return {
      statoRichiesta, opzioniLivelli, opzioniFusioni, quandoPannelloLibero, fusioniOrfane, renderFusioniOrfane,
      loadMergeApprovals, ridisegnaPannelloAperto,
      get fusioni() { return fusioni; },
      get fusioniOk() { return fusioniOk; },
    };
  }

  window.SN_MANAGE_FUSIONI = { init };
})();
