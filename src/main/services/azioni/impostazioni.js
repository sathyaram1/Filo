// Le azioni di Filo su preferenze, aspetto, intervista, segnalazioni, account e home.
// Nata da handlers.js: esporta la tabella tipo -> funzione che eseguiAzioneFilo consulta dopo il preambolo.

const Registro = require('../registroCambi');
const { SN_MSG, SN_CONST } = globalThis;
const { MSG } = SN_MSG;
const Storage = globalThis.SN_STORAGE;
const FiloMem = globalThis.SN_FILO_MEMORY;
const Onboarding = globalThis.SN_ONBOARDING;
const { cancelliDelModello, annunciaCarteHome, annunciaBarraSiti } = require('../broadcast');
const { winOf, bannerDellaScheda, targetWebTab } = require('../handlersComuni');
const { getEffectiveSettings, applySettingsUpdate, resolveTheme, righeModelli, modelliInUso } = require('../impostazioniEffettive');
const { idDelCambio, bersagliMostrati, testoDiAltriNelleAzioni } = require('../porteUscita');
const { daPaginaNonDiFilo } = require('../handlers/origine');
const { compitoSenzaTestoDiAltri, segnalazioneConfermataPulita, segnalazioneSenzaPersona, eseguiAccount, immagineDataAllAiuto } = require('../autonomiaFonti');
const {
  saveOnboarding, ricominciaIntervista, ripristinaImpostazioni, apriIntervistaRifatta, anteprimaRipristino,
} = require('../intervista');
const { carteSinistraPerChat, descriviCarte, rimettiSinistraDaChat, cartaSinistraDaChat } = require('../homeDashboard');

async function azioneOnboarding(action, { intervista }) {
  // Tocca solo il taccuino dell'intervista: ciò che l'intervista APPLICA passa dalle azioni
  // vere (IMPOSTA_PREFERENZA, SALVA_LEZIONE), col loro livello.
  if (!Onboarding) return { executed: false, kept: false };
  // Lo strumento c'è in ogni chat (gli strumenti sono uguali per ogni ruolo): vale solo nel turno dell'intervista.
  if (!intervista) return { no: true, executed: false, kept: false, error: 'l\'intervista di benvenuto non è in corso in questa conversazione' };
  const state = await FiloMem.getOnboarding();
  if (state.done) return { executed: false, kept: false };
  const raw = action.spunta ?? action.spunte ?? action.fatto ?? action.done_items ?? action.ids;
  const truthy = (v) => v === true || v === 1 || /^(true|1|si|sì|yes)$/i.test(String(v ?? ''));
  // #1188 — la scelta dell'autonomia la fa l'utente sotto la risposta: qui si mostra e basta, il livello no.
  // Finché è a schermo senza risposta la voce non si spunta e l'intervista non si chiude, anche da un'altra
  // azione dello stesso turno: chiusa, la scelta sparirebbe con la chat. La regola sta nello stato dell'intervista.
  const sceltaAutonomia = truthy(action.autonomia);
  // #1589 — la scelta del livello di privacy segue la stessa regola: si mostra, la fa l'utente.
  const sceltaPrivacy = truthy(action.privacy);
  // #1461 — la scelta dei contatori anonimi segue la stessa regola: si mostra, la fa l'utente, poi si spunta.
  const sceltaContatori = !sceltaAutonomia && !sceltaPrivacy && truthy(action.contatori);
  const autonomiaSospesa = sceltaAutonomia || Onboarding.autonomiaInSospeso(state);
  const privacySospesa = sceltaPrivacy || Onboarding.privacyInSospeso(state);
  const contatoriSospesi = sceltaContatori || Onboarding.contatoriInSospeso(state);
  const inSospeso = autonomiaSospesa || privacySospesa || contatoriSospesi;
  const ids = (Array.isArray(raw) ? raw : (raw ? [raw] : []))
    .filter((x) => {
      const id = String(x || '').trim().toLowerCase();
      return !(autonomiaSospesa && id === 'autonomia') && !(privacySospesa && id === 'privacy')
        && !(contatoriSospesi && id === 'contatori');
    });
  const spuntato = Onboarding.tick(state, ids).state;
  const conAutonomia = sceltaAutonomia ? Onboarding.mostraSceltaAutonomia(spuntato) : spuntato;
  const conPrivacy = sceltaPrivacy ? Onboarding.mostraSceltaPrivacy(conAutonomia) : conAutonomia;
  const ticked = sceltaContatori ? Onboarding.mostraSceltaContatori(conPrivacy) : conPrivacy;
  // L'intervista finisce quando lo dice Filo, quando l'elenco è finito, o
  // quando è andata troppo per le lunghe: chiudere è comunque lo stato in
  // cui l'utente vuole trovarsi, e da Preferenze la si rilancia.
  const wantsEnd = !inSospeso && truthy(action.fine ?? action.chiudi ?? action.done ?? action.finito);
  const next = (wantsEnd || Onboarding.shouldForceClose(ticked))
    ? Onboarding.close(ticked)
    : ticked;
  await saveOnboarding(next);
  if (sceltaContatori) {
    let attivi = true;
    try { attivi = !(((await Storage.getSettings()) || {}).contatori?.attivi === false); } catch (_) {}
    return { executed: true, kept: true, output: { sceltaContatori: true, attivi } };
  }
  if (!sceltaAutonomia && !sceltaPrivacy) return { executed: true, kept: false };
  let livello = '';
  let livelloPrivacy = '';
  try {
    const impostazioni = (await Storage.getSettings()) || {};
    livello = globalThis.SN_AUTONOMIA.livelloAttivo(impostazioni.autonomia?.livello);
    livelloPrivacy = globalThis.SN_LIVELLI_PRIVACY.regola(impostazioni).livello;
  } catch (_) {}
  return {
    executed: true,
    kept: true,
    output: {
      ...(sceltaAutonomia ? { sceltaAutonomia: true, livello } : {}),
      ...(sceltaPrivacy ? { sceltaPrivacy: true, livelloPrivacy } : {}),
    },
  };
}

async function azioneInviaFeedback(action, {
  confirmed, sender, contesto, fontiLette, assistente, chatId, impostazioni, senzaRilettura = false, segretiConfermati = [], delRifiuto = false,
}) {
  // Filo invia un feedback a nome dell'utente (#146.5). Livello 2: a
  // questo punto la conferma è già passata (il gate sopra ha lasciato
  // procedere solo con confirmed:true). Il feedback parte come quelli
  // inviati dal box: stesso schema, ma clientId 'filo:chat' così in
  // dashboard si vede che l'ha mandato Filo. Dall'owner porta la sua prova; è suo solo a compito pulito (#953).
  const { titolo, testo } = globalThis.SN_ALLEGATI_SEGNALAZIONE.campi(action);
  if (!testo) return { executed: false, kept: false };
  const FB = globalThis.SN_FEEDBACK;
  if (!FB || typeof FB.submit !== 'function') return { executed: false, kept: false };
  let userAgent = 'Filo desktop';
  try { const { app } = require('electron'); userAgent = `Filo desktop ${app.getVersion()}`; } catch (_) {}
  try {
    const Mittente = require('../feedbackMittente');
    const pulita = confirmed
      ? segnalazioneConfermataPulita(sender, action)
      : compitoSenzaTestoDiAltri(sender, { contesto, fontiLette, assistente, impostazioni, delRifiuto });
    const firmato = Mittente.firma('filo:chat', { perConto: !pulita });
    let payload = { text: testo, name: titolo, clientId: firmato.clientId, userAgent };
    // #1668 — gli allegati li prende il main dalla conversazione, di nuovo qui. Con degli allegati si passa sempre dal
    // riquadro, e FILO_CONFIRM_ACTION lascia solo quelli che l'utente ha visto in miniatura e tenuto.
    const conAllegati = globalThis.SN_ALLEGATI_SEGNALAZIONE.haAllegati(action);
    let fermi = [];
    if (conAllegati) {
      const chatDellAzione = chatId || (Registro.corrente() && Registro.corrente().chat) || '';
      const AS = globalThis.SN_ALLEGATI_SEGNALAZIONE;
      const { voci } = action._immaginiAiuto && typeof action._immaginiAiuto === 'object'
        ? { voci: AS.vociAiuto(action, action._immaginiAiuto, (u) => immagineDataAllAiuto(sender, u)) }
        : await require('../allegatiDellaChat').voci(action, chatDellAzione);
      const pronte = globalThis.SN_ALLEGATI_SEGNALAZIONE.conPreparati(voci, action._allegatiPreparati);
      const p = globalThis.SN_ALLEGATI_SEGNALAZIONE.payload(payload, pronte);
      if (p.errore) return { executed: false, kept: false, output: { error: p.errore, ...(assistente ? { avviso: p.errore } : {}) } };
      payload = p.payload;
      if (Array.isArray(action._allegatiFermi)) fermi = pronte.filter((v) => action._allegatiFermi.includes(v.id)).map((v) => v.nome);
    }
    // La rilettura L0 (#1403.1) vale anche qui: dopo l'OK il riquadro di conferma la ripropone con l'avviso, e un
    // secondo sì («Manda così») arriva con `senzaRilettura`. Al modello e al diario vanno solo le frasi, mai i pezzi.
    const L0 = senzaRilettura ? null : require('../feedbackL0').corrente();
    if (L0) {
      const letto = await L0.controlla({
        testo, immagini: (payload.images || []).map((i) => i && i.dataUrl), allegati: payload.files, confermati: segretiConfermati,
      });
      if (letto.stato === 'trovato' && letto.esito) {
        const { titolo: t, frasi } = letto.esito;
        return {
          executed: false,
          kept: false,
          output: {
            error: `la segnalazione non è partita: prima di mandarla ci ho visto qualcosa da ricontrollare. ${frasi.join(' ')}`,
            rilettura: { titolo: t, frasi },
          },
        };
      }
    }
    const r = firmato.dallOwner ? await Mittente.spedisciDallOwner(payload) : await FB.submit(payload);
    const allegati = (payload.images || []).length + (payload.files || []).length;
    const nonSaliti = r && Array.isArray(r.failed) ? r.failed.map((f) => f && f.name).filter(Boolean) : [];
    // Il modello deve sapere quanti sono partiti davvero: l'utente può averne tolti nel riquadro.
    const esitoAllegati = conAllegati || action._allegatiIndicati === true
      ? { output: { allegati, ...(nonSaliti.length ? { allegatiNonSaliti: nonSaliti } : {}), ...(fermi.length ? { allegatiFermi: fermi } : {}) } }
      : {};
    // In coda ad aspettare l'accesso dell'owner: nella sua lista è «in partenza», e la coda la aggiorna.
    if (r && r.queued) {
      try { await globalThis.SN_SEGNALAZIONI_MIE?.registra?.({ id: r.id, testo, titolo, daFilo: true }); } catch (_) {}
      return { executed: true, kept: false, ...esitoAllegati };
    }
    // #986 — scritta da Filo ma confermata dall'utente: è sua, e la ritrova con le altre. Nel registro come quelle del
    // riquadro (#1338): la prossima apertura della home torna a vedere se è chiusa, senza aspettare il suo turno.
    if (r && r.id) {
      try { await globalThis.SN_FEEDBACK_MINE?.ricordaId?.(r.id); } catch (_) {}
      try {
        await globalThis.SN_SEGNALAZIONI_MIE?.registra?.({
          id: r.id, feedbackId: r.id, testo, titolo, stato: 'inviata', daFilo: true,
          num: FB.formatNum ? FB.formatNum(r.seq, 0) : '',
          mittente: await Mittente.segno(r),
        });
      } catch (_) {}
    }
    if (r && r.id) return { executed: true, kept: false, ...esitoAllegati };
    return { executed: false, kept: false, output: { error: 'il server delle segnalazioni non l\'ha presa' } };
  } catch (e) {
    console.warn('[Filo] invio feedback fallito', e?.message || e);
    // Il no del server ha già la sua frase (#1400): dice cosa cambiare, e riprovare uguale non serve.
    if (e && e.rifiutato) return { executed: false, kept: false, output: { error: e.message } };
    // Il perché resta nel diario e arriva al modello (#1294): una frase, non il messaggio grezzo.
    const CE = globalThis.SN_CHAT_ERRORS;
    const frase = CE && typeof CE.friendly === 'function' ? CE.friendly(e) : '';
    return { executed: false, kept: false, output: { error: frase || 'invio non riuscito' } };
  }
}

async function azioneImpostaPreferenza(action, { sender }) {
  // La scrittura passa da applySettingsUpdate, lo stesso percorso della pagina Preferenze,
  // così la modifica si applica live (la dashboard ascolta SETTINGS_UPDATED).
  const chiave = action.chiave ?? action.key ?? action.nome ?? action.name ?? action.preferenza;
  const valore = action.valore ?? action.value ?? action.valoreNuovo ?? action.val;
  const correnti = await Storage.getSettings();
  const built = global.SN_PREF.buildPreferencePartial(chiave, valore, { attuali: correnti });
  // Un rifiuto spiegato resta nel diario col suo perché: non è successo
  // niente, ma l'utente deve saperlo anche se il modello non lo dice.
  // `perModello` (le chiavi, i valori ammessi) va solo al modello.
  const no = built ? (built.rifiuto ? built : null) : global.SN_PREF.spiegaNonValida(chiave, valore);
  if (no) return { executed: false, kept: false, output: { error: no.rifiuto, rifiuto: true, ...(no.perModello ? { perModello: no.perModello } : {}) } };
  if (action._invariato) return { executed: false, kept: false, output: { error: action._invariato, invariato: true } };
  // Un elenco (siti bloccati, fidati…) si cambia a voci sull'elenco di adesso (#949).
  let partial = built.partial;
  // Coi predefiniti la scelta è quella che il controllo prima dell'OK ha calcolato e detto (ripieghi compresi, #1698).
  const fn = built.modelloFunzione;
  const catene = action._cateneModello && typeof action._cateneModello === 'object' ? action._cateneModello : null;
  if (fn && partial && partial.modelliScelti && catene) {
    partial = { modelliScelti: Object.fromEntries((fn.actions || [fn.action]).map((a) => [a, String(catene[a] || '')])) };
  }
  let dimenticate = 0;
  if (built.elenco) {
    const r = global.SN_PREF.applicaElenco(built.elenco, correnti);
    if (built.elenco.percorso === 'documenti.cartelle' && built.elenco.op === 'togli') {
      const Indice = require('../documentiIndice');
      for (const c of await Indice.occasionaliFra(built.elenco.voci)) dimenticate += (await Indice.dimentica(c)).tolta ? 1 : 0;
    }
    if (r.invariato && dimenticate) return { executed: true, kept: true, output: { etichetta: `${built.label} (Filo ne dimentica i documenti già letti)` } };
    if (r.invariato) return { executed: false, kept: false, output: { error: r.invariato, invariato: true } };
    partial = r.partial;
    if (await bannerDellaScheda(built.elenco, sender)) return { executed: true, kept: true, output: { etichetta: built.label } };
  }
  const CM = built.modelloFunzione ? require('../costoModelli') : null;
  if (CM && !(partial && partial.modelliScelti && catene)) partial = CM.pezzoDelCambio(built, correnti, require('../defaultsStore').get());
  const Home = require('../carteHome');
  const mostrate = Object.entries((partial && partial.homeSistema) || {}).filter(([, si]) => si === true).map(([v]) => v);
  const fuori = (l) => mostrate.filter((v) => !l.griglia.includes(v) && !l.assenti.includes(v));
  const eranoFuori = mostrate.length ? fuori(await Home.leggi()) : [];
  // Chiesta per nome è una scelta anche se il valore è già quello della partenza; «torna alla partenza» no (#3072).
  await applySettingsUpdate(partial, { scelta: true, detti: globalThis.SN_PARTENZE.nominate(partial), partenza: built.partenza || [] });
  // #1602 — la risposta dice cosa è cambiato e chi serve il modello adesso: il modello della chat lo legge dall'esito.
  const modello = CM ? CM.modelloDopoIlCambio(built.modelloFunzione, await modelliInUso()) : null;
  // Il nome leggibile serve alla riga della chat quando il valore era già quello (niente evento).
  const stile = globalThis.SN_ACTION_LEVELS.stileDellAccoglienza(action);
  const costo = typeof action._costoModello === 'string' && action._costoModello ? { costoModello: action._costoModello } : {};
  const avviso = built.avviso ? { avviso: built.avviso } : {};
  // `campo` e `valore`: il valore scritto dal modello, che la riga chiude nel riquadro (#2648.1).
  const scritto = built.valore ? { campo: built.campo, valore: built.valore } : {};
  // Una voce della home mostrata a griglia piena sta nel «+»: la riga e Filo lo dicono, o sembrerebbe non riuscita. Una
  // uscita dal «+» con l'impostazione già accesa non è «già così».
  const nelPiu = eranoFuori.length ? await Home.nomiSpinte(fuori(await Home.leggi()), eranoFuori[0]) : {};
  const rimesse = nelPiu.finiteNelPiu ? [] : eranoFuori.map((v) => globalThis.SN_CARTE_HOME.titoloDi(v));
  const fatto = built.fatto ? { fatto: built.fatto } : rimesse.length ? { fatto: `Voce rimessa in vista · ${rimesse.join(', ')}` } : {};
  return { executed: true, kept: true, output: { etichetta: built.label, ...nelPiu, ...fatto,...scritto, ...(stile ? { stile } : {}), ...costo, ...avviso, ...(modello ? { modello } : {}) } };
}

// Un'immagine che Filo ha mostrato in una risposta (#3498), per id: la copia la conosce il main.
async function sfondoGiaMostrato(id) {
  const Immagini = require('../immaginiDelleRisposte');
  const vista = Immagini.giaViste().get(id);
  if (!vista) return { executed: false, kept: false, output: { error: 'quell\'immagine non ce l\'ho più in mano: un clic sulla sua miniatura la mette, o la cerco di nuovo' } };
  const piena = await Immagini.perSfondo(vista);
  const r = await require('../sfondoHome').metti(piena.src, piena);
  return r.ok ? { executed: true, kept: true } : { executed: false, kept: false, output: { error: r.frase } };
}

// L'immagine di sfondo della home (#2649): il modello dice quale immagine dell'utente in questa conversazione (1 la
// prima) o l'id di una già mostrata; i byte li prende il main dalla conversazione, mai dal modello.
async function impostaSfondoDallaChat(valore, chatId) {
  const AS = globalThis.SN_ALLEGATI_SEGNALAZIONE;
  const id = String(valore ?? '').trim().toLowerCase();
  if (globalThis.SN_ACTION_LEVELS.eIdImmagine(id)) return sfondoGiaMostrato(id);
  const quale = { allegati: [String(valore ?? '').trim()] };
  if (!AS.richiesti(quale).immagini.length) {
    return { executed: false, kept: false, output: { error: 'il valore è il numero di un\'immagine che l\'utente ha allegato in questa conversazione (1 la prima). Se non ne ha allegate, la incolla o la trascina nel campo della chat, oppure la sceglie nelle Preferenze, alla voce «Sfondo della home»' } };
  }
  const chat = chatId || (Registro.corrente() && Registro.corrente().chat) || '';
  const { voci } = await require('../allegatiDellaChat').voci(quale, chat);
  const immagine = voci.find((v) => v && v.tipo === 'immagine' && v.dataUrl);
  if (!immagine) {
    return { executed: false, kept: false, output: { error: `in questa conversazione non ho più l'${quale.allegati[0].replace(/^\D*/, 'immagine ')}: chiedi all'utente di rimandarla` } };
  }
  const r = await require('../sfondoHome').imposta(immagine.dataUrl);
  return r.ok ? { executed: true, kept: true } : { executed: false, kept: false, output: { error: r.frase } };
}

async function azioneImpostaEstetica(action, { chatId } = {}) {
  // Filo cambia un token estetico dalla chat, subito, e la bolla mostra un controllo per
  // raffinarlo. Il token si fonde nella mappa: themeTokens è REPLACE e azzererebbe gli altri.
  const T = globalThis.SN_THEME_TOKENS;
  const token = action.token ?? action.nome ?? action.name ?? action.chiave ?? action.elemento;
  const valore = action.valore ?? action.value ?? action.val ?? action.colore;
  // Il ↺ della riga nelle Preferenze, chiesto a parole (#949): il token torna al suo valore di serie.
  if (T && T.get(token) && T.chiedeIlPredefinito(valore)) {
    const correnti = await Storage.getSettings();
    const restanti = { ...(correnti.themeTokens || {}) };
    if (!Object.prototype.hasOwnProperty.call(restanti, token)) {
      return { executed: false, kept: false, output: { error: `${T.get(token).label} è già al suo valore predefinito`, invariato: true } };
    }
    delete restanti[token];
    await applySettingsUpdate({ themeTokens: restanti });
    return { executed: true, kept: true };
  }
  if (T && T.get(token) && T.get(token).type === 'immagine') return impostaSfondoDallaChat(valore, chatId);
  if (!T || !T.validate(token, valore)) {
    return { executed: false, kept: false, ...(T ? { output: { error: T.errorMessage(token) } } : {}) };
  }
  const settings = await Storage.getSettings();
  const overrides = { ...(settings.themeTokens || {}) };
  overrides[token] = T.normalize(token, valore);
  await applySettingsUpdate({ themeTokens: overrides });
  // kept:true → il client renderizza il bottone di raffinamento.
  return { executed: true, kept: true };
}

async function azioneLeggiTrasparenza(action) {
  // I documenti di trasparenza sono le scelte dell'owner messe per iscritto: alla domanda
  // «perché questo modello» si risponde con quel testo, non a memoria. Sola lettura.
  const T = globalThis.SN_TRANSPARENCY;
  // Il nome del documento lo sceglie il MODELLO, e torna nel prompt in
  // due posti (questo esito e l'etichetta del blocco reimmesso nel giro
  // dopo). Una riga sola e di lunghezza sensata: un nome con dentro degli
  // a capo saprebbe fingere l'inizio di un altro blocco di sistema.
  let doc = String(action.doc ?? action.documento ?? action.id ?? '').replace(/\s+/g, ' ').trim();
  if (doc.length > 120) doc = doc.slice(0, 120) + '…';
  let inUso = {};
  try { inUso = await require('../costoModelli').modelliNominati(doc); } catch (_) {}
  let text = T ? T.asText(doc, inUso) : '';
  const scritto = globalThis.SN_CORSIA_VELOCE && globalThis.SN_CORSIA_VELOCE.NEL_DOCUMENTO;
  if (scritto && text.includes(scritto)) text = text.split(scritto).join(await require('../corsiaVeloce').nomeInUso());
  // Un documento chiesto per nome che non esiste NON è una lettura
  // riuscita: il testo torna lo stesso (dice all'agente che non c'è, così
  // non lo ricostruisce a memoria), ma il diario non deve scrivere
  // «riletto la trasparenza» per una cosa che nessuno ha letto (#515).
  // La nota di una sezione non scritta invece si legge davvero (#888).
  const trovato = !!(T && (!doc || T.get(doc) || (typeof T.nota === 'function' && T.nota(doc))));
  return { executed: trovato, kept: true, output: { doc: doc || null, text, missing: !trovato } };
}

async function azioneLeggiImpostazioni(action) {
  // #949 — com'è impostato Filo adesso, per «com'è impostato X?». Sola lettura, senza le chiavi.
  const V = globalThis.SN_VOCI_IMPOSTAZIONI;
  const cerca = String(action.cerca ?? action.query ?? action.chiave ?? action.testo ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!V) return { executed: false, kept: true, output: { error: 'lettura non disponibile' } };
  const settings = await Storage.getSettings();
  let permessiSiti = null;
  try { permessiSiti = require('../permessiPagine').righeRicordate(); } catch (_) {}
  let cartelleCercate = null;
  try {
    cartelleCercate = (await require('../documentiIndice').stato()).occasionali
      .map((o) => `${o.nome} (${o.percorso}, ${o.documenti} documenti già letti${o.esiste ? '' : ', ora non c\'è'})`);
  } catch (_) {}
  const fidati = {};
  try {
    const f = await require('../fiduciaStore').vista();
    const via = (v) => globalThis.SN_FIDUCIA.nomeVia(v.via);
    fidati.mittentiFidati = f.mittenti.map((m) => `${m.indirizzo} (${via(m)})`);
    fidati.sitiFidati = f.siti.map((x) => `${x.sito} (${via(x)})`);
  } catch (_) {}
  let modelli = {};
  let effettive = null;
  try { effettive = await getEffectiveSettings(); modelli = righeModelli(settings, effettive, null); } catch (_) {}
  // Il listino si aspetta solo se la lettura mostrerà il registro: lo decide la stessa ricerca che sceglie le righe.
  const conRegistro = !!effettive && V.percorsiTrovati(settings, { cerca, altrove: { permessiSiti, cartelleCercate, ...fidati, ...modelli } }).includes('registroModelli');
  if (conRegistro) {
    try {
      // #1602 — i modelli che non partirebbero adesso non si propongono: la stessa regola del controllo prima dell'OK.
      const CM = require('../costoModelli');
      const [listino, fuori] = await Promise.all([
        Promise.race([
          CM.listino().catch(() => null),
          new Promise((res) => { const t = setTimeout(() => res(null), 2000); if (t.unref) t.unref(); }),
        ]),
        CM.nonPartonoSubito(effettive.modelRegistry || {}).catch(() => ({})),
      ]);
      modelli = righeModelli(settings, effettive, listino, fuori);
    } catch (_) {}
  }
  const r = V.righePerModello(settings, { cerca, tema: resolveTheme(settings), sistema: process.platform, altrove: { permessiSiti, cartelleCercate, ...fidati, ...modelli } });
  // `modelliUsabili`: fra le righe c'è il registro dei modelli, e la chat riceve con lui come proporne uno (#1602).
  return { executed: true, kept: true, output: { cerca, righe: r.righe, trovate: r.trovate, totale: r.totale, ...(conRegistro ? { modelliUsabili: true } : {}) } };
}

async function azioneTogliPermessoSito(action) {
  // #949 — la stessa cosa del «Togli» nella pagina Sicurezza: una risposta ricordata se ne va, il sito tornerà a chiedere.
  const r = require('../permessiPagine').togliPerChat(action.sito ?? action.dominio ?? action.site, action.permesso ?? action.parte);
  if (r.errore) return { executed: false, kept: false, output: { error: r.errore, rifiuto: true } };
  if (!r.tolte.length) {
    const ci = r.restano.length ? `ci sono: ${r.restano.join('; ')}` : 'non ce n\'è nessuna';
    return { executed: false, kept: false, output: { error: `nessuna risposta ricordata per ${r.host}${action.permesso ? ` (${action.permesso})` : ''}: ${ci}`, invariato: true } };
  }
  return { executed: true, kept: false, output: { tolte: r.tolte } };
}

async function azioneCapacitaDettaglio(action) {
  // Dettaglio del manifesto per id, restituito come output. Sola lettura, nessun effetto.
  const Caps = globalThis.SN_CAPABILITIES;
  const ids = Array.isArray(action.ids) ? action.ids
    : (action.id ? [action.id]
      : (action.capacita != null ? [].concat(action.capacita) : []));
  const detail = Caps ? Caps.renderDetailForPrompt(ids, await cancelliDelModello()) : '';
  return { executed: true, kept: true, output: { capabilities: ids, detail } };
}

async function azioneAnnullaCambio(action, { assistente }) {
  // «Rimetti come prima»: vale per i cambi chiesti in chat e per quelli fatti dalle pagine.
  // Il cancello ha già chiesto la parola scritta: un annullo che alza quanto esce ha il livello di una difesa.
  const r = await Registro.annulla(action._idCambio || idDelCambio(action), { via: assistente ? 'assistente' : 'chat', confermato: true });
  if (!r.ok) return { executed: false, kept: false, output: { error: r.motivo, ...(r.id ? { id: r.id } : {}) } };
  return { executed: true, kept: false, output: { annullato: r.id, frase: r.frase, ...(r.parti ? { fraseParti: r.parti } : {}), saltati: r.saltati || [], ...(r.saltatiPerche ? { saltatiPerche: r.saltatiPerche } : {}) } };
}

async function azioneSpostaIcona(action, { sender }) {
  // #871, #1246, #1434 — la disposizione delle icone (barra laterale, fila del tasto destro e i loro «Altro…») a
  // parole: stessa porta del trascinamento, così menu e barre di tutte le finestre la ricevono uguale.
  const D = globalThis.SN_DISPOSIZIONE_ICONE;
  const id = String(action.icona ?? action.id ?? '').trim();
  const dove = D ? D.parolaDove(action.dove) : String(action.dove ?? '');
  const prima = String(action.prima_di ?? '').trim();
  const blocco = D ? D.bloccoDellAzione(action) : null;
  if (blocco !== null) {
    const ferma = (quale) => require('../layoutIcone').blocca(quale, blocco, { incognito: !!winOf(sender)?._filoIncognito });
    let layout = D.esiste(id) ? await ferma(id) : null;
    // «Condividi» detto da solo è l'icona della barra: se nel tasto destro quella non c'è, si intende la sua gemella lì.
    const gemelle = layout ? [] : D.nelTastoDestro(id, action.contesto);
    if (gemelle.length === 1 && (layout = await ferma(gemelle[0]))) action.icona = gemelle[0];
    if (layout) return { executed: true, kept: false, output: { icona: gemelle[0] || id, dove, layout } };
    if (gemelle.length > 1) {
      const icone = gemelle.map((i) => `${i} (${D.nome(i)} ${D.CONTESTI[D.AZIONI[i].contesto].su})`).join(', ');
      return { executed: false, kept: false, output: { icona: 'invalid', id, dove, icone, piuDiUna: true } };
    }
    if (D.esiste(id)) return { executed: false, kept: false, output: { icona: 'invalid', id, dove, motivo: `«${D.nome(id)}» non sta nel tasto destro: non c'è niente da bloccare` } };
  }
  const target = D ? D.zonaDellAzione(action) : '';
  if (!D || !D.esiste(id) || !target) {
    const serveContesto = dove === 'fila' || dove === 'altro_fila';
    // Gli id non stanno nello strumento (tetto degli strumenti, SPEC-CONTESTO): li dà l'esito di un id sbagliato.
    const icone = D && !D.esiste(id) ? [...Object.keys(D.ICONE), ...Object.keys(D.AZIONI || {})].map((i) => `${i} (${D.nome(i)})`).join(', ') : null;
    return { executed: false, kept: false, output: { icona: 'invalid', id, dove, ...(icone ? { icone } : {}), ...(serveContesto ? { motivo: 'per la fila del tasto destro serve il contesto' } : {}) } };
  }
  if (!D.ammessa(id, target)) {
    return { executed: false, kept: false, output: { icona: 'invalid', id, dove, contesto: D.contestoDiZona(target), motivo: `«${D.nome(id)}» è un'azione ${D.CONTESTI[D.AZIONI[id].contesto].su}: resta nella sua fila o nel suo «Altro…»` } };
  }
  const incognito = !!winOf(sender)?._filoIncognito;
  const layout = await require('../layoutIcone').posa(
    { id, target, beforeId: D.esiste(prima) && prima !== id ? prima : null }, { incognito, via: 'chat' });
  if (!layout) return { executed: false, kept: false, output: { icona: 'invalid', id, dove } };
  return { executed: true, kept: false, output: { icona: id, ...D.doveDaZona(target), layout } };
}

async function azionePannelloApp(action, { sender }) {
  // #1433 — il pannello di destra delle app a parole: le stesse porte del mouse (la pagina per aprire e chiudere,
  // il main per gli strumenti, le Preferenze per il lucchetto).
  const P = globalThis.SN_PANNELLI_APP;
  const op = String(action.operazione ?? action.op ?? '').trim().toLowerCase();
  const win = winOf(sender);
  const tabs = win && win._filoTabs;
  const lista = (tabs && tabs.tabs) || [];
  const daChi = sender?.tab?.id ? lista.find((t) => t.id === sender.tab.id) : null;
  const davanti = lista.find((t) => t.id === tabs?.activeId) || null;
  // L'app che il modello nomina vince su quella davanti: «metti Specchia nella barra della foto» si chiede anche dalla home.
  const detta = P && P.catalogo(String(action.app || '')) ? String(action.app) : '';
  const scheda = [daChi, davanti].find((t) => t && t.pannelloApp && (!detta || t.pannelloApp.app === detta)) || null;
  // Dalla home aprire, chiudere e bloccare senza dire di che cosa parlano della sua barra delle app (#4310).
  const eHome = (t) => !!t && /^filo:\/\/(newtab|dashboard)\b/i.test(String(t.url || ''));
  const dallaHome = ['apri', 'chiudi', 'blocca', 'sblocca'].includes(op) && eHome(daChi);
  const app = scheda ? scheda.pannelloApp.app : detta || (dallaHome ? 'home' : 'editor');
  if (op === 'foto') {
    const richiesta = String(action.richiesta ?? '').trim();
    if (!richiesta || !tabs?.barra?.destro) return { executed: false, kept: false, output: { error: 'manca la richiesta' } };
    const esito = await require('../fotoParole').chiedi({ tabs, daChi, davanti, richiesta });
    if (esito === 'si') return { executed: true, kept: false, output: { foto: 'al lavoro' } };
    return { executed: false, kept: false, output: { foto: esito === 'quale' ? 'nel documento ce n\'è più d\'una: l\'utente deve cliccare quella da modificare' : 'nessuna foto aperta: l\'utente deve aprirne una' } };
  }
  const Pannelli = require('../pannelliApp');
  if (app === 'home') {
    // A lucchetto chiuso la barra è già in vista, e a nasconderla è il lucchetto.
    const fermo = (await Pannelli.leggi(app)).bloccato;
    if (op === 'blocca' || op === 'sblocca') {
      const esito = await Pannelli.modifica(app, { op: 'blocca', bloccato: op === 'blocca' });
      return { executed: true, kept: false, output: { app, bloccato: op === 'blocca', giaCosi: !esito.cambiato } };
    }
    // «Apri il Wi-Fi»: l'app prende la colonna come col suo clic, e a barra nascosta la fa uscire.
    if (op === 'apri' && action.elemento) {
      const id = globalThis.SN_CARTE_HOME.risolvi(action.elemento);
      const nellaColonna = globalThis.SN_CARTE_HOME.APP_IN_COLONNA;
      if (!nellaColonna.includes(id)) return { executed: false, kept: false, output: { app, error: `qui si aprono ${nellaColonna.join(', ')}; il resto si apre come pagina` } };
      const s = globalThis.SN_SISTEMA_MAIN?.stato?.();
      if (id !== 'cerca' && s && !s[id]) return { executed: false, kept: false, output: { app, error: 'questo computer non ce l\'ha, o il sistema non lo dice' } };
      const casa = [daChi, davanti].find(eHome);
      if (!casa || !tabs?.barra?.destro) return { executed: false, kept: false, output: { app, error: 'la home non è davanti' } };
      tabs.barra.destro.usa(casa, id);
      return { executed: true, kept: false, output: { app, aperta: globalThis.SN_CARTE_HOME.titoloDi(id) } };
    }
    if (op === 'apri' && fermo) return { executed: true, kept: false, output: { app, giaCosi: true } };
    if (op === 'chiudi' && fermo) return { executed: false, kept: false, output: { app, error: 'le app sono sempre in vista: per nasconderle si sblocca la barra (sblocca)' } };
    if (op !== 'apri' && op !== 'chiudi') return { executed: false, kept: false, output: { app, error: 'le app della home si cambiano con home(carta)' } };
    if (!scheda || !tabs?.barra?.destro) return { executed: false, kept: false, output: { app, error: 'la home non è davanti' } };
  }
  if (['aggiungi', 'togli', 'sposta', 'riduci', 'ingrandisci', 'rimetti', 'annulla'].includes(op)) {
    const m = P.aParole(app, await Pannelli.leggi(app), { operazione: op, elemento: action.elemento ?? action.id, dove: action.dove, accanto: action.accanto });
    if (m.errore) return { executed: false, kept: false, output: { error: m.errore, ...(m.disponibili ? { disponibili: m.disponibili } : {}) } };
    const esito = await Pannelli.modifica(app, m.op);
    return { executed: true, kept: false, output: { app, ...(m.id ? { elemento: m.id, nelPannello: !!(esito && esito.stato.elementi.includes(m.id)) } : {}), giaCosi: !!(esito && !esito.cambiato) } };
  }
  if (op === 'blocca' || op === 'sblocca') {
    // Il lucchetto di una griglia è suo: fermare la barra della foto non ferma quella dei documenti.
    if (P.catalogo(app).griglia) await Pannelli.modifica(app, { op: 'blocca', bloccato: op === 'blocca' });
    else await applySettingsUpdate({ pannelloDestro: { bloccato: op === 'blocca' } });
    if (op === 'blocca' && scheda && tabs.barra?.destro) tabs.barra.destro.comanda(scheda, 'apri', 'chat');
    return { executed: true, kept: false, output: { bloccato: op === 'blocca', apertoSu: scheda ? app : null } };
  }
  if (op === 'apri' || op === 'chiudi') {
    if (!scheda || !tabs?.barra?.destro) return { executed: false, kept: false, output: { pannello: 'nessuna app col pannello davanti' } };
    tabs.barra.destro.comanda(scheda, op, 'chat');
    return { executed: true, kept: false, output: { pannello: op === 'apri' ? 'aperto' : 'chiuso', app } };
  }
  return { executed: false, kept: false, output: { error: 'operazione sconosciuta' } };
}

async function azioneCartaHome(action, { sender, chatId }) {
  const op = String(action.operazione ?? action.op ?? '').trim().toLowerCase();
  const tipo = { togli: 'togli', rimetti: 'aggiungi', aggiungi: 'aggiungi', sposta: 'sposta', ripristina: 'ripristina', annulla_ripristino: 'riprendi', ingrandisci: 'misura', riduci: 'misura' }[op];
  const tutta = tipo === 'ripristina' || tipo === 'riprendi';
  const CH = globalThis.SN_CARTE_HOME;
  if (op === 'annulla') {
    const esito = await require('../carteHome').annulla();
    if (esito.cambiato) annunciaCarteHome(esito.layout, sender);
    return { executed: !esito.errore, kept: false, output: {
      ...(esito.errore ? { error: esito.errore } : {}), ...('bloccato' in esito ? { bloccato: esito.bloccato } : {}), ...await descriviCarte(esito.layout),
    } };
  }
  if (!tipo) return { executed: false, kept: false, output: { error: 'operazione sconosciuta' } };
  // Le parole del verso sono una tabella sola per la griglia, le carte di destra e quelle di sinistra.
  const verso = CH.versoDi(action.verso);
  // Un collegamento dell'utente detto per nome è la sua app della griglia (#2711): lo trova la sua voce, solo per nome
  // intero, indirizzo o sito, e dopo i nomi del catalogo.
  const voci = await require('../barraSiti').leggi();
  const perCollegamento = (x) => {
    if (x == null || CH.risolvi(x, { esatto: true })) return x;
    const v = globalThis.SN_BARRA_SITI.trova(voci, x, { esatto: true });
    return v ? CH.PREFISSO_COLLEGAMENTO + v.id : x;
  };
  action = { ...action, carta: perCollegamento(action.carta) };
  // Il posto nella griglia delle app (#2781), contato da 1 come lo dice l'utente.
  const posto = Number(action.posto);
  const cella = Number.isInteger(posto) && posto >= 1 && posto <= CH.CELLE ? posto - 1 : undefined;
  // Una voce del computer nella griglia si toglie e si rimette con la sua impostazione, come dal suo riquadro.
  const voce = CH.risolvi(action.carta, { esatto: true });
  if ((tipo === 'togli' || tipo === 'aggiungi') && CH.ID_SISTEMA.includes(voce)) {
    // Senza un posto libero l'impostazione resta com'era, e si dice il perché.
    if (tipo === 'aggiungi') {
      const messa = await require('../carteHome').mostraVoce(voce);
      if (messa.errore) return { executed: false, kept: false, output: { error: messa.errore, ...await descriviCarte(messa.layout) } };
      if (messa.cambiato) annunciaCarteHome(messa.layout, sender);
    }
    await applySettingsUpdate({ homeSistema: { [voce]: tipo === 'aggiungi' } });
    return { executed: true, kept: true, output: { ...await descriviCarte(await require('../carteHome').leggi()), voce: CH.titoloDi(voce), mostrata: tipo === 'aggiungi' } };
  }
  // Una carta di sinistra si cerca prima per chiave, poi un nome esatto di destra, poi per nome a sinistra:
  // «lo scaricamento del file» non deve finire sull'Editor, che fra i suoi nomi ha «file».
  // «Rimetti» una carta di sinistra tolta (uno scaricamento, un lavoro): torna lei sola, la disposizione resta.
  if (tipo === 'aggiungi' && !CH.risolvi(action.carta, { esatto: true })) {
    const rimessa = await rimettiSinistraDaChat({ action, sender, chatId });
    if (rimessa) return rimessa;
  }
  if (!tutta) {
    const sx = await carteSinistraPerChat(sender, chatId);
    const perChiave = sx.find((v) => v.chiave === String(action.carta ?? '').trim());
    if (perChiave || !CH.risolvi(action.carta, { esatto: true })) {
      const trovate = perChiave ? { voci: [perChiave], perTipo: false, tipo: perChiave.tipo } : CH.trovaSinistra(action.carta, sx);
      if (tipo === 'misura') { if (trovate.voci.length) return { executed: false, kept: false, output: { error: 'le carte a sinistra hanno una misura sola' } }; }
      else if (trovate.voci.length || trovate.tipo || !CH.risolvi(action.carta)) return cartaSinistraDaChat({ tipo, verso, action, sx, trovate, sender });
    }
  }
  // Il Deck builder in pausa (#1592) non ha una carta da rimettere o spostare: per chi chiede non esiste.
  if (CH.risolvi(action.carta) === 'mazzi' && !require('../inPausa').aperti().mazzi) {
    return { executed: false, kept: false, output: { error: 'carta sconosciuta', ...await descriviCarte(await require('../carteHome').leggi()) } };
  }
  // «Prima di Wikipedia» trova la stessa app che trova per un collegamento. Accanto a una carta di destra i collegamenti
  // non stanno: lì si cerca solo fra le carte.
  const mossa = CH.risolvi(action.carta) || action.carta;
  const accanto = (await require('../carteHome').leggi()).destra.includes(mossa) ? [] : voci.filter((v) => CH.PREFISSO_COLLEGAMENTO + v.id !== mossa);
  const prima = action.prima_di == null ? null : require('../barraSiti').riferimento(accanto, action.prima_di) ?? action.prima_di;
  const esito = await require('../carteHome').modifica(tipo === 'misura'
    ? { tipo, carta: action.carta, passo: op === 'ingrandisci' ? 1 : -1 }
    : { tipo, carta: action.carta, verso, prima, ...(cella != null ? { cella } : {}) });
  if (esito.errore) return { executed: false, kept: false, output: { error: esito.errore, ...await descriviCarte(esito.layout) } };
  if (esito.cambiato) annunciaCarteHome(esito.layout, sender, tutta ? { tornate: { tipo, prima: esito.prima } } : {});
  // Portata in un posto, una voce del computer nascosta torna a vedersi: come trascinata dal «+».
  const rimostrata = tipo === 'sposta' && CH.ID_SISTEMA.includes(voce)
    && globalThis.SN_SISTEMA.vociVisibili(await getEffectiveSettings())[voce] === false;
  if (rimostrata) await applySettingsUpdate({ homeSistema: { [voce]: true } });
  const dove = { ...await descriviCarte(esito.layout), ...await require('../carteHome').nomiSpinte(esito.spinte, CH.risolvi(action.carta)) };
  // La riga della chat nomina il collegamento toccato col nome che l'utente vede, mai col suo id.
  const coll = CH.collegamento(action.carta) ? voci.find((v) => CH.PREFISSO_COLLEGAMENTO + v.id === action.carta) : null;
  if (coll) return { executed: true, kept: true, output: { ...dove, collegamento: coll.nome } };
  return { executed: true, kept: true, output: rimostrata ? { ...dove, voce: CH.titoloDi(voce), mostrata: true } : dove };
}

// #1803, #2711 — i collegamenti della griglia delle app: la stessa mossa dei gesti della home, dallo stesso servizio.
async function azioneBarraSiti(action, { sender }) {
  const { cambiate, impostazioni, carte, ...esito } = await require('../barraSiti').daChat(action);
  if (cambiate) annunciaBarraSiti(cambiate, sender);
  if (carte) annunciaCarteHome(carte, sender);
  if (impostazioni) await applySettingsUpdate(impostazioni);
  return esito;
}

// #4261 — la scheda del sì per le password di un altro browser. Chi l'ha chiesta dev'essere l'utente: con testo di altri
// nel compito, da un sito o da un lavoro in sottofondo non si mostra nemmeno. Al modello torna solo com'è finita.
async function portaPassword({ sender, contesto, fontiLette, assistente, impostazioni, segnale, no }) {
  const pagina = 'pagina Password (filo://password/password.html)';
  if (!sender || !sender.wc || !compitoSenzaTestoDiAltri(sender, { contesto, fontiLette, assistente, impostazioni })) {
    return no(`da qui non apro la scheda, perché in questa conversazione c'è anche testo che non ha scritto l'utente: la apre lui dalla ${pagina}, pulsante «Importa da…»`, { rifiuto: true });
  }
  const stop = new Promise((r) => {
    if (segnale && segnale.aborted) r('annullata');
    else if (segnale) segnale.addEventListener('abort', () => r('annullata'), { once: true });
  });
  const come = await Promise.race([require('../portaPassword').apri(winOf(sender)), stop]);
  if (come === 'fatta') return { executed: true, kept: false, output: { porta: 'fatta' } };
  if (come === 'nessuno') return no(`su questo computer non c'è un browser da cui Filo sa prendere le password; un file esportato a mano si importa dalla ${pagina}, pulsante «Importa da un file»`, { rifiuto: true });
  if (come === 'incognito') return no('in incognito non si salva niente: si fa da una finestra normale', { rifiuto: true });
  return come === 'annullata' ? no('l\'utente ha detto di no, per adesso: va bene così, non insistere', { annullato: true })
    : no('non è riuscita, e la scheda gli ha già detto perché');
}

async function azionePulsantePreferenze(action, { sender, contesto, fontiLette, assistente, impostazioni, segnale }) {
  // #1619 — i pulsanti delle Preferenze con le loro stesse funzioni: la chat li preme invece di spiegarli.
  const P = globalThis.SN_PULSANTI_PREFERENZE;
  const pulsante = P ? P.pulsanteDi(action) : '';
  const no = (error, extra) => ({ executed: false, kept: false, output: { error, ...(extra || {}) } });
  if (!pulsante) return no(`pulsante sconosciuto: si sceglie fra ${P ? P.PULSANTI.join(', ') : 'quelli delle Preferenze'}`, { rifiuto: true });
  if (pulsante === 'ripristina_tutto') {
    const n = action._ripristino && Array.isArray(action._ripristino.frasi) ? action._ripristino.frasi.length : 0;
    if (!n) return no('le impostazioni sono già tutte ai valori di serie', { invariato: true });
    await ripristinaImpostazioni();
    return { executed: true, kept: false, output: { ripristinate: n } };
  }
  if (pulsante === 'ripristina_aspetto') {
    const { partial, cambiati } = P.aspettoDiSerie(await Storage.getSettings());
    if (!cambiati) return no('l\'aspetto, colore delle schede compreso, è già tutto ai valori di serie', { invariato: true });
    await applySettingsUpdate(partial, { partenza: globalThis.SN_PARTENZE.nominate(partial) });
    return { executed: true, kept: false, output: { ripristinati: cambiati } };
  }
  if (pulsante === 'azzera_usi_icone') {
    const prima = await require('../layoutIcone').azzeraUsi();
    if (!Object.keys(prima.conti).length) return no('non c\'erano conti d\'uso da azzerare', { invariato: true });
    return { executed: true, kept: false, output: { usiAzzerati: true } };
  }
  if (pulsante === 'rimetti_usi_icone') {
    return await require('../layoutIcone').rimettiUsi()
      ? { executed: true, kept: false, output: { usiRimessi: true } }
      : no('da quando Filo è aperto i conti d\'uso non sono stati azzerati: non c\'è niente da rimettere', { invariato: true });
  }
  if (pulsante === 'porta_password') return portaPassword({ sender, contesto, fontiLette, assistente, impostazioni, segnale, no });
  // #1268 — i pulsanti della pagina Sicurezza: il file lo sceglie l'utente nella finestra del sistema, mai Filo.
  if (pulsante === 'esporta_dati') {
    let r;
    const { esportaInUnFile, troppoGrande } = require('../esportazione');
    try { r = await esportaInUnFile({ win: winOf(sender) }); } catch (e) {
      if (troppoGrande(e)) return no(globalThis.SN_I18N.t('security_export_too_big'));
      return no(`l'esportazione non è riuscita: ${String((e && e.message) || e).slice(0, 120)}`);
    }
    if (r.canceled) return no('l\'utente ha chiuso la finestra senza scegliere dove salvare: non è stato esportato niente', { annullato: true });
    return { executed: true, kept: false, output: { percorso: r.path, byte: r.bytes } };
  }
  if (pulsante === 'importa_dati') {
    return require('../esportazione').apriSceltaImportazione(winOf(sender))
      ? { executed: true, kept: false, output: { sceltaFile: true } }
      : no('non c\'è una finestra di Filo dove aprire la scelta del file');
  }
  if (pulsante === 'rifai_intervista') {
    if (!Onboarding) return no('l\'intervista di benvenuto non è disponibile');
    await ricominciaIntervista();
    return apriIntervistaRifatta(sender)
      ? { executed: true, kept: false, output: { aperta: true } }
      : no('l\'intervista è pronta, ma non c\'è una finestra dove aprirla: la ritrovi aprendo una home nuova');
  }
  const settings = await getEffectiveSettings();
  if (pulsante === 'prova_voce_sistema') {
    const v = P.provaVoceSistema(settings);
    const wc = sender && sender.wc;
    if (!wc || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) return no('non c\'è una pagina dove far sentire la voce');
    wc.send('filo:broadcast', { type: MSG.TTS_PROVA, testo: v.testo, sistema: true });
    return { executed: true, kept: false, output: { voce: v.etichetta, sistema: true } };
  }
  if (pulsante === 'prova_voce') {
    const v = P.provaVoce(action, settings);
    if (v.rifiuto) return no(v.rifiuto, { rifiuto: true });
    // La legge la pagina della chat, come «Leggi ad alta voce»: senza la voce naturale ripiega su quella del sistema.
    const wc = sender && sender.wc;
    if (!wc || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) return no('non c\'è una pagina dove far sentire la voce');
    wc.send('filo:broadcast', { type: MSG.TTS_PROVA, testo: v.testo, voce: v.voce });
    return { executed: true, kept: false, output: { voce: v.etichetta } };
  }
  const t = P.provaTono(action, settings);
  if (t.rifiuto) return no(t.rifiuto, { rifiuto: true });
  const win = winOf(sender);
  if (!win || win.isDestroyed()) return no('non c\'è una finestra di Filo dove suonare');
  win.webContents.send('shell:suona', { tono: t.tono, volume: t.volume });
  return {
    executed: true,
    kept: false,
    output: { etichetta: t.etichetta, volume: t.volume, ...(t.volume === 0 ? { muto: true } : {}), ...(t.acceso ? {} : { spento: true }) },
  };
}

async function azioneAccount(action, { sender }) {
  return eseguiAccount(action, sender);
}

// ── Preparazioni (tabellaAzioni.js): ciò che il main scrive sull'azione prima che parta, mai l'LLM ──────────

// IMPOSTA_ESTETICA: il livello dipende dallo stato risultante, che solo il main conosce.
// `_illegible` si inietta PRIMA del gate, mai dall'LLM (#146.4).
async function preparaImpostaEstetica(action) {
  try {
    const T = globalThis.SN_THEME_TOKENS;
    const token = action.token ?? action.nome ?? action.name ?? action.chiave ?? action.elemento;
    const valore = action.valore ?? action.value ?? action.val ?? action.colore;
    if (T && T.validate(token, valore)) {
      const settings = await Storage.getSettings();
      action._illegible = T.illegibleAfter(token, valore, settings.themeTokens || {}, resolveTheme(settings));
    }
  } catch (_) {}
}

// Un elenco di siti che resterebbe com'è (aggiungere un sito che c'è già, toglierne uno che non c'è)
// non chiede conferma per poi non fare niente: lo si sa prima del gate, mai dall'LLM (#949).
async function preparaImpostaPreferenza(action, { sender, accoglienza, confirmed, assistente, contesto }) {
  delete action._invariato;
  // Il costo del modello scelto per una funzione (#819): lo scrive solo il main, qui sotto.
  delete action._costoModello;
  delete action._modelloAttuale;
  delete action._cateneModello;
  delete action._avviso;
  // Mai dal modello né da una conferma: lo scrive solo un turno dell'intervista di benvenuto (#592.2).
  delete action._accoglienza;
  try {
    const setter = global.SN_PREF.setterDellaChiave(action.chiave ?? action.key ?? action.nome ?? action.name ?? action.preferenza);
    if (accoglienza && !confirmed && !assistente && setter && setter.scrive.includes('agentStyle')
      && !testoDiAltriNelleAzioni(contesto)) action._accoglienza = true;
  } catch (_) {}
  // «Questo sito», «scheda: <titolo>» fra i siti delicati, quelli in anticipo (#1589) e quelli col menu proprio (#975): la chat vede i titoli
  // delle schede, non gli indirizzi (#1004).
  try {
    const chiave = action.chiave ?? action.key ?? action.nome ?? action.name ?? action.preferenza;
    const setter = global.SN_PREF.setterDellaChiave(chiave);
    const barra = !!setter && setter.scrive.includes('scriviOvunque.siti');
    if (setter && (barra || setter.scrive.includes('security.pagineDelicate.siti') || setter.scrive.includes('menuDelSito.siti')
      || setter.scrive.includes('security.privacy.sitiAnticipo')
      || setter.scrive.includes('blocklist') || setter.scrive.includes('security.safeBrowse.trustedSites')
      || setter.scrive.includes('security.cookies.bannerSites'))) {
      // Dall'Aiuto di un sito «questo sito» è lui, e le altre schede non si nominano (#843).
      const daSito = daPaginaNonDiFilo(sender);
      const { tm, tab } = daSito ? { tm: null, tab: { url: sender?.tab?.url || sender?.url } } : targetWebTab(sender);
      const schede = tm ? tm.tabs.filter((t) => !t.isInternal).map((t) => ({ url: t.url, title: t.title })) : [];
      // #4303 — la barra si spegne anche su una pagina di Filo: dalla chat accanto «questa pagina» è quella davanti.
      const davanti = barra && tm ? tm.tabs.find((t) => t.id === tm.activeId) : null;
      const diFilo = davanti && davanti.isInternal && !/^filo:\/\/newtab\b/i.test(davanti.url || '') ? davanti : null;
      const r = globalThis.SN_PAGINE_DELICATE.risolviSchede(
        action.valore ?? action.value ?? action.valoreNuovo ?? action.val,
        { schede, attiva: (diFilo || tab || {}).url || '', ...(barra ? { voceDi: globalThis.SN_SCRIVI_OVUNQUE.voceDi } : {}) },
      );
      if (r.rifiuto) return { executed: false, kept: false, output: { error: r.rifiuto, rifiuto: true } };
      action.valore = r.valore;
    }
  } catch (_) {}
  try {
    const built = global.SN_PREF.buildPreferencePartial(
      action.chiave ?? action.key ?? action.nome ?? action.name ?? action.preferenza,
      action.valore ?? action.value ?? action.valoreNuovo ?? action.val,
    );
    // Con l'OK il modello risponde prima dell'esito: che il blocco sia spento lo dice il riquadro (#835.2).
    const conAttuali = built && !built.rifiuto ? global.SN_PREF.buildPreferencePartial(
      action.chiave ?? action.key ?? action.nome ?? action.name ?? action.preferenza,
      action.valore ?? action.value ?? action.valoreNuovo ?? action.val,
      { attuali: await Storage.getSettings() },
    ) : null;
    if (conAttuali && conAttuali.avvisoUtente) action._avviso = conAttuali.avvisoUtente;
    // Senza una chiave propria l'interruttore dei fornitori esclusi non ha effetto (#962): si dice, senza chiedere un OK.
    if (built && built.partial && built.partial.ownKeyAllProviders === true
      && !SN_CONST.hasOwnOpenrouterKey(await Storage.getSettings())) {
      return { executed: false, kept: false, output: { error: global.SN_PREF.SENZA_CHIAVE_PROPRIA, rifiuto: true } };
    }
    // Il modello di una funzione: si controlla prima della conferma, che non chieda un OK a un cambio che non parte.
    if (built && built.modelloFunzione) {
      const v = await require('../costoModelli').verificaCambio(built.modelloFunzione, { Defaults: require('../defaultsStore') });
      if (v.rifiuto) return { executed: false, kept: false, output: { error: v.rifiuto, rifiuto: true, ...(v.perModello ? { perModello: v.perModello } : {}) } };
      if (v.costo) action._costoModello = v.costo;
      if (v.attuale) action._modelloAttuale = v.attuale;
      if (v.catene && typeof v.catene === 'object') action._cateneModello = v.catene;
    }
    if (built && built.elenco) {
      const r = global.SN_PREF.applicaElenco(built.elenco, await Storage.getSettings());
      if (r.invariato) action._invariato = r.invariato;
      // #947.3 — «togli» una cartella dove l'utente ha cercato una volta: non è nell'elenco, ma c'è da dimenticare.
      if (r.invariato && built.elenco.percorso === 'documenti.cartelle' && built.elenco.op === 'togli'
        && (await require('../documentiIndice').occasionaliFra(built.elenco.voci)).length) delete action._invariato;
      // #947 — una cartella dei documenti che non c'è non entra nell'elenco: si dice subito, senza chiedere un OK a vuoto.
      if (!r.invariato && built.elenco.percorso === 'documenti.cartelle' && built.elenco.op !== 'togli') {
        const mancanti = await require('../documentiIndice').cartelleMancanti(built.elenco.voci);
        if (mancanti.length) {
          action._invariato = `${mancanti.map((m) => `«${m}»`).join(', ')} non ${mancanti.length > 1 ? 'sono cartelle' : 'è una cartella'} `
            + 'di questo computer: controlla il percorso';
        }
      }
    }
  } catch (_) {}
  return null;
}

// «Metti Screenshot in cima alla barra»: l'icona detta col nome del menu diventa il suo id prima del registro, così
// popup, esito e diario dicono quella giusta.
async function preparaSpostaIcona(action) {
  if (!globalThis.SN_DISPOSIZIONE_ICONE) return;
  const id = globalThis.SN_DISPOSIZIONE_ICONE.risolvi(action.icona ?? action.id, action.contesto);
  if (id) { action.icona = id; delete action.id; }
}

// Il livello di un annullo è quello del cambio che rimette: lo legge il main dal registro, sempre,
// sopra qualunque valore arrivato con l'azione. «L'ultimo» si cerca una volta sola: al sì vale il cambio che la domanda ha
// nominato, anche se intanto ne è arrivato un altro (#3783).
async function preparaAnnullaCambio(action, { sender, confirmed, perEsecuzione }) {
  const nominato = String((confirmed && (bersagliMostrati(sender, action) || {}).idCambio) || '') || idDelCambio(action);
  const bersaglio = await Registro.livelloDi(nominato);
  if (confirmed && !nominato && bersaglio) perEsecuzione.richiedi = 'Rifaccio la domanda: quella di prima non diceva quale cambio avrei rimesso com\'era.';
  action._idCambio = nominato || (bersaglio ? bersaglio.id : '');
  action._livelloCambio = bersaglio ? bersaglio.livello : 1;
  action._fraseCambio = bersaglio ? bersaglio.frase : '';
  action._fraseCambioParti = bersaglio && bersaglio.parti ? bersaglio.parti : null;
  action._allentaCambio = !bersaglio || bersaglio.allenta !== false;
  action._doveCambio = bersaglio && action._allentaCambio ? String(bersaglio.dove || '') : '';
}

// #1619 — il ripristino pesa quanto quello che cambierebbe adesso: lo legge il main, sempre, sopra qualunque
// valore arrivato col modello; all'OK si rilegge, e si conferma quello che poi si scrive.
async function preparaPulsantePreferenze(action) {
  delete action._ripristino;
  const P = globalThis.SN_PULSANTI_PREFERENZE;
  if (P && P.pulsanteDi(action) === 'ripristina_tutto') action._ripristino = await anteprimaRipristino();
}

// L'indirizzo di un sito da mettere nella home sta di solito in `elemento`: qui prende il nome che la porta delle uscite,
// il riquadro e il rifiuto leggono, già completo di «https://».
async function indirizzoPerLaBarra(action) {
  const sito = globalThis.SN_BARRA_SITI ? globalThis.SN_BARRA_SITI.sitoDaMettere(action) : '';
  if (!sito) return;
  action.url = sito;
  action.indirizzo = sito;
}

// #3487 — la cosa che il modello sta per segnalare può essere già in una versione uscita: si dice, non si segnala.
async function segnalazioneGiaInArrivo(action, { confirmed, domanda, parole, richiesta }) {
  if (confirmed || action._proposta === true) return null;
  const { titolo, testo } = globalThis.SN_ALLEGATI_SEGNALAZIONE.campi(action);
  const chiesto = [domanda, richiesta, parole].flat().find((x) => typeof x === 'string' && x.trim()) || '';
  const c = await require('../novitaInArrivo').risponde([chiesto, titolo, testo], { richiesta: chiesto });
  if (!c) return null;
  const { FRASE } = globalThis.SN_NOVITA_IN_ARRIVO;
  return {
    executed: false, kept: false, no: true,
    error: `non serve, è già nella ${c.versione}, uscita e non ancora installata: «${c.testo}». Comincia la risposta con «${FRASE}» e non proporre altre segnalazioni`,
    output: { error: `è già nella ${c.versione}`, rifiuto: true, no: true, inArrivo: c },
  };
}

// Una mossa della home chiesta a parole vale per il Ctrl+Z della home come una del mouse (#4310). Un ritorno no, e quelle
// che cambiano tutta la disposizione lo dicono già con `tornate`.
const TORNA_INDIETRO = ['annulla', 'ripristina', 'annulla_ripristino'];
const colCtrlZ = (azione) => async (action, opzioni) => {
  const Home = require('../carteHome');
  const prima = Home.ultimaMossa();
  const esito = await azione(action, opzioni);
  const op = String(action.operazione ?? action.op ?? '').trim().toLowerCase();
  if (Home.ultimaMossa() !== prima && !TORNA_INDIETRO.includes(op)) annunciaCarteHome(await Home.leggi(), opzioni.sender, { aParole: true });
  return esito;
};

const PRIMA_DELL_USCITA = {
  BARRA_SITI: indirizzoPerLaBarra,
  // #1669 — prima della porta e del riquadro: l'utente approva il testo già ripulito.
  INVIA_FEEDBACK: async (action, opzioni) => { await segnalazioneSenzaPersona(action); return segnalazioneGiaInArrivo(action, opzioni); },
  IMPOSTA_ESTETICA: preparaImpostaEstetica,
  IMPOSTA_PREFERENZA: preparaImpostaPreferenza,
};

const PREPARA = {
  SPOSTA_ICONA: preparaSpostaIcona,
  ANNULLA_CAMBIO: preparaAnnullaCambio,
  PULSANTE_PREFERENZE: preparaPulsantePreferenze,
};

module.exports = {
  ONBOARDING: azioneOnboarding,
  INVIA_FEEDBACK: azioneInviaFeedback,
  IMPOSTA_PREFERENZA: azioneImpostaPreferenza,
  IMPOSTA_ESTETICA: azioneImpostaEstetica,
  LEGGI_TRASPARENZA: azioneLeggiTrasparenza,
  LEGGI_IMPOSTAZIONI: azioneLeggiImpostazioni,
  TOGLI_PERMESSO_SITO: azioneTogliPermessoSito,
  CAPACITA_DETTAGLIO: azioneCapacitaDettaglio,
  ANNULLA_CAMBIO: azioneAnnullaCambio,
  SPOSTA_ICONA: azioneSpostaIcona,
  PANNELLO_APP: colCtrlZ(azionePannelloApp),
  CARTA_HOME: colCtrlZ(azioneCartaHome),
  BARRA_SITI: colCtrlZ(azioneBarraSiti),
  PULSANTE_PREFERENZE: azionePulsantePreferenze,
  ACCOUNT: azioneAccount,
  primaDellUscita: PRIMA_DELL_USCITA,
  prepara: PREPARA,
};
