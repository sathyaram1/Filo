// Le azioni di Filo sulla memoria, sulle chat archiviate e sulle pagine del filo.
// Nata da handlers.js: esporta la tabella tipo -> funzione che eseguiAzioneFilo consulta dopo il preambolo.

const Defaults = require('../defaultsStore');
const { SN_CONST } = globalThis;
const { ACTIONS } = SN_CONST;
const FiloChats = globalThis.SN_FILO_CHATS;       // #525 — archivio delle chat con Filo
const ChatArchive = globalThis.SN_CHAT_ARCHIVE;   // #525 — titoli, tipi, ricerca (logica pura)
const FiloMem = globalThis.SN_FILO_MEMORY;
const Onboarding = globalThis.SN_ONBOARDING;
const { broadcastLiveUpdate } = require('../broadcast');
const { getEffectiveSettings, modelForAction } = require('../impostazioniEffettive');
const { paginePerChat, cambiPerChat, rilettura, espandiFilo } = require('../osservazioniPerModello');
const { memoriaPerModello } = require('../chiamateModello');
const { cancellaChatPerSempre, nascondiChat } = require('../archivioChat');
const { saveOnboarding } = require('../intervista');
const { finestreDeiModelli } = require('../turnoChat');
const { daPaginaNonDiFilo } = require('../handlers/origine');
const { apriHome } = require('../handlersComuni');
const { MSG } = globalThis.SN_MSG;
const { bersagliMostrati, perSempreDetto, testoDiAltriNelleAzioni } = require('../porteUscita');

async function azioneSalvaAppunto(action) {
  // Filo scrive l'appunto in un file dell'editor: accoda al file attivo finché l'argomento
  // resta lo stesso. Punti di ripristino prima e dopo, quindi è sempre annullabile.
  const text = action.text || action.testo;
  const topic = action.context || action.contesto || action.argomento || '';
  const forceNew = !!(action.nuovo || action.new || action.newFile || action.nuovoAppunto);
  let wrote = false;
  if (text) {
    try {
      const EF = require('../editorFiles');
      const r = await EF.writeNote({ text, topic, forceNew });
      wrote = !!(r && r.wrote);
    } catch (e) {
      console.warn('[Filo] salvataggio appunto fallito', e?.message || e);
    }
  }
  if (wrote) broadcastLiveUpdate();
  return { executed: wrote, kept: false };
}

// memoria(scrivi): qui ci si arriva solo dopo il gate sul testo esatto (#592). La riga entra subito nel suo modulo
// (`argomento`, SPEC-CONTESTO § Le memorie) e nel quaderno, dove l'utente la rilegge, la corregge e la toglie (#872).
async function azioneSalvaLezione(action, { chatId, chatNelFilo, confirmed }) {
  const l = global.SN_PREF.lezioneDaAzione(action);
  if (l.rifiuto) return { executed: false, kept: false, output: { error: l.rifiuto, rifiuto: true } };
  // Una cosa che l'utente ha tolto dalla memoria non la riscrive il modello da solo (il genere detto di passaggio, D-65):
  // torna se la rimette lui dal quaderno, se ha visto il testo e detto sì, o se la ridice nell'intervista di benvenuto.
  // La riga tolta non si ripete al modello.
  const accoglienza = !!globalThis.SN_ACTION_LEVELS.lezioneDellAccoglienza(action);
  if (l.testo && !confirmed && !accoglienza && await FiloMem.somigliaATolta(l.testo)) {
    return {
      executed: false, kept: false,
      output: { rifiuto: true, error: 'l\'utente aveva tolto dalla memoria una riga che dice questo: non la riscrivi da solo. Se è lui a chiederti di ricordarla, digli che la rimette dal quaderno delle memorie, fra le nascoste' },
    };
  }
  let fissata = false;
  let nuova = null;
  let gia = false;
  let titolo = '';
  if (l.testo) {
    try {
      let fonte = '';
      // Confermata dal riquadro, la chat arriva come `chatNelFilo`: la memoria tiene comunque il messaggio da cui è nata.
      const chat = chatId || chatNelFilo;
      try { fonte = chat ? await globalThis.SN_IL_FILO.ultimaDomanda(chat) : ''; } catch (_) {}
      const argomento = typeof action.argomento === 'string' ? action.argomento : '';
      const w = await FiloMem.scriviLezione(l.testo, { fonti: fonte ? [fonte] : [], argomento });
      if (w.riga) {
        nuova = { ts: w.riga.ts, text: w.riga.text };
        titolo = globalThis.SN_MEMORIE.eBase(w.riga.modulo) ? '' : globalThis.SN_MEMORIE.titolo(w.riga.modulo);
      }
      gia = !!w.gia;
      fissata = !!(w.scritta || w.gia);
    } catch (e) {
      console.warn('[Filo] salvataggio della memoria fallito', e?.message || e);
    }
  }
  // Partita senza il riquadro (il benvenuto, o un livello che la lascia partire), la chat la dice in una riga col suo
  // Annulla, che la riconosce da data e testo (#1297): nessuna entra senza che l'utente la veda (#592.5). Quella che
  // l'utente ha appena confermato nel riquadro ha il suo «✓ Ricordato».
  if (fissata && nuova && !confirmed) return { executed: true, kept: true, output: { ricordo: nuova, ...(titolo ? { argomento: titolo } : {}) } };
  return { executed: fissata, kept: false, ...(gia ? { output: { gia: true } } : {}) };
}

async function azioneEspandiFilo(action) {
  // SPEC-CONTESTO § Tre livelli: sotto una riga del diario, il grezzo di quelle ore. Sola lettura.
  const r = await espandiFilo(action.da, action.a);
  return r.errore
    ? { executed: false, kept: true, output: { espanso: true, error: r.errore } }
    : { executed: true, kept: true, output: { espanso: true, ...r } };
}

async function azioneLeggiEsito(action) {
  let incognito = false;
  try { incognito = !!require('../../shim/storage').inIncognito(); } catch (_) {}
  const r = require('../esitiAPagine').pagina(action.id, action.da, { incognito });
  const { ok, ...resto } = r;
  return { executed: ok, kept: true, output: { esitoLungo: String(action.id || '').trim(), ...resto, ...(ok ? {} : { error: r.motivo }) } };
}

async function azioneCercaChat(action, { chatId, nascostiDellaChat, capRilettura }) {
  // #525 — l'archivio delle chat passate, per «riprendi la discussione
  // di ieri sulla coscienza». Due passi come LEGGI_FILE: prima l'elenco
  // di cosa combacia, poi — se serve — una conversazione per intero.
  // Sola lettura.
  const query = String(action.query ?? action.testo ?? action.q ?? '').trim();
  const id = String(action.id ?? action.chatId ?? '').trim();
  try {
    if (id) {
      const chat = await FiloChats.get(id);
      if (!chat) return { executed: false, kept: true, output: { chatRead: id, found: false } };
      // Nascosta dall'utente (#1295): Filo sa che c'è e come si chiama, il testo torna solo dopo RIMETTI_CHAT.
      if (chat.nascosta) {
        return { executed: true, kept: true, output: { chatRead: id, found: true, nascosta: true, title: chat.title || ChatArchive.fallbackTitle(chat.messages) } };
      }
      // Una rilettura sta nella finestra del modello insieme al resto della richiesta (#868.7): oltre, testa, coda e
      // il resto a pezzi della stessa misura. Fuori dalla chat vale il tetto in token.
      let cap = globalThis.SN_FILO_CONTESTO.RILETTURA_MIN;
      try {
        if (typeof capRilettura === 'function') cap = await capRilettura();
        else {
          const FC = globalThis.SN_FILO_CONTESTO;
          const s = await getEffectiveSettings();
          const finestra = finestreDeiModelli.get(String(modelForAction(s, ACTIONS.FILO_CHAT) || ''));
          const t = FC.tetti(s.contestoFilo, Defaults.get().contestoFilo);
          cap = FC.capRilettura({ tetto: Math.min(t.token, finestra ?? Infinity), esito: t.esito });
        }
      } catch (_) {}
      return { executed: true, kept: true, output: rilettura(chat, { da: action.da, cap }) };
    }
    // #868 — tutto il filo: le conversazioni di ogni scheda, le pagine visitate e i cambi. Di quella di adesso solo
    // i messaggi che il modello non ha davanti: ritrovarsi come risultato quelli che ha gliel'avrebbe fatti
    // raccontare come un ricordo, ma una conversazione ripresa o lunga ha un inizio che si cerca.
    const all = await FiloChats.list();
    const altre = all.filter((c) => c && c.id !== chatId && Array.isArray(c.messages) && c.messages.length);
    const nascosti = Array.isArray(nascostiDellaChat) ? nascostiDellaChat : [];
    const corrente = chatId && nascosti.length ? all.find((c) => c && c.id === chatId) : null;
    if (corrente) altre.push({ ...corrente, messages: nascosti });
    // «Riprendi la discussione di ieri sulla coscienza» arriva qui come
    // frase, non come parola chiave: pretendere che compaiano tutte le
    // parole faceva rispondere "non c'è niente" su una chat che c'era.
    // Se la ricerca stretta non trova niente si allarga alle parole che
    // distinguono, e l'esito dice con quali ha cercato davvero.
    const { results: found, termini, allargata } = ChatArchive.searchWide(altre, query, { limit: 8 });
    // Le nascoste che combaciano: solo nome e data, così Filo può proporre di rimetterle senza leggerle.
    // Senza parole, o chiedendo proprio delle nascoste («quelle che ho tolto»), tornano tutte: si vedono tutte.
    const tutteNascoste = (await FiloChats.list({ nascoste: 'solo' })).filter((c) => c && c.id !== chatId && (c.messages || []).length);
    const combaciano = query ? ChatArchive.searchWide(tutteNascoste, query, { limit: 8 }).results : [];
    const nascosteTutte = !combaciano.length && (!query || ChatArchive.chiedeLeNascoste(query));
    const nascosteTrovate = (nascosteTutte ? tutteNascoste : combaciano)
      .map((c) => ({ id: c.id, title: c.title || ChatArchive.fallbackTitle(c.messages), date: c.closedAt || c.updatedAt || null }));
    const nessunCambio = { cambi: [], termini: [], allargata: false };
    const [pagine, cambiCercati] = query
      ? await Promise.all([paginePerChat(query).catch(() => []), cambiPerChat(query).catch(() => nessunCambio)])
      : [[], nessunCambio];
    const cambiTrovati = cambiCercati.cambi;
    const results = found.map((c) => ({
      id: c.id,
      title: c.title || ChatArchive.fallbackTitle(c.messages),
      date: c.closedAt || c.updatedAt || null,
      kind: c.kind || null,
      snippet: ChatArchive.snippetFor(c, termini),
    }));
    // Un frammento preso da un testo venuto da fuori (l'esito di un comando dato in chat, le parole scritte nell'Aiuto
    // sopra un sito) resta quella lettura; uno preso da una risposta di Filo porta la classe che lei aveva letto (#1508).
    const daFuori = [];
    let classeLetta = 1;
    found.forEach((c, i) => {
      const p = globalThis.SN_FILO_CONTESTO.provenienzaDelFrammento(c, results[i].snippet);
      daFuori.push(...p.daFuori);
      classeLetta = Math.max(classeLetta, p.classeLetta);
    });
    return {
      executed: true,
      kept: true,
      output: {
        chatSearch: query,
        cercatoCon: termini,
        allargata,
        results,
        ...(daFuori.length ? { daFuori } : {}),
        ...(classeLetta > 1 ? { classeLetta } : {}),
        ...(pagine.length ? { pagine } : {}),
        ...(cambiTrovati.length ? { cambi: cambiTrovati } : {}),
        ...(cambiTrovati.length && cambiCercati.allargata ? { cambiCercatiCon: cambiCercati.termini } : {}),
        ...(nascosteTrovate.length ? { nascoste: nascosteTrovate, ...(nascosteTutte ? { nascosteTutte: true } : {}) } : {}),
      },
    };
  } catch (e) {
    return { executed: false, kept: true, output: { chatSearch: query, results: [], error: e?.message || String(e) } };
  }
}

async function azioneCancellaArchivio(action, { confirmed, decisione, daChiedere, sospesa }) {
  // Aspetta il clic sul suo pannello: è un'attesa di conferma, e detta come «non eseguita» la chat la
  // nascondeva come fallita (#825.3). Come chiedere lo dice la risposta di SN_AUTONOMIA (#530), non il
  // pannello: `domanda` viaggia con l'azione.
  if (confirmed) return { executed: false, kept: true };
  return {
    ...(daChiedere ? sospesa() : { executed: false, kept: true }),
    domanda: decisione.digita ? 'conferma' : (daChiedere ? 'chiede' : 'si'), perche: decisione.perche,
  };
}

async function azioneCancellaPagine(action) {
  const { pagine: cancellate, schede } = await globalThis.SN_IL_FILO.cancellaPeriodo(action._periodo);
  return { executed: true, kept: false, output: { cancellate, schede } };
}

// #825.1 — la stessa porta di «Svuota la cache» in Sicurezza: cookie e accessi restano.
async function azioneSvuotaCache(action) {
  const ok = await require('../cacheSiti').svuota();
  return { executed: ok, kept: false, output: ok ? { svuotata: true } : { errore: 'la cache non si è svuotata del tutto' } };
}

async function azioneCancellaMemoria(action, { chatId, chatNelFilo } = {}) {
  // Livello 3: l'utente ha già digitato «conferma». Azzera i moduli di memoria, memorie per argomento comprese, e il
  // diario delle conversazioni. Irreversibile.
  try {
    // Per primo: ferma anche la compattazione in corso, che riscriverebbe righe e memorie dopo lo svuotamento.
    const diario = await Diario().svuota({ chat: chatId || chatNelFilo || null });
    // Lette prima di svuotare: servono a toglierle dalle copie dei turni passati (#3267).
    const cerano = [
      ...Object.values(await FiloMem.getMemory()).filter((v) => typeof v === 'string').flatMap((v) => v.split(/\r?\n/)),
      ...(await FiloMem.getFonti()).nascoste.map((n) => n.testo),
    ];
    await FiloMem.setMemory({ PROFILO: '', PREFERENZE: '' });
    // Anche le righe nascoste del quaderno: «tutto» comprende quello che l'utente aveva solo tolto (#872).
    await FiloMem.svuotaQuaderno();
    // E le interviste di benvenuto conservate: sono quello che l'utente gli ha raccontato di sé (#1297).
    if (Onboarding) await saveOnboarding(Onboarding.dimentica(await FiloMem.getOnboarding()));
    await FiloChats.dimenticaMemoria(null, { cerano, diario }).catch((e) => console.warn('[Filo] copie della memoria cancellata:', e?.message || e));
    try { globalThis.SN_CONTATORI_MAIN?.memoriaCorretta('chat', 'svuota', null); } catch (_) {}
    broadcastLiveUpdate();
    return { executed: true, kept: false };
  } catch (e) {
    console.warn('[Filo] cancella memoria fallito', e?.message || e);
    return { executed: false, kept: false };
  }
}

// Le righe del diario delle conversazioni (#1563.2), con la forma di quelle della memoria: a parole si toccano come nel
// quaderno. Si guardano solo se nella memoria non ce n'è nessuna: la riga che dura vince.
const Diario = () => require('../compattazioneFilo');
// Anche le ore dei giorni già riassunti, per toccare solo quello che la frase nomina.
async function righeDelDiario() {
  return (await Diario().aParole()).map((r) => ({ testo: r.testo, via: { diario: r.id }, giorno: r.giorno || null, ore: r.ore ?? null }));
}
const eDelDiario = (r) => !!(r && r.via && typeof r.via.diario === 'string');

// Di un giorno trovato si toccano le ore che la frase nomina, e il resto rimane. Intero se è lui la frase, o se nessuna la
// dice con quelle parole: lì `altro`, e si chiede (#1563.2). Tolte tutte, se ne va il giorno; corrette no (`uno`), il testo
// nuovo è di una sola.
function pezziDeiGiorni(trovate, frase, uno = false) {
  const sue = (id) => trovate.filter((r) => r.giorno === id).length;
  const intero = (g) => sue(g.via.diario) === 0 || (!uno && sue(g.via.diario) === g.ore);
  const giorni = new Map(trovate.filter((r) => r.ore != null && intero(r)).map((r) => [r.via.diario, r]));
  const dice = (s) => global.SN_QUADERNO.norma(globalThis.SN_FILO_COMPATTAZIONE.senzaTesta(s));
  return trovate.filter((r) => (r.ore != null ? giorni.has(r.via.diario) : !giorni.has(r.giorno)))
    .map((r) => (r.ore != null && !sue(r.via.diario) && dice(r.testo) !== dice(frase) ? { ...r, altro: true } : r));
}

// Le righe che la richiesta indica; all'OK quelle che il popup ha mostrato e ci sono ancora.
async function righeIndicate(action, { sender, confirmed, uno = false }, buona = () => true) {
  if (confirmed) {
    const visti = bersagliMostrati(sender, action);
    const testi = visti && Array.isArray(visti.righe) ? visti.righe : [];
    const trovate = (await FiloMem.linesWithText(testi)).filter(buona);
    if (trovate.length) return trovate;
    const delDiario = (await righeDelDiario()).filter((r) => testi.includes(r.testo));
    return uno ? pezziDeiGiorni(delDiario, testi[0], true) : delDiario;
  }
  const frase = action.testo ?? action.text ?? action.riga ?? '';
  const trovate = (await FiloMem.findLines(frase)).filter(buona);
  if (trovate.length) return trovate;
  return pezziDeiGiorni(FiloMem.cercaFra(await righeDelDiario(), frase), frase, uno);
}

async function azioneCorreggiMemoria(action, { rigaDaCorreggere }) {
  const delDiario = eDelDiario(rigaDaCorreggere);
  const l = global.SN_PREF.lezioneDaAzione({ testo: String(action.nuovo ?? '').replace(/\s*[\r\n]+\s*/g, ' ') },
    { cosa: 'la correzione', ...(delDiario ? { max: action._max } : {}) });
  if (l.rifiuto) return { executed: false, kept: false, output: { error: l.rifiuto, rifiuto: true } };
  if (!rigaDaCorreggere || !l.testo) {
    return { executed: false, kept: false, output: { corrette: 0, trovate: (action._righe || []).length } };
  }
  if (delDiario) {
    const testo = await Diario().correggiRiga(rigaDaCorreggere.via.diario, l.testo);
    return { executed: !!testo, kept: false, output: testo ? { corretta: testo, prima: rigaDaCorreggere.testo, ...(rigaDaCorreggere.giorno ? { pezzo: true } : {}) } : { corrette: 0, trovate: 0 } };
  }
  const com = await FiloMem.descriviRiga(rigaDaCorreggere.via);
  const ok = await FiloMem.editLine(rigaDaCorreggere.via, l.testo);
  if (ok) { try { globalThis.SN_CONTATORI_MAIN?.memoriaCorretta('chat', 'correggi', com); } catch (_) {} }
  return { executed: ok, kept: false, output: ok ? { corretta: l.testo, prima: rigaDaCorreggere.testo } : { corrette: 0, trovate: 0 } };
}

// memoria(leggi): con l'argomento il testo intero di quella memoria (nel CONTESTO c'è solo l'indice); senza, la memoria
// intera, per il modello che non ce l'ha nel CONTESTO (#2536.1, l'intervista rifatta la tiene fuori). Vuota è ''.
async function azioneLeggiMemoria(action) {
  const M = globalThis.SN_MEMORIE;
  const chiesto = typeof action.argomento === 'string' ? action.argomento.trim() : '';
  if (chiesto) {
    const mem = await FiloMem.getMemory();
    const { modulo, nuovo } = M.moduloDi(chiesto, mem);
    const righe = nuovo ? [] : String(mem[modulo] || '').split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
    if (!righe.length) {
      return { executed: true, kept: true, output: { argomento: chiesto, memoria: '', titoli: M.argomenti(mem).map((a) => a.titolo) } };
    }
    const titolo = M.eBase(modulo) ? (modulo === M.PROFILO ? 'CHI È L\'UTENTE' : 'PREFERENZE') : M.titolo(modulo);
    const testo = globalThis.SN_ESTERNO.imbusta({ tipo: 'MEMORIA_FILO', testo: `${titolo}:\n${righe.join('\n')}`, conIntestazione: true, max: SN_CONST.MEMORIA_MAX });
    return { executed: true, kept: true, output: { argomento: titolo, memoria: testo } };
  }
  const m = await memoriaPerModello({ intera: true });
  const vuota = !['profilo', 'preferenze', 'espansioni'].some((k) => String(m[k] || '').trim());
  return { executed: true, kept: true, output: { memoria: vuota ? '' : SN_CONST.memoriaImbustata(m) } };
}

async function azioneTogliChat(action) {
  if (action.per_sempre === true) {
    const via = await cancellaChatPerSempre(action.id);
    return { executed: via, kept: false, output: { cancellata: via, perSempre: true } };
  }
  const c = await nascondiChat(action.id, true);
  return { executed: !!c, kept: false, output: { nascosta: !!c } };
}

async function azioneRimettiChat(action) {
  const c = await nascondiChat(action.id, false);
  return { executed: !!c, kept: false, output: { rimessa: !!c } };
}

// #3031 — il salto di «Vai a questo punto del filo»: la home che l'ha chiesto ci va da sé; da un'altra pagina di Filo
// (l'Editor) se ne apre una nuova su quel punto, con lo stesso ?evento= del quaderno delle memorie.
const CASA = /^filo:\/\/(newtab|dashboard)\b/i;
async function azioneVaiAllaChat(action, { sender }) {
  const posto = await globalThis.SN_IL_FILO.dove(action.id);
  if (!posto || posto.tipo !== 'chat') return { executed: false, kept: false, output: { trovata: false } };
  if (posto.nascosta) return { executed: false, kept: false, output: { nascosta: true } };
  const wc = sender && sender.wc;
  if (wc && !wc.isDestroyed() && CASA.test(String(sender?.tab?.url || sender?.url || ''))) {
    wc.send('filo:broadcast', { type: MSG.FILO_VAI_A, chat: posto.chat, i: posto.i ?? null, app: !!posto.app, ts: posto.ts });
    return { executed: true, kept: false, output: { aperta: true } };
  }
  if (!apriHome(sender, { evento: posto.chat })) return { executed: false, kept: false, output: { senzaFinestra: true } };
  return { executed: true, kept: false, output: { aperta: true, homeNuova: true } };
}

async function azioneDimentica(action, { righeDaDimenticare }) {
  if (!righeDaDimenticare.length) {
    return { executed: false, kept: false, output: { dimenticate: [] } };
  }
  const tolte = [];
  const dellaMemoria = [];
  const delDiario = [];
  // Quello che se n'è andato per sempre: il testo non si ripete nell'esito.
  const vanno = [];
  const perSempre = (testo) => { dellaMemoria.push(testo); vanno.push(testo); };
  for (const r of righeDaDimenticare) {
    if (eDelDiario(r)) {
      if (!await Diario().togliRiga(r.via.diario)) continue;
      const testi = action.per_sempre === true ? await Diario().cancellaRiga(r.via.diario) : null;
      if (testi) { vanno.push(r.testo); delDiario.push(...testi); }
      tolte.push(r.testo);
      continue;
    }
    if (r.via && typeof r.via.sempreAperta === 'string') {
      if (await FiloMem.forgetLine(r.via)) { tolte.push(r.testo); perSempre(r.testo); }
      continue;
    }
    const com = await FiloMem.descriviRiga(r.via);
    const id = await FiloMem.hideLine(r.via);
    if (!id) continue;
    try { globalThis.SN_CONTATORI_MAIN?.memoriaCorretta('chat', 'togli', com); } catch (_) {}
    if (action.per_sempre === true && await FiloMem.forgetHiddenForever(id)) perSempre(r.testo);
    tolte.push(r.testo);
  }
  await FiloChats.dimenticaMemoria(dellaMemoria, { diario: delDiario })
    .catch((e) => console.warn('[Filo] copie della memoria dimenticata:', e?.message || e));
  // Il testo cancellato per sempre non entra nell'esito: da lì tornerebbe al modello e in Cronologia AI (#1872).
  const restano = tolte.filter((t) => !vanno.includes(t));
  return {
    executed: tolte.length > 0, kept: false,
    output: { dimenticate: restano, ...(vanno.length ? { cancellate: vanno.length } : {}), perSempre: action.per_sempre === true },
  };
}

// ── Preparazioni (tabellaAzioni.js): ciò che il main scrive sull'azione prima che parta, mai l'LLM ──────────

// #1297 — quello che Filo impara su chi è l'utente nel benvenuto segue la regola dello stile (#592.2). Fuori dal
// benvenuto una riga che l'utente ha tolto non torna a chiedergli il sì: si respinge prima del riquadro (D-65, #1565).
async function preparaSalvaLezione(action, { accoglienza, confirmed, assistente, contesto }) {
  delete action._accoglienza;
  delete action._tolta;
  if (confirmed) return;
  if (accoglienza && !assistente && !testoDiAltriNelleAzioni(contesto)) { action._accoglienza = true; return; }
  try {
    const l = global.SN_PREF.lezioneDaAzione(action);
    if (l.testo && !l.rifiuto && await FiloMem.somigliaATolta(l.testo)) action._tolta = true;
  } catch (_) { /* senza risposta chiede, col riquadro */ }
}

// Le righe della memoria non arrivano a una pagina visitata: né nel popup che le mostra né lette dal modello.
function memoriaNegataAlSito(sender) {
  if (!daPaginaNonDiFilo(sender)) return null;
  return { executed: false, kept: false, rejected: true, error: 'la memoria si tocca solo dalle pagine di Filo' };
}

// DIMENTICA: le righe che la frase indica le trova il main, prima del gate,
// così il popup mostra quelle che se ne andranno (#592).
async function preparaDimentica(action, { sender, confirmed, perEsecuzione }) {
  const negata = memoriaNegataAlSito(sender);
  if (negata) return negata;
  let righeDaDimenticare = [];
  try { righeDaDimenticare = await righeIndicate(action, { sender, confirmed }); } catch (_) {}
  action._righe = righeDaDimenticare.map((r) => r.testo);
  delete action._larga;
  // Una parola comune prende più righe del diario, e un giorno dice anche altro: l'utente vede cosa se ne va, e decide.
  if (righeDaDimenticare.some((r) => r.altro)) action._larga = 'altro';
  else if (righeDaDimenticare.length > 1 && righeDaDimenticare.every(eDelDiario)) action._larga = 'piu';
  action.per_sempre = perSempreDetto(action.per_sempre);
  perEsecuzione.righeDaDimenticare = righeDaDimenticare;
  return null;
}

// CORREGGI_MEMORIA (#872): la riga la trova il main come per DIMENTICA, e all'OK vale quella che il popup ha mostrato.
async function preparaCorreggiMemoria(action, { sender, confirmed, perEsecuzione }) {
  const negata = memoriaNegataAlSito(sender);
  if (negata) return negata;
  let trovate = [];
  try {
    trovate = await righeIndicate(action, { sender, confirmed, uno: true }, (r) => r.via && typeof r.via.sempreAperta !== 'string');
    // Il testo nuovo comincia col giorno («24/12: …»): è la riga del giorno riscritta, e in un'ora sola direbbe tutto due volte.
    if (trovate.length === 1 && trovate[0].giorno) {
      const g = (await righeDelDiario()).find((r) => r.via.diario === trovate[0].giorno);
      const testa = g.testo.slice(0, g.testo.length - globalThis.SN_FILO_COMPATTAZIONE.senzaTesta(g.testo).length).trim();
      if (testa && String(action.nuovo ?? '').trim().startsWith(`${testa} `)) trovate = [g];
    }
  } catch (_) {}
  action._righe = trovate.map((r) => r.testo);
  const una = trovate.length === 1 ? trovate[0] : null;
  delete action._max;
  delete action._giorno;
  // Un giorno che dice anche altro non si sostituisce con un pezzo, e le ore sotto un giorno il modello non le ha davanti:
  // gli si danno le righe, e richiama con quella intera.
  if ((una && una.altro) || (trovate.length > 1 && trovate.every(eDelDiario))) {
    return { executed: false, kept: false, output: { corrette: 0, trovate: trovate.length, righe: action._righe } };
  }
  if (eDelDiario(una)) {
    action._max = globalThis.SN_FILO_COMPATTAZIONE.RIGA_MAX;
    if (una.ore != null) action._giorno = true;
  }
  perEsecuzione.rigaDaCorreggere = una;
  return null;
}

// #1295 — la conversazione la trova il main (l'id detto, o quella di adesso), prima del gate: il popup dice quale.
async function preparaChat(action, { sender, chatId, type }) {
  if (daPaginaNonDiFilo(sender)) {
    return { executed: false, kept: false, rejected: true, error: 'le conversazioni si toccano solo dalle pagine di Filo' };
  }
  const detto = String(action.id ?? action.chatId ?? '').trim();
  const id = detto || (type === 'TOGLI_CHAT' ? String(chatId || '') : '');
  let chat = null;
  try { chat = id ? await FiloChats.get(id) : null; } catch (_) { chat = null; }
  if (!chat || (type === 'RIMETTI_CHAT' && !chat.nascosta)) {
    return { executed: false, kept: false, output: { trovata: false, ...(chat ? { giaInVista: true } : {}) } };
  }
  action.id = chat.id;
  action._titolo = chat.title || ChatArchive.fallbackTitle(chat.messages);
  action._corrente = !!chatId && chat.id === chatId;
  // Il riquadro dice dove resta la conversazione di un'altra app (#1711.1).
  action._app = globalThis.SN_FILO_APP.eApp(chat.app) ? chat.app : '';
  if (type === 'TOGLI_CHAT') action.per_sempre = perSempreDetto(action.per_sempre);
  return null;
}

// CANCELLA_PAGINE (#866): periodo e numero di pagine li calcola il main, così il popup dice il conto vero.
async function preparaCancellaPagine(action) {
  const sito = globalThis.SN_FILO_EVENTI.normaSito(action.sito ?? action.dominio ?? action.site ?? '');
  // Un sito senza periodo («cancella le pagine di YouTube») vuol dire tutte le sue pagine.
  const limiti = { ore: action.ore, giorni: action.giorni, da: action.da, a: action.a };
  const senzaLimiti = Object.values(limiti).every((v) => v == null || v === '');
  const nome = action.periodo || (sito && senzaLimiti ? 'tutto' : 'ultima_ora');
  action._periodo = globalThis.SN_FILO_EVENTI.periodo(nome, limiti);
  if (!action._periodo) {
    return { executed: false, kept: false, output: { errore: 'periodo non capito: usa ultima_ora, oggi, ieri, tutto, oppure ore, giorni, o da/a (istanti ISO o giorni AAAA-MM-GG)' } };
  }
  if (sito) { action._periodo.sito = sito; action._sito = sito; action._nomePeriodo = nome; }
  try { ({ pagine: action._n, schede: action._schede } = await globalThis.SN_IL_FILO.contaPeriodo(action._periodo)); } catch (_) {}
  return null;
}

const PRIMA_DELL_USCITA = {
  SALVA_LEZIONE: preparaSalvaLezione,
};

const PREPARA = {
  DIMENTICA: preparaDimentica,
  CORREGGI_MEMORIA: preparaCorreggiMemoria,
  LEGGI_MEMORIA: (action, { sender }) => memoriaNegataAlSito(sender),
  TOGLI_CHAT: preparaChat,
  RIMETTI_CHAT: preparaChat,
  VAI_ALLA_CHAT: preparaChat,
  CANCELLA_PAGINE: preparaCancellaPagine,
};

module.exports = {
  SALVA_APPUNTO: azioneSalvaAppunto,
  SALVA_LEZIONE: azioneSalvaLezione,
  ESPANDI_FILO: azioneEspandiFilo,
  LEGGI_ESITO: azioneLeggiEsito,
  CERCA_CHAT: azioneCercaChat,
  CANCELLA_ARCHIVIO: azioneCancellaArchivio,
  CANCELLA_PAGINE: azioneCancellaPagine,
  SVUOTA_CACHE: azioneSvuotaCache,
  CANCELLA_MEMORIA: azioneCancellaMemoria,
  CORREGGI_MEMORIA: azioneCorreggiMemoria,
  LEGGI_MEMORIA: azioneLeggiMemoria,
  TOGLI_CHAT: azioneTogliChat,
  RIMETTI_CHAT: azioneRimettiChat,
  VAI_ALLA_CHAT: azioneVaiAllaChat,
  DIMENTICA: azioneDimentica,
  primaDellUscita: PRIMA_DELL_USCITA,
  prepara: PREPARA,
};
