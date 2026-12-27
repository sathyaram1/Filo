// La frase per chi ha segnalato nella pagina Gestione: il modulo che si apre, il salvataggio che parte da solo e quello
// a mano. Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-report-usernote.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const { mgUserNote, MR, sendToMain, renderThread } = pagina;

    const mgUserNoteToggle = document.getElementById('mgUserNoteToggle');
    const mgUserNoteText   = document.getElementById('mgUserNoteText');
    const mgUserNoteBtn    = document.getElementById('mgUserNoteBtn');
    const mgUserNoteMsg    = document.getElementById('mgUserNoteMsg');

    // La casella ricorda se l'owner ci ha messo mano dopo l'ultimo invio (allora comanda lui) e
    // quale invio è l'ultimo partito: le risposte tornano in ordine diverso.
    let userNoteToccata = false;
    // Uno per feedback: due salvataggi su feedback diversi sono indipendenti, due sullo stesso
    // si scavalcano e comanda il più recente SPEDITO, non quello che risponde per ultimo.
    const userNoteInvii = new Map();
    // L'ultimo testo SPEDITO, per feedback: «è cambiato qualcosa?» fatta sul valore memorizzato
    // risponde «Nessuna modifica» a chi rimette la riga di prima, che resta ritirata.
    const userNoteSpedito = new Map();
    // Dopo una scrittura fallita non si sa cosa ci sia a destinazione: si marca IGNOTO, che non
    // combacia con niente, così il salvataggio dopo riparte.
    const FRASE_IGNOTA = Symbol('frase ignota');

    // Il modulo della frase sta chiuso finché non lo si chiede: è un testo che si scrive una
    // volta sola. Aprendolo il cursore ci finisce dentro: chi preme quel tasto vuole scrivere.
    function mostraFrase(aperta) {
      if (!mgUserNote) return;
      mgUserNote.hidden = !aperta;
      if (mgUserNoteToggle) mgUserNoteToggle.setAttribute('aria-expanded', aperta ? 'true' : 'false');
      if (aperta && mgUserNoteText) mgUserNoteText.focus();
    }
    function collassaFrase() { mostraFrase(false); }

    // Da chiusa, la sezione non direbbe che una frase c'è già: il tasto se lo tiene addosso
    // (pallino + bordo) e la mostra intera nell'hover.
    function riflettiFrase(frase) {
      if (!mgUserNoteToggle) return;
      const t = MR.tastoFrase(frase);
      mgUserNoteToggle.classList.toggle('mg-usernote-piena', t.piena);
      mgUserNoteToggle.title = t.titolo;
    }

    if (mgUserNoteToggle) {
      mgUserNoteToggle.addEventListener('click', () => {
        mostraFrase(!!(mgUserNote && mgUserNote.hidden));
      });
    }

    function setUserNoteMsg(text, kind) {
      if (!mgUserNoteMsg) return;
      mgUserNoteMsg.textContent = text || '';
      mgUserNoteMsg.className = 'mg-action-msg' + (kind ? ` mg-${kind}` : '');
      // Il salvataggio può fallire a sezione già richiusa, e un errore lì non lo legge nessuno.
      if (kind === 'err') mostraFrase(true);
    }

    // Salva SOLO la frase: non tocca la conversazione, quindi si scrive anche col report
    // illeggibile. True = a destinazione c'è quello che l'owner ha scritto; false = fallita.
    async function saveUserNote(opts) {
      const muto = !!(opts && opts.muto);
      if (!pagina.selectedId) return true;
      const id = pagina.selectedId;
      const fb = pagina.allFeedbacks.find((f) => f._id === id);
      const frase = (mgUserNoteText.value || '').trim().slice(0, 500);
      const gia = userNoteSpedito.has(id) ? userNoteSpedito.get(id) : String((fb && fb.userNote) || '');
      if (gia === frase) { if (!muto) setUserNoteMsg('Nessuna modifica', ''); return true; }

      // Da qui la casella è «partita»: se l'owner ci rimette mano, quello che scrive vince sulla
      // risposta che arriverà.
      userNoteToccata = false;
      const mio = (userNoteInvii.get(id) || 0) + 1;
      userNoteInvii.set(id, mio);
      userNoteSpedito.set(id, frase);

      mgUserNoteBtn.disabled = true;
      setUserNoteMsg('Salvataggio…', '');
      try {
        const r = await sendToMain({ type: 'feedback_update', id, userNote: frase });
        if (!r || r.ok === false) throw new Error((r && r.error) || 'aggiornamento rifiutato');
        // L'ORDINE DI QUESTE TRE GUARDIE È IL PUNTO. 1) Una risposta superata da un salvataggio più
        // recente non tocca niente, o farebbe ricomparire parole già sostituite.
        if (mio !== userNoteInvii.get(id)) return true;
        // 2) Il dato si aggiorna SEMPRE, anche se intanto l'owner è passato a un altro feedback:
        // la scrittura è riuscita davvero, e rientrando deve trovare quello che ha salvato.
        if (fb) fb.userNote = frase;
        userNoteSpedito.delete(id);
        // Un'unita del pacchetto rimasta senza frase: il prossimo salvataggio la rimanda invece di dire «Nessuna modifica».
        if (r.unite && r.unite.fallite.length) userNoteSpedito.set(id, FRASE_IGNOTA);
        // 3) La SCHERMATA si tocca solo se è ancora quella di questo feedback, o il salvataggio
        // dopo manderebbe il messaggio di uno al mittente dell'altro.
        if (pagina.selectedId !== id) return true;
        // La casella si riallinea solo se l'owner non ci ha messo mano dopo l'invio, o gli cancella
        // la correzione sotto le dita. Confrontare col testo inviato non basta: è già ridipinta.
        if (!userNoteToccata) {
          mgUserNoteText.value = frase;
          // Quello che c'è a destinazione È quello che si vede: senza, la casella resta «in bozza»
          // per sempre e ogni aggiornamento su questa segnalazione viene trattenuto.
          mgUserNoteText.dataset.saved = frase;
        }
        // Il tasto porta il segno di quello che c'è a destinazione: da chiuso è l'unico posto dove si
        // vede che una frase esiste.
        riflettiFrase(frase);
        const unite = r.unite || { aggiornate: [], fallite: [] };
        const nums = (l) => l.map((x) => (x.num ? `#${x.num}` : '')).filter(Boolean).join(', ');
        if (unite.fallite.length) setUserNoteMsg(`Salvata, ma non sulle unite ${nums(unite.fallite) || 'del pacchetto'}: riprova`, 'err');
        else setUserNoteMsg(unite.aggiornate.length ? `Salvata, anche su ${nums(unite.aggiornate.map((num) => ({ num })))}` : (frase ? 'Salvata' : 'Frase rimossa'), 'ok');
        renderThread(fb);
        return true;
      } catch (e) {
        // Superata da un invio più recente: comanda quello, ed è quello a dire se è arrivata.
        if (mio !== userNoteInvii.get(id)) return true;
        // Non è arrivato, e una precedente potrebbe esserci: da qui non sappiamo cosa ci sia. Va
        // marcato SEMPRE, anche guardando un altro feedback, o il salvataggio dopo si perde.
        userNoteSpedito.set(id, FRASE_IGNOTA);
        if (pagina.selectedId === id) setUserNoteMsg(e.message || 'Errore nel salvataggio', 'err');
        return false;
      } finally {
        mgUserNoteBtn.disabled = false;
      }
    }

    // La frase si salva da sola: mentre si scrive, dopo una pausa, e al blur. Col solo tasto,
    // ridipingere il pannello buttava via senza dirlo l'unica riga che il mittente leggerà.
    const FRASE_PAUSA_MS = 1500;
    // L'ultimo salvataggio partito, e COSA portava: chi deve sapere se la frase è
    // a destinazione (un'azione di stato, il tasto premuto un istante dopo che la
    // casella ha perso il fuoco) aspetta questo invece di spedirlo una seconda
    // volta.
    let userNoteInVolo = null;
    let userNoteInVoloTesto = null;

    function fraseInCasella() {
      return mgUserNoteText ? (mgUserNoteText.value || '').trim().slice(0, 500) : '';
    }
    // C'è qualcosa da spedire? La domanda si fa su quello che è PARTITO, non su quello che la
    // pagina ricorda: finché la risposta non torna, un ripensamento verrebbe inghiottito.
    function bozzaFrase() {
      if (!mgUserNoteText || !pagina.selectedId) return false;
      const fb = pagina.allFeedbacks.find((f) => f._id === pagina.selectedId);
      const gia = userNoteSpedito.has(pagina.selectedId)
        ? userNoteSpedito.get(pagina.selectedId)
        : String((fb && fb.userNote) || '');
      return gia !== fraseInCasella();
    }
    // Pausa, Ctrl da solo, cambio e chiusura della scheda: le uscite le ascolta la regola condivisa delle caselle.
    const caselleFrase = window.SN_CASELLE.crea();
    caselleFrase.registra('frase', () => { salvaFraseAutomatico(); });
    function annullaSalvataggioProgrammato() {
      caselleFrase.spedita('frase');
    }
    // Salva ORA, se non è già a destinazione. Ritorna la promessa dell'esito, così chi deve
    // proseguire può aspettarla.
    function salvaFraseSubito(opts) {
      annullaSalvataggioProgrammato();
      const testo = fraseInCasella();
      // Già partito con ESATTAMENTE questo testo: si aspetta quello, non se ne manda un altro.
      if (userNoteInVolo && userNoteInVoloTesto === testo) return userNoteInVolo;
      if (!bozzaFrase()) return userNoteInVolo || Promise.resolve(true);
      const mia = saveUserNote(opts);
      userNoteInVolo = mia;
      userNoteInVoloTesto = testo;
      // Solo se è ancora la mia: un salvataggio più recente ha già preso il posto.
      mia.finally(() => {
        if (userNoteInVolo === mia) { userNoteInVolo = null; userNoteInVoloTesto = null; }
      });
      return mia;
    }
    // Il salvataggio automatico tocca solo quello che l'owner ha scritto lui: senza la guardia,
    // aprire due segnalazioni di fila riscriverebbe una frase che nessuno ha toccato.
    function salvaFraseAutomatico() {
      // Una scrittura fallita lascia la frase IGNOTA: lì si riprova comunque, o «la frase è al
      // sicuro?» risponderebbe di sì su una riga mai arrivata.
      const ignota = !!pagina.selectedId && userNoteSpedito.get(pagina.selectedId) === FRASE_IGNOTA;
      if (!userNoteToccata && !ignota) return userNoteInVolo || Promise.resolve(true);
      return salvaFraseSubito({ muto: true });
    }
    // Aspetta sia il salvataggio già partito sia quello che parte adesso.
    async function fraseAlSicuro() {
      const giaPartito = userNoteInVolo;                 // preso PRIMA: salvaFraseSubito lo sostituisce
      const nuovo = salvaFraseAutomatico();
      const esiti = await Promise.all([giaPartito || true, nuovo]);
      return esiti.every(Boolean);
    }

    // Il tasto e Invio restano la strada esplicita, e rispondono sempre.
    function salvaFraseAMano() {
      annullaSalvataggioProgrammato();
      // Premuto un istante dopo la perdita di fuoco: quel salvataggio è già in volo con lo stesso
      // testo, e l'esito lo scrive lui.
      if (userNoteInVolo && userNoteInVoloTesto === fraseInCasella()) return;
      if (!bozzaFrase()) {
        // Niente da spedire perché a destinazione c'è già questa riga: è quello che l'owner vuole
        // sapere premendo il tasto.
        const testo = fraseInCasella();
        // L'esito appena scritto dal salvataggio automatico (partito lasciando la casella) dice anche le unite: resta.
        if (testo && /^Salvata/.test(mgUserNoteMsg.textContent || '') && /mg-ok/.test(mgUserNoteMsg.className)) return;
        setUserNoteMsg(testo ? 'Salvata' : 'Nessuna frase', 'ok');
        return;
      }
      salvaFraseSubito();
    }
    if (mgUserNoteBtn) mgUserNoteBtn.addEventListener('click', salvaFraseAMano);
    if (mgUserNoteText) {
      mgUserNoteText.addEventListener('input', (e) => {
        userNoteToccata = true;
        caselleFrase.cambiato('frase', e, { pausa: FRASE_PAUSA_MS });
      });
      mgUserNoteText.addEventListener('blur', () => { salvaFraseAutomatico(); });
      mgUserNoteText.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); salvaFraseAMano(); }
        // Un Esc chiude una cosa sola: senza fermarlo, chiuderebbe anche la ricerca aperta. Il blur salva.
        else if (e.key === 'Escape' && !e.isComposing) {
          e.preventDefault();
          e.stopPropagation();
          collassaFrase();
          if (mgUserNoteToggle) mgUserNoteToggle.focus();
        }
      });
    }

    return {
      mgUserNoteText, mgUserNoteBtn, mostraFrase, collassaFrase, riflettiFrase, setUserNoteMsg, salvaFraseAutomatico,
      fraseAlSicuro,
      get userNoteToccata() { return userNoteToccata; },
      set userNoteToccata(v) { userNoteToccata = v; },
    };
  }

  window.SN_MANAGE_FRASE = { init };
})();
