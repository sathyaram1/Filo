// Chi ha aperto una segnalazione, nella pagina Gestione: la parola dell'origine, chiave del mittente e indice per
// mittente. L'origine e l'autore li calcola shared/mittenti.js. Prove: tests/manage-origine.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      MR, FB, DOMANDE, esc, feedbackConId, trovaAtteso, opzSezioni, loadHitCap, apriFeedbackDi,
      apriDomandaDelFeedback, apriMenu, setManageMsg, ridisegnaRispettandoLaBozza,
    } = pagina;
    const M = window.SN_MITTENTI;

    const autoreTesto = (fb) => `Scritto da: ${M.autoreDi(fb)}`;
    const origineTesto = (fb) => M.etichettaOrigine(M.origineDi(fb));

    // ── Mentre si lavorava a cosa (#4395) ─────────────────────────────────────
    // `apertoDurante` lo scrive il server dal biglietto; per i residui vale `origineId`. Si dice «mentre lavorava a»,
    // mai «causato da»: chi lavora può incontrare un difetto che c'era già.
    function lavoroDi(fb) {
      const m = M.mittenteDi(fb);
      if (!m || m.classe !== 'routine') return null;
      const daOrigine = { tipo: 'feedback', id: fb.origineId };
      const suo = fb.apertoDurante;
      // Un residuo è del lavoro verificato; il numero lo porta `apertoDurante`, quando è lo stesso lavoro.
      const altrui = m.ruolo === 'residuo' && fb.origineId && !(suo && suo.id === fb.origineId);
      const d = (altrui ? daOrigine : suo) || daOrigine;
      const id = String(d.id || '');
      if (!id || id === fb._id) return null;
      if (d.tipo === 'domanda') {
        const dom = DOMANDE && DOMANDE.stato().domande.find((x) => x.id === id);
        return { domanda: true, id, nome: id, info: dom && dom.titolo ? `«${dom.titolo}»` : '', siApre: true, ruolo: m.ruolo };
      }
      const letto = trovaAtteso(id);
      const doc = letto && !letto.missing ? letto : null;
      const num = doc ? FB.formatNum(doc.seq, doc.subSeq) : String(d.num || '');
      if (!num) return null;
      const dove = doc && !MR.statusUnreadable(doc) ? MR.doveStaAtteso(doc, opzSezioni()) : '';
      const titolo = doc && (doc.name || FB.fallbackName(doc.text));
      return {
        domanda: false, id, nome: `#${num}`, siApre: !!feedbackConId(id), ruolo: m.ruolo,
        info: titolo ? `«${titolo}»${dove ? ` (${dove})` : ''}` : '',
        // Solo con la lista intera in mano: su una lettura a metà sarebbe falso.
        sparito: !doc && pagina.dataLoaded && !loadHitCap(),
      };
    }
    function primaDelLavoro(fb, l) {
      if (l.domanda) return l.ruolo === 'risposta' ? 'lavoro nato da una tua risposta alla domanda ' : `${M.autoreDi(fb)}, mentre gestiva la domanda `;
      return l.ruolo === 'residuo' ? 'residuo della verifica di ' : `${M.autoreDi(fb)}, mentre lavorava a `;
    }
    const dopoIlLavoro = (l) => (l.sparito ? ', che non c’è più' : '');

    // L'hover dell'origine: chi, mentre lavorava a cosa, e sotto cos'è quel lavoro.
    function origineHover(fb) {
      const l = lavoroDi(fb);
      if (!l) return autoreTesto(fb);
      return `Scritto da: ${primaDelLavoro(fb, l)}${l.nome}${dopoIlLavoro(l)}${l.info ? `\n${l.info}` : ''}`;
    }
    function vociLavoro(fb) {
      const l = lavoroDi(fb);
      if (!l || !l.siApre) return [];
      return [{
        testo: l.domanda ? `Apri la domanda ${l.nome}` : `Apri ${l.nome}`, titolo: l.info,
        azione: () => { if (l.domanda) apriDomandaDelFeedback(l.id, fb._id); else apriFeedbackDi(l.id, l.nome); },
      }];
    }
    // Nella testata del dettaglio: la stessa frase, col lavoro che si apre.
    function lavoroHtml(fb) {
      const l = lavoroDi(fb);
      if (!l) return '';
      const hover = l.domanda ? `Apri la domanda${l.info ? ` ${l.info}` : ''}` : `Apri${l.info ? ` ${l.info}` : ''}`;
      const nome = l.siApre
        ? `<button type="button" class="mg-dq-legame" id="mgLavoroLink" title="${esc(hover)}">${esc(l.nome)}</button>` : esc(l.nome);
      return `<span id="mgLavoro">${esc(primaDelLavoro(fb, l))}${nome}${esc(dopoIlLavoro(l))}</span> · `;
    }
    function agganciaLavoro(fb) {
      const b = document.getElementById('mgLavoroLink');
      if (!b) return;
      b.addEventListener('click', () => { const [apri] = vociLavoro(fb); if (apri) apri.azione(); });
      b.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const nome = b.textContent;
        apriMenu(e.clientX, e.clientY, [...vociLavoro(fb), {
          testo: `Copia ${nome}`, titolo: 'Il numero con cui parlarne',
          azione: () => { navigator.clipboard.writeText(nome).then(() => setManageMsg(`${nome} copiato.`, 'ok'), () => {}); },
        }]);
      });
    }

    // Nella riga della lista. Il clic è quello della riga: qui solo la parola e, passandoci sopra, l'autore.
    function parolaOrigineHtml(fb) {
      const parola = origineTesto(fb);
      const hover = origineHover(fb);
      return `<span class="mg-item-author" data-origine="${esc(M.origineDi(fb))}" title="${esc(hover)}"`
        + ` aria-label="${esc(`${parola}. ${hover}`)}">${esc(parola)}</span>`;
    }
    // Le domande arrivano per conto loro, anche a lista disegnata: il titolo entra nell'hover di chi ne nomina una.
    function aggiornaDomandeNominate() {
      const cambiato = (fb, el) => !!(fb && el && fb.apertoDurante && fb.apertoDurante.tipo === 'domanda' && el.title !== origineHover(fb));
      for (const el of document.querySelectorAll('.mg-item .mg-item-author')) {
        const fb = feedbackConId(el.closest('.mg-item').dataset.id);
        if (cambiato(fb, el)) el.outerHTML = parolaOrigineHtml(fb);
      }
      const aperto = feedbackConId(pagina.selectedId);
      if (cambiato(aperto, document.getElementById('senderLink'))) ridisegnaRispettandoLaBozza(aperto._id);
    }

    // Indice per mittente (il pannello laterale lo usa). Si rifà a ogni
    // caricamento e a ogni giro di aggiornamento.
    // Chiave del mittente = la stessa del server: chi copia il clientId dell'owner senza prova sta in un gruppo suo.
    function chiaveServerMittente(fb) {
      return (MR.effectiveClientId ? MR.effectiveClientId(fb) : String((fb && fb.clientId) || '')) || '__anon__';
    }
    // Il pannello tiene a parte anche ciò che Filo manda con la prova dell'owner, non con gli estranei dello stesso
    // nome (#953). Il prefisso è su ogni chiave: nessun clientId scelto apposta entra in quel gruppo.
    function senderKeyOf(fb) {
      return (M.filoDellOwner(fb) ? 'owner|' : 'm|') + chiaveServerMittente(fb);
    }
    function mittenteDaChiave(key) {
      const s = String(key || '');
      return s.slice(s.indexOf('|') + 1);
    }
    function reindexByClient() {
      pagina.allByClient = {};
      for (const fb of pagina.allFeedbacks) {
        const c = senderKeyOf(fb);
        if (!pagina.allByClient[c]) pagina.allByClient[c] = [];
        pagina.allByClient[c].push(fb);
      }
    }

    return {
      autoreTesto, origineTesto, parolaOrigineHtml, senderKeyOf, chiaveServerMittente, mittenteDaChiave,
      reindexByClient, origineHover, vociLavoro, lavoroHtml, agganciaLavoro, aggiornaDomandeNominate,
    };
  }

  window.SN_MANAGE_AUTORI = { init };
})();
