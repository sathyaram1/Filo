// Com'è andata un'azione decisa dopo il turno (dashboard-attivita.js): confermata, fallita o rifiutata, lo sanno il diario,
// l'archivio e il modello.

(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const { activityRowFor, conRiquadri } = global.SN_DASH_ATT_RIGHE;
  const { permessoDaConcedere } = global.SN_RIGHE_ATTIVITA;

  let send = null;
  let archiviaAzione = () => {};
  let proseguiQuandoLibero = () => {};
  // I bottoni a schermo e le risposte date in un'altra home (dashboard-conferme.js); i mazzi usano questo modulo senza.
  const Conferme = () => global.SN_DASH_CONFERME;

  // La stessa voce che l'archivio ha appena scritto, se c'è: il modello che riparte legge la riga della chat riaperta.
  function voceDellaConferma(a) {
    if (a && a._voce) return { ...a._voce };
    try { return global.SN_ESITO.voceArchivio(a); } catch (_) { return null; }
  }

  // L'indirizzo delle impostazioni lo sceglie il main da un elenco suo: qui passa solo la chiave.
  function bottonePermesso(a) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dash-action-btn';
    btn.textContent = 'Apri le impostazioni';
    btn.title = String(a._output.dove || a._output.frase || '');
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      await send({ type: MSG.SISTEMA_APRI_IMPOSTAZIONI, chiave: a._output.apri }).catch(() => null);
      setTimeout(() => { btn.disabled = false; }, 1500);
    });
    return btn;
  }

  // Quel che l'utente finisce col bottone (l'evento aggiunto al calendario) vale come una conferma data nel
  // popup: lo sanno il diario, l'archivio e il modello al turno dopo. Un secondo click non lo conta due volte.
  function segnaCompiuta(a, activity, esito = {}, chat = '') {
    if (!a || (a._output && a._output.fatto)) return;
    segnaConfermata(a, { ...(a._output || {}), ...esito, proposta: false, fatto: true }, activity, null, { chat });
  }

  // Cosa chiedeva la conferma, prima che il sì la tolga: riaperta, la chat dice cosa non è riuscito.
  function primaRigaConferma(a) {
    return global.SN_ESITO.rigaDellaDomanda(a && a._confirm).riga;
  }

  // Com'è andata un'azione decisa dopo il turno entra nell'archivio, nella conversazione dove è nato il bottone (#1294):
  // la cosa fatta coi numeri veri, o il perché del no.
  function archiviaEsito(a, { chat = '', fatto = '', chiesta = '', cambi = [] } = {}) {
    const E = global.SN_ESITO;
    const type = String((a && a.type) || '').toUpperCase();
    const esito = E.esitoAzione(a);
    // La stessa voce che archivia il turno (le parole del diario coi numeri, il perché di un no): una regola sola.
    const voce = E.voceArchivio(a) || { type, esito };
    // Una mossa senza effetto tiene la riga della diretta («È già nella barra dei siti»), non la domanda.
    if (voce.esito === E.FALLITO && chiesta && voce.type !== 'FERMATA' && !voce.senzaEffetto) {
      voce.riga = chiesta;
      if (a && a._rigaChiesta === chiesta && a._rigaChiestaParti) voce.parti = a._rigaChiestaParti;
      else delete voce.parti;
    }
    if (!voce.riga && fatto) voce.riga = fatto;
    // Quale domanda chiude, fra quelle aperte della risposta che l'aveva proposta.
    if (a) a._voce = { ...voce };
    if (a && a._rigaChiesta) voce.proposta = a._rigaChiesta;
    Conferme()?.rigaAccanto(a, null);
    try { archiviaAzione(type, cambi, a, { chat, voce: conNome(a, voce) }); } catch (_) {}
  }
  // La risposta porta il nome della conferma che chiude: le altre home che ne mostrano il bottone la riconoscono.
  function conNome(a, voce) {
    const alla = (a && Conferme()?.rispondo(a)) || '';
    return alla ? { ...voce, alla } : voce;
  }

  // Un bottone che ha fatto il suo lavoro (un «Annulla» premuto) torna così anche nella chat riaperta: la voce che lo
  // ridisegna prende il posto di quella di prima, riconosciuta dalla firma presa prima del clic (#1685.5).
  function firmaDelBottone(a) {
    const E = global.SN_ESITO;
    try { const v = E.voceArchivio(a); return v && v.ridisegno ? E.firmaRidisegno(v.ridisegno) : ''; } catch (_) { return ''; }
  }
  function ricordaIlBottone(a, chat, prima) {
    if (!prima) return;
    let voce = null;
    try { voce = global.SN_ESITO.voceArchivio(a); } catch (_) { voce = null; }
    if (!voce || !voce.ridisegno) return;
    try { archiviaAzione(voce.type, [], a, { chat, voce: { ...voce, alPostoDi: prima } }); } catch (_) {}
  }

  // Un no o un guasto dopo la domanda: nel diario la riga che la chat riaperta dà alla stessa voce (#2789).
  function rigaDellaRisposta(activity, a, voce) {
    if (!activity) { Conferme()?.rigaAccanto(a, voce); return; }
    let r = null;
    try { r = activity && voce ? global.SN_ESITO.rigaDellaVoce(voce) : null; } catch (_) { r = null; }
    if (r) activity.addRow(a.type, r.icona, r.testo, true, null, a, r.title || r.fumetto || '', r.parti || null);
  }

  // L'OK è arrivato ma non è successo niente: la riga «Conferma chiesta» diventa il perché, e il riassunto non la
  // conta.
  function nonRiuscita(a, r, activity, { chat = '', chiesta = '' } = {}) {
    delete a._confirm;
    a._executed = false;
    if (r && r.output) a._output = r.output;
    const row = activityRowFor(a);
    if (activity && row) activity.addRow(row.tipo || a.type, row.icona, row.text, true, row.cambi, a, '', row.parti || null);
    archiviaEsito(a, { chat, chiesta });
  }

  // Confermata e fatta: lo sanno il diario e, al turno dopo, il modello (è lo
  // stesso oggetto che sta nello storico della conversazione).
  function segnaConfermata(a, output, activity, cambi, { chat = '', fatto = '' } = {}) {
    a._confirmed = true;
    a._executed = true;
    delete a._rifiutata;
    delete a._confirm;
    delete a._domanda;
    delete a._perche;
    if (output) a._output = output;
    const ids = Array.isArray(cambi) ? cambi : [];
    if (ids.length) {
      a._cambi = ids;
      if (activity && activity.el && global.SN_DASH_CAMBI) global.SN_DASH_CAMBI.segna(activity.el, ids);
    }
    const row = activityRowFor(a);
    if (activity && row) activity.addRow(a.type, row.icona, row.text, !!row.failed, row.cambi, a, row.title || '', row.parti || null);
    // Il turno l'aveva archiviata come chiesta: adesso è successa.
    archiviaEsito(a, { chat, fatto, cambi: ids.map((c) => c.id) });
  }

  // Confermata ma non riuscita (la finestra si è chiusa, il modello non ha risposto): il diario e il bottone lo dicono.
  function segnaNonRiuscita(a, output, activity, btn, { chat = '', chiesta = '' } = {}) {
    a._output = output || {};
    a._executed = false;
    delete a._confirm;
    const row = activityRowFor(a);
    if (activity && row) activity.addRow(a.type, row.icona, row.text, true, null, a, row.title || '', row.parti || null);
    archiviaEsito(a, { chat, chiesta });
    btn.textContent = `✗ ${row ? row.text : 'Non eseguita'}`;
    if (row && row.parti) conRiquadri(btn, ['✗ ', ...row.parti]);
    if (permessoDaConcedere(a)) btn.after(bottonePermesso(a));
  }

  // Un pannello (riordino, eliminazione dall'archivio) chiuso con un no o finito male: lo sanno la conversazione del
  // bottone e il modello, come per le altre conferme (#1373). Un no non fa ripartire il lavoro; un guasto sì. Il
  // bottone resta: un nuovo tentativo prende il posto di questa voce.
  function pannelloSenzaEsito(a, chat, { no = false, motivo = '', gruppo = null, activity = null } = {}) {
    if (no) { scriviIlNo(a, chat, { gruppo, activity }); return; }
    const E = global.SN_ESITO;
    delete a._rifiutata;
    a._rispostaDopo = true;
    // La domanda è quella del popup che il main ha preparato (`_confirm`): la pagina non ha le parole delle azioni, e
    // senza la ripresa diceva il nome interno invece della domanda della conversazione salvata (#2794.1).
    let d = { riga: '', parti: null };
    try { d = E.domandaDi(a); } catch (_) { d = { riga: '', parti: null }; }
    const type = String((a && a.type) || '').toUpperCase();
    const voce = { type, esito: E.FALLITO, riga: d.riga, ...(d.parti ? { parti: d.parti } : {}), motivo: String(motivo || '').slice(0, 200), riprova: true };
    chiudiLaDomanda(a, chat, E.conBottone(voce, a), { gruppo, activity });
  }

  // Il no a una conferma, al bottone o al pannello: una strada sola, perché chat riaperta, diario e modello leggano lo
  // stesso no (#2794.2). Cambia il turno: il modello della scheda lo legge invece della domanda che aspetta (#1685.5).
  function scriviIlNo(a, chat, { gruppo = null, activity = null } = {}) {
    a._rifiutata = true;
    let no = null;
    try { no = global.SN_ESITO.voceArchivio(a); } catch (_) { no = null; }
    chiudiLaDomanda(a, chat, no, { gruppo, activity });
  }

  // Un no o un guasto dopo la domanda prende il suo posto nella conversazione del bottone e nel diario (#2789), poi
  // decide la ripresa.
  function chiudiLaDomanda(a, chat, voce, { gruppo = null, activity = null } = {}) {
    if (voce) {
      a._voce = { ...voce };
      try { archiviaAzione(String(a.type || '').toUpperCase(), [], a, { chat, voce: conNome(a, { ...voce, proposta: a._rigaChiesta || primaRigaConferma(a) }) }); } catch (_) {}
      rigaDellaRisposta(activity, a, voce);
    }
    proseguiQuandoLibero(chat, voce ? { ...voce } : null, gruppo, a);
  }

  function init(deps) {
    send = deps.send;
    if (deps.archiviaAzione) archiviaAzione = deps.archiviaAzione;
    if (deps.proseguiQuandoLibero) proseguiQuandoLibero = deps.proseguiQuandoLibero;
  }

  global.SN_DASH_ATT_ESITI = {
    init, Conferme, voceDellaConferma, bottonePermesso, segnaCompiuta, primaRigaConferma, archiviaEsito, firmaDelBottone,
    ricordaIlBottone, nonRiuscita, segnaConfermata, segnaNonRiuscita, pannelloSenzaEsito, scriviIlNo,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
