// Una riga che entra nella conversazione senza passare dal turno (#525): la risposta a un comando con lo slash, l'esito di
// un'azione confermata dopo. La scrive la pagina (MSG.FILO_CHAT_NOTE) o, se la pagina non c'è più, il main.
// Pattern: patterns/la-home-e-la-coda-del-filo.md.

const confermeDate = require('./confermeDate');

const errore = (error) => ({ ok: false, error });

// `sender`: la finestra di chi scrive, o solo il suo `ambito`. `daFilo`: la manda una pagina di Filo, non la cornice.
async function scrivi(msg, sender, { daFilo = true, affidaChat = () => {} } = {}) {
  const FiloChats = globalThis.SN_FILO_CHATS;
  const id = msg.id;
  const text = String(msg.text || '');
  // Un'azione confermata dopo il turno (bottone, pannello): la riga senza testo che la racconta.
  const actions = (Array.isArray(msg.actions) ? msg.actions : [])
    .filter((t) => typeof t === 'string' && /^[A-Z_]{2,40}$/.test(t)).slice(0, 20).map((type) => ({ type }));
  // Com'è andata, anche quando non è riuscita (#1294): la forma la rifà toStoredMessage.
  const esiti = (Array.isArray(msg.esiti) ? msg.esiti : []).slice(0, 20)
    .map((v) => (v && typeof v === 'object' ? globalThis.SN_ESITO.voceArchivio(v) : null)).filter(Boolean);
  if (!id || (!text.trim() && !actions.length && !esiti.length)) return errore('niente da archiviare');
  // Un OK dato dopo resta nella conversazione del bottone, ma non la fa rinascere se intanto è stata cancellata.
  if (esiti.length && !(await FiloChats.get(id))) return errore('chat inesistente');
  // La scheda che scrive questa riga sta vivendo la chat: quando sparisce, la chat è finita, come per un turno normale.
  if (sender && sender.wc) affidaChat(id, sender.wc);
  const role = msg.role === 'user' ? 'user' : 'filo';
  // L'esito di un comando lanciato a mano l'ha scritto il comando: riaperta, la chat lo tratta da letto (#810).
  // Così la frase di una carta della home che ripete un nome scelto da altri (#870).
  const ESTERNI = { comando: globalThis.SN_FILO_CONTESTO.ESTERNO_COMANDO, ...globalThis.SN_CARTE_HOME.FRASI_DI_ALTRI };
  const esterno = role === 'filo' && Object.hasOwn(ESTERNI, msg.esterno) ? ESTERNI[msg.esterno] : '';
  // I cambi di stato di un'azione confermata dopo il turno (#867): riaperta, la bolla ritrova il segno.
  const cambi = (Array.isArray(msg.cambi) ? msg.cambi : []).filter((c) => typeof c === 'string');
  // Una finestra guardata dopo l'OK (#778): ne resta il nome, che toStoredMessage accorcia.
  const guardate = role === 'filo' && actions.some((a) => a.type === 'VEDI_SCHERMO')
    ? (Array.isArray(msg.guardate) ? msg.guardate : []).filter((n) => typeof n === 'string') : [];
  // Una riga di Filo scritta dalla pagina non è passata dal giudizio dei collegamenti (#1505): riaperta, non ne ha.
  await FiloChats.append(id, {
    role, text, ...(actions.length ? { actions } : {}), ...(role === 'filo' && esiti.length ? { esiti, confermaDopo: true } : {}),
    ...(esterno ? { esterno } : {}), ...(cambi.length ? { cambi } : {}),
    ...(guardate.length ? { guardate } : {}), ...(role === 'filo' && msg.tardiva === true ? { tardiva: true } : {}),
    ...(role === 'filo' ? { senzaVerdetto: true } : {}),
  });
  // Le altre home che mostrano lo stesso bottone (#1685.2): scritta la risposta, così chi rilegge la trova.
  const risposte = role === 'filo' && daFilo ? esiti.filter((v) => v.alla) : [];
  if (risposte.length) confermeDate.annuncia(sender, { chat: id, pagina: msg.pagina, voci: risposte });
  return { ok: true };
}

// Un'azione confermata che finisce senza più nessuna home ad aspettarla (#4313): l'esito entra nella conversazione lo
// stesso, con la voce che avrebbe scritto la pagina.
async function esitoSenzaPagina(action, r, { chat, ambito }) {
  if (!chat || !r) return { ok: false };
  const alla = action._confirm && action._confirm.id;
  const { _confirm, _domanda, _perche, _rifiutata, ...a } = action;
  const fatta = r.executed === true;
  const cambi = (Array.isArray(r.cambi) ? r.cambi : []).map((c) => c && c.id).filter(Boolean);
  Object.assign(a, { _executed: fatta, ...(fatta ? { _confirmed: true } : {}), ...(r.output ? { _output: r.output } : {}) });
  const voce = globalThis.SN_ESITO.voceDellaRisposta(a, { fatto: r.fatto, chiesta: globalThis.SN_ESITO.rigaDellaDomanda(_confirm).riga });
  const guardata = fatta && a._output && typeof a._output.finestra === 'string' ? a._output.finestra : '';
  return scrivi({
    id: chat, role: 'filo', pagina: '', cambi, actions: fatta ? [voce.type] : [], ...(guardata ? { guardate: [guardata] } : {}),
    esiti: [{ ...voce, alla, ...(a._rigaChiesta ? { proposta: a._rigaChiesta } : {}) }],
  }, { ambito });
}

module.exports = { scrivi, esitoSenzaPagina };
