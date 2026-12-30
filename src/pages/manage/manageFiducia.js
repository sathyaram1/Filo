// «Segna fidato» nella pagina Gestione: il tasto, il suo contrario, e le radici da cui discende la fiducia di una
// pratica. Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-fiducia-note.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      MR, TAB_LABELS, FIDUCIA_SEGNA, FB, opzSezioni, sendToMain, renderList, updateTabCounts, setManageMsg, openDetail,
      reflectManage, commentoAlSicuro,
    } = pagina;

    const mgFiduciaBtn = document.getElementById('mgFiduciaBtn');
    const mgRadici = document.getElementById('mgRadici');
    const FIDUCIA_RADICI = (window.SN_MSG?.MSG?.FIDUCIA_RADICI) || 'fiducia_radici';

    // Quello che il server ha appena scritto, detto subito dalla pagina: la rilettura porterà lo stesso. Chi aspettava
    // la fiducia per il server è ripartito nello stesso gesto, come lavoro server (#1358). Una per scheda e blocco.
    function fiduciaScritta(fb, fidato, r) {
      const esito = r || {};
      fb.fiducia = esito.fiducia === 'fidato' || esito.fiducia === 'non_fidato' ? esito.fiducia : (fidato ? 'fidato' : 'non_fidato');
      RAD.invalida();
      fb.fiduciaDa = { by: 'owner', at: Date.now() };
      if (esito.rimessoInCoda) Object.assign(fb, { status: 'todo', statusReason: '', localOnly: { by: 'owner', at: Date.now() } });
      // Dai Ricevuti fidato vuol dire in coda, nello stesso gesto (#2617, #3225).
      if (esito.inCoda) Object.assign(fb, { status: 'todo', statusReason: '' });
    }

    // ── «Segna fidato» (#1148) ────────────────────────────────────────────────
    // Al posto di «Fondi senza chiedermelo» e di «È mio»: vale PRIMA del lavoro. Lo scrive il server, mai la pagina;
    // non pulisce un ramo né le note già scritte da una sessione sporca (SPEC-DOMANDE.md §1.5).
    const TITOLO_FIDUCIA = 'L’hai letto e ti fidi: i giudici non servono più, il lavoro passa davanti a pari priorità, e un lavoro scritto solo da sessioni pulite si fonde senza chiederti il via libera.';
    const siPuoSegnare = (fb) => MR.fiduciaCheck(fb, pagina.allFeedbacks);
    const siPuoTogliere = (fb) => MR.fiduciaTogliCheck(fb, pagina.allFeedbacks);
    function titoloFiducia(fb) {
      const c = siPuoSegnare(fb);
      const dopo = MR.dopoIlSi(fb, opzSezioni());
      const attento = c.segnalato ? ` Attenzione: ${c.segnalato}, guardalo prima.` : '';
      return `${TITOLO_FIDUCIA}${attento}${dopo ? ` ${doveVa(dopo, c.segnalato)}` : ''}`;
    }
    // Il gesto promette la Fila solo dove il server ce lo mette (#3225, D-451); altrove dice cosa lo tiene fermo.
    function doveVa(dopo, segnalato) {
      if (dopo.inCoda) return `Lo mette anche nella ${TAB_LABELS.queue}.`;
      if (segnalato) return `Resta nei ${TAB_LABELS.inbox}: nella ${TAB_LABELS.queue} lo metti tu.`;
      return `Resta dov’è${dopo.resta ? `: ${dopo.resta}` : ''}.`;
    }
    // Premuto: da dove viene la fiducia, e che un clic la toglie (se si può mettere si può togliere).
    const TITOLO_TOGLI_FIDUCIA = 'Un clic la toglie: quello che nasce da qui torna a passare dai giudici, e la fusione a chiederti il via libera.';
    function titoloTogliFiducia(fb) {
      return `${MR.fiduciaText(fb)} ${TITOLO_TOGLI_FIDUCIA}`;
    }
    function reflectFiducia(fb) {
      if (!mgFiduciaBtn) return;
      const on = MR.isFidato(fb);
      const c = on ? MR.fiduciaTogliCheck(fb) : MR.fiduciaCheck(fb);
      // Dove c'è «Fidato e in coda» quel tasto è il suo «Segna fidato» (#3225): un tasto solo per lo stesso gesto.
      mgFiduciaBtn.hidden = !pagina.isAdmin || !c.ok || (!on && !!MR.fidatoEInCoda(fb, opzSezioni()));
      mgFiduciaBtn.disabled = false;
      mgFiduciaBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      mgFiduciaBtn.textContent = on ? '🤝 Fidato' : mgFiduciaBtn.dataset.larga;
      mgFiduciaBtn.title = on ? titoloTogliFiducia(fb) : titoloFiducia(fb);
      reflectRadici(fb, c.ok);
    }

    // ── Le radici della fiducia (#1918, SPEC-DOMANDE.md §1.8) ─────────────────
    // Accanto a «Segna fidato»: i testi esterni da cui discende la pratica. Il timbro va sulla radice, una volta, e il
    // server ricalcola tutto ciò che la porta. Le dice solo il server (i timbri non li legge un client).
    const radiciLette = new Map();
    const RAD = window.SN_MANAGE_RADICI;
    const etichettaRadice = (x) => RAD.etichetta(x);
    function disegnaRadici(fb, lista) {
      RAD.disegna(mgRadici, lista, (x) => timbraRadice(fb, x));
    }
    // Anche dove il tasto è «Fidato e in coda»: se il server dice di no, la radice che lo tiene non fidato si vede qui.
    async function reflectRadici(fb, siPuo = !!fb && (MR.isFidato(fb) ? MR.fiduciaTogliCheck(fb) : MR.fiduciaCheck(fb)).ok) {
      if (!mgRadici) return;
      if (!pagina.isAdmin || !fb || !mgFiduciaBtn || !siPuo) { mgRadici.hidden = true; return; }
      const id = fb._id;
      // Valgono finché non cambia la fiducia della pratica né arriva un timbro, da qui o dalle Domande.
      const gia = radiciLette.get(id);
      if (gia && gia.firma === RAD.firma(id, fb.fiducia)) { disegnaRadici(fb, gia.lista); return; }
      mgRadici.hidden = true;
      const r = await sendToMain({ type: FIDUCIA_RADICI, feedbackId: id }).catch(() => null);
      // Un server di prima non le sa dire: il cartellino non c'è, il tasto resta.
      if (!r || r.ok === false || !Array.isArray(r.radici)) return;
      radiciLette.set(id, { firma: RAD.firma(id, r.fiducia), lista: r.radici });
      if (pagina.selectedId !== id) return;
      // Un timbro dato altrove può averla resa fidata (o tolta): la pagina lo dice subito, la rilettura porterà lo stesso.
      const ora = pagina.allFeedbacks.find((f) => f._id === id) || fb;
      if (MR.isFidato(ora) !== (r.fiducia === 'fidato')) {
        ora.fiducia = r.fiducia;
        reflectFiducia(ora);
        renderList();
        updateTabCounts();
        return;
      }
      disegnaRadici(ora, r.radici);
    }
    async function timbraRadice(fb, x) {
      if (!x || x.timbrabile === false) return;
      const togli = x.timbrata === true;
      const nome = etichettaRadice(x);
      for (const b of mgRadici ? mgRadici.querySelectorAll('.mg-radice') : []) b.disabled = true;
      setManageMsg(togli ? `Tolgo il timbro a «${nome}»…` : `Timbro «${nome}»…`, '');
      try {
        const r = await sendToMain(Object.assign({ type: FIDUCIA_SEGNA, radice: x.radice }, togli ? { fidato: false } : {}));
        if (!r || r.ok === false) throw new Error((r && r.error) || 'il server non ha risposto');
        const n = Object.values(r.cambiati || {}).reduce((a, v) => a + (Number(v) || 0), 0);
        // Il ricalcolo tocca altre pratiche e domande: le radici lette prima non valgono più, e la lista si rilegge.
        RAD.invalida();
        setManageMsg(`${togli ? `Timbro tolto a «${nome}»` : `«${nome}» timbrata`}: ${n === 1 ? 'una cosa ha cambiato fiducia' : `${n} cose hanno cambiato fiducia`}.`, 'ok');
      } catch (e) {
        setManageMsg(`${togli ? 'Timbro non tolto' : 'Non timbrata'}: ${e.message || 'Errore'}`, 'err');
      } finally {
        if (pagina.selectedId === fb._id) reflectRadici(pagina.allFeedbacks.find((f) => f._id === fb._id) || fb);
      }
    }
    async function impostaFiducia(id, valore) {
      const fb = pagina.allFeedbacks.find((f) => f._id === id);
      if (!fb || !(valore ? MR.fiduciaCheck(fb) : MR.fiduciaTogliCheck(fb)).ok) return;
      const num = FB.formatNum(fb.seq, fb.subSeq);
      const chi = num ? ` (#${num})` : '';
      if (pagina.selectedId === id && mgFiduciaBtn) mgFiduciaBtn.disabled = true;
      setManageMsg(valore ? 'Lo segno fidato…' : 'Tolgo la fiducia…', '');
      try {
        if (valore && (MR.dopoIlSi(fb, opzSezioni()) || {}).inCoda) await commentoAlSicuro(id);
        const r = await sendToMain(valore ? { type: FIDUCIA_SEGNA, feedbackId: id } : { type: FIDUCIA_SEGNA, feedbackId: id, fidato: false });
        if (!r || r.ok === false) throw new Error((r && r.error) || 'il server non ha risposto');
        const ora = pagina.allFeedbacks.find((f) => f._id === id) || fb;
        const { segnalato } = MR.fiduciaCheck(ora);
        const dopo = valore ? MR.dopoIlSi(ora, opzSezioni()) : null;
        fiduciaScritta(ora, valore, r);
        if (pagina.selectedId === id) { if (r.rimessoInCoda || r.inCoda) openDetail(id, { ridisegno: true }); else reflectManage(ora); }
        renderList();
        updateTabCounts();
        // Il server può dire di no anche al sì dell'owner: una radice che nessun timbro toglie la tiene non fidata.
        if (valore && ora.fiducia !== 'fidato') {
          setManageMsg(`Resta non fidato${chi}: porta una radice che nessun timbro toglie, la vedi qui sotto.`, 'err');
          return;
        }
        setManageMsg(valore
          ? (r.rimessoInCoda ? `Da ora${chi} è fidato, ed è ripartito nella ${TAB_LABELS.queue} come lavoro server.`
            : r.inCoda ? `Da ora${chi} è fidato, ed è nella ${TAB_LABELS.queue}.`
              : `Da ora${chi} è fidato.${dopo && !dopo.inCoda ? ` ${doveVa(dopo, segnalato)}` : ''}`)
          : `Da ora${chi} non è più fidato: quello che nasce da qui passa dai giudici, e la fusione chiede il tuo sì.`, 'ok');
      } catch (e) {
        setManageMsg(`${valore ? 'Non segnato fidato' : 'Fiducia non tolta'}${chi}: ${e.message || 'Errore'}`, 'err');
      } finally {
        if (mgFiduciaBtn) mgFiduciaBtn.disabled = false;
      }
    }
    if (mgFiduciaBtn) {
      mgFiduciaBtn.addEventListener('click', () => {
        if (pagina.selectedId) impostaFiducia(pagina.selectedId, mgFiduciaBtn.getAttribute('aria-pressed') !== 'true');
      });
    }

    return { fiduciaScritta, titoloFiducia, titoloTogliFiducia, reflectFiducia, impostaFiducia };
  }

  window.SN_MANAGE_FIDUCIA = { init };
})();
