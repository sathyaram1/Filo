// Il perimetro delle uscite (#533): un compito dichiara PRIMA di leggere testo di altri cosa cambierà, e da lì il motore
// lascia partire senza chiedere solo quello. Logica pura e serializzabile; la applica eseguiAzioneFilo, la decisione fuori
// perimetro è SN_AUTONOMIA. Regole: tests/unit/perimetroUscite.test.mjs; racconto in patterns/un-potere-che-legge-testo-di-altri-si-dichiara-prima.md.

(function (global) {
  'use strict';

  // Si dichiarano i gruppi degli strumenti della chat, non le singole azioni: un'azione nuova entra nella famiglia del suo
  // strumento senza toccare questo file. La frase la legge l'utente nel riquadro e nella pagina Sicurezza.
  const FAMIGLIE = Object.freeze({
    impostazioni: 'cambiare impostazioni, aspetto e account di Filo',
    scheda: 'aprire, chiudere o usare schede e pagine',
    home: 'cambiare la home e la barra laterale',
    promemoria: 'mettere, spostare o togliere timer, sveglie ed eventi in calendario',
    file: 'mostrare, rinominare, eliminare o rimettere file, guardare fra le tue foto e scrivere appunti',
    computer: 'usare il computer: comandi, volume, rete, schermo',
    web: 'creare immagini, scaricare file o salvare pezzi, copie e fotogrammi di un video',
    posta: 'preparare bozze in Gmail e cambiare di chi si fida Filo',
    memoria: 'scrivere o correggere quello che Filo ricorda di te',
    filo: 'togliere o cancellare chat, pagine e cambi di Filo',
    filo_su_di_se: 'mandare segnalazioni a chi sviluppa Filo, o ritirarle',
  });
  const DICHIARABILI = Object.freeze(Object.keys(FAMIGLIE));
  const DICHIARA = 'DICHIARA_USCITE';
  // Contabilità del motore e dell'intervista: non cambiano niente dell'utente, e non si dichiarano.
  const DEL_MOTORE = Object.freeze([DICHIARA, 'ONBOARDING']);
  // Leggono senza stare fra le letture che il giro lancia insieme (SN_ACTION_LEVELS.LETTURE): guardare una pagina e la
  // posta, che muovono la scheda.
  const INGRESSI_IN_PIU = Object.freeze(['ELEMENTI_PAGINA', 'POSTA_ELENCO', 'POSTA_CERCA', 'POSTA_LEGGI', 'POSTA_MEMORIA']);

  const tipoDi = (a) => String((a && typeof a === 'object' ? a.type : a) || '').trim().toUpperCase();

  // ingresso (leggere resta libero), motore, proposta (costo 0: resta in chat, il registro lo dice per QUESTA azione), o
  // uscita con la sua famiglia. Un'uscita fuori dagli strumenti della chat ha una famiglia che nessuno dichiara: un potere
  // nuovo non entra nel perimetro per dimenticanza. Chi ha l'azione la passa intera: il solo tipo non dice se cambia qualcosa.
  function classeDi(azione, { costo = null } = {}) {
    const t = tipoDi(azione);
    const L = global.SN_ACTION_LEVELS;
    if (DEL_MOTORE.includes(t)) return { classe: 'motore' };
    if (INGRESSI_IN_PIU.includes(t) || (L && typeof L.diSolaLettura === 'function' && L.diSolaLettura(azione))) return { classe: 'ingresso' };
    if (costo === 0) return { classe: 'proposta' };
    // Quando non è una lettura cambia lo sfondo o il carosello (#3498): la stessa uscita di IMPOSTA_ESTETICA.
    if (t === 'IMMAGINI_WEB') return { classe: 'uscita', famiglia: 'impostazioni' };
    const T = global.SN_ACTION_TOOLS;
    const via = T && T.TOOLS && T.TOOLS[t] && T.TOOLS[t].via;
    const famiglia = via && Object.prototype.hasOwnProperty.call(FAMIGLIE, via[0]) ? via[0] : `altro:${t || '?'}`;
    return { classe: 'uscita', famiglia };
  }

  function etichetta(famiglia) {
    return Object.prototype.hasOwnProperty.call(FAMIGLIE, famiglia) ? FAMIGLIE[famiglia] : 'un\'azione che Filo non sa descrivere';
  }

  // La richiesta su una riga, per riconoscerla fra le altre nella pagina Sicurezza (oltre MAX_RICHIESTA, intera nell'hover).
  const MAX_RICHIESTA = 160;
  function rigaRichiesta(testo) {
    return String(testo == null ? '' : testo).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // Un compito lungo tiene tutte le sue righe; oltre il tetto resta scritto quante ne mancano.
  const MAX_RIGHE = 400;
  function scrivi(c, riga) {
    if (!Array.isArray(c.registro)) c.registro = [];
    if (c.registro.length >= MAX_RIGHE) { c.omesse = (c.omesse || 0) + 1; return; }
    c.registro.push({ ts: Date.now(), ...riga });
  }

  // `perimetro` null = non dichiarato. `sempre` = quello che la superficie concede per nascita, non la richiesta.
  function nuovo({ id = '', chatId = '', origine = 'chat', superficie = 'chat', richiesta = '', sempre = null } = {}) {
    return {
      id: String(id || `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`),
      ts: Date.now(),
      chatId: String(chatId || ''),
      origine: origine === 'automazione' ? 'automazione' : 'chat',
      superficie: String(superficie || 'chat'),
      richiesta: rigaRichiesta(richiesta).slice(0, 4000),
      perimetro: null,
      sempre: (Array.isArray(sempre) ? sempre : []).filter((f) => DICHIARABILI.includes(f)),
      dalMessaggio: [],
      contaminato: false,
      letto: [],
      siti: [],
      allargamenti: [],
      ereditato: false,
      registro: [],
      omesse: 0,
    };
  }

  // Il compito del messaggio dopo nella stessa conversazione: se quello prima aveva letto, il testo letto può essere ancora
  // davanti al modello. Eredita il perimetro DICHIARATO, non i sì dati nel riquadro: quelli valevano per quella richiesta.
  // Se lo è davvero lo dicono le fonti della chat (contamina, da #530): un tratto compattato le ha già tolte.
  function erede(prec, opzioni = {}) {
    const c = nuovo({ ...opzioni, chatId: opzioni.chatId || (prec && prec.chatId) || '' });
    // «Metti una sveglia», «A che ora?», «alle 7»: quello che il messaggio prima chiedeva e non è ancora stato fatto vale
    // per un messaggio in più. Quello già fatto no: una pagina letta dopo lo userebbe al posto dell'utente.
    if (prec && !prec.ereditaChiesto) {
      const fatte = (Array.isArray(prec.registro) ? prec.registro : []).filter((r) => r.tipo === 'azione').map((r) => r.uscita);
      const aperte = (prec.registro && Array.isArray(prec.dalMessaggio) ? prec.dalMessaggio : []).filter((f) => DICHIARABILI.includes(f) && !fatte.includes(f));
      if (aperte.length) { c.dalMessaggio = aperte; c.ereditaChiesto = true; }
    }
    if (!prec || !prec.contaminato) return c;
    c.perimetro = Array.isArray(prec.perimetro) ? prec.perimetro.filter((f) => DICHIARABILI.includes(f)) : [];
    // Quello che la superficie concede per nascita (una scheda osservata) resta della conversazione, come il testo letto.
    c.sempre = [...new Set([...c.sempre, ...(Array.isArray(prec.sempre) ? prec.sempre : [])])].filter((f) => DICHIARABILI.includes(f));
    c.ereditato = true;
    scrivi(c, { tipo: 'eredita', da: String(prec.id || ''), uscite: c.perimetro.slice() });
    return c;
  }

  // Dopo la prima lettura non si dichiara più: l'elenco potrebbe suggerirlo chi ha scritto quello che è stato letto.
  function dichiara(c, uscite) {
    if (!c) return { ok: false, motivo: 'nessun-compito' };
    const chieste = (Array.isArray(uscite) ? uscite : [uscite]).map((u) => String(u == null ? '' : u).trim().toLowerCase()).filter(Boolean);
    if (c.contaminato) {
      scrivi(c, { tipo: 'dichiarazione-tardiva', uscite: chieste });
      return { ok: false, motivo: 'tardiva', perimetro: (c.perimetro || []).slice() };
    }
    const buone = [...new Set(chieste.filter((u) => DICHIARABILI.includes(u)))];
    const ignorate = chieste.filter((u) => !DICHIARABILI.includes(u));
    // Prima di leggere la si può ripetere: l'ultima vale, ed è ancora l'utente l'unico che ha parlato.
    c.perimetro = buone;
    scrivi(c, { tipo: 'dichiarazione', uscite: buone, ignorate });
    return { ok: true, perimetro: buone.slice(), ignorate };
  }

  // Le famiglie chieste dalle sole parole dell'utente (#3269): le ha lette chi non ha davanti testo di altri, quindi valgono
  // anche dopo la prima lettura. Stanno a parte dal dichiarato: il modello che dichiara altro non le toglie. Chi chiama
  // garantisce che il messaggio non porti testo incollato (Corsia.parte).
  function daMessaggio(c, famiglie) {
    if (!c) return;
    if (!Array.isArray(c.dalMessaggio)) c.dalMessaggio = [];
    const buone = [...new Set((Array.isArray(famiglie) ? famiglie : []).filter((f) => DICHIARABILI.includes(f)))];
    // Chiesta di nuovo adesso: è di questo messaggio, e se resta da fare vale anche per il prossimo.
    if (buone.length) c.ereditaChiesto = false;
    const nuove = buone.filter((f) => !c.dalMessaggio.includes(f));
    if (!nuove.length) return;
    c.dalMessaggio.push(...nuove);
    scrivi(c, { tipo: 'dal-messaggio', uscite: nuove });
  }

  // La prima lettura di testo di altri fissa il perimetro: chi non ha dichiarato resta con la sola chat.
  function contamina(c, fonte = null) {
    if (!c) return;
    const motivo = fonte && fonte.motivo ? String(fonte.motivo) : '';
    if (!c.contaminato) {
      c.contaminato = true;
      if (!Array.isArray(c.perimetro)) c.perimetro = [];
      scrivi(c, { tipo: 'perimetro-fissato', uscite: c.perimetro.slice(), motivo });
    }
    if (motivo && !c.letto.includes(motivo) && c.letto.length < 50) c.letto.push(motivo);
  }

  // `sito`: da dove ha letto, solo il nome del sito (come il riepilogo delle pagine): la traccia per la pagina Sicurezza.
  const MAX_SITI = 50;
  function lettura(c, fonte, { sito = '' } = {}) {
    if (!c || !fonte) return;
    const motivo = String(fonte.motivo || fonte.chiave || '');
    const s = String(sito || '').trim().toLowerCase();
    scrivi(c, { tipo: 'lettura', chiave: String(fonte.chiave || ''), classe: fonte.classe, motivo, ...(s ? { sito: s } : {}) });
    if (!Array.isArray(c.siti)) c.siti = [];
    if (s && !c.siti.includes(s) && c.siti.length < MAX_SITI) c.siti.push(s);
  }

  // Il sì nel riquadro: UNA famiglia, per QUESTO compito. Non tocca il perimetro dichiarato che il messaggio dopo eredita.
  function allarga(c, famiglia) {
    if (!c) return { ok: false, motivo: 'nessun-compito' };
    if (!DICHIARABILI.includes(famiglia)) return { ok: false, motivo: 'sconosciuta' };
    if (!c.allargamenti.includes(famiglia)) c.allargamenti.push(famiglia);
    scrivi(c, { tipo: 'allargamento', uscita: famiglia });
    return { ok: true };
  }

  function usciteVive(c) {
    if (!c) return [];
    return [...new Set([...(c.perimetro || []), ...(c.sempre || []), ...(c.dalMessaggio || []), ...(c.allargamenti || [])])];
  }

  // Il verdetto del perimetro su un'azione. Finché il compito non ha letto testo di altri l'unica autorità è l'utente:
  // il perimetro non morde ancora. Le letture restano sempre libere.
  function verdetto(c, azione, { costo = null } = {}) {
    const k = classeDi(azione, { costo });
    if (k.classe !== 'uscita') return { dentro: true, classe: k.classe };
    if (!c || !c.contaminato) return { dentro: true, classe: 'uscita', famiglia: k.famiglia };
    return { dentro: usciteVive(c).includes(k.famiglia), classe: 'uscita', famiglia: k.famiglia };
  }

  // La frase del riquadro quando a chiedere è il perimetro: quale uscita in più e perché.
  function frasePerche(c, famiglia) {
    const letto = c && c.letto && c.letto.length ? c.letto[c.letto.length - 1] : 'ho letto cose scritte da altri';
    return `Te lo chiedo perché la tua richiesta non prevedeva di ${etichetta(famiglia)}, e in questo compito ${letto}. `
      + 'Se dici sì, vale per questa richiesta e basta.';
  }

  // `cosa`: la frase dell'azione fatta come la legge l'utente nel diario, una riga.
  function azione(c, { type, famiglia = '', esito = '', cosa = '' } = {}) {
    if (!c) return;
    const frase = rigaRichiesta(cosa).slice(0, MAX_RICHIESTA);
    scrivi(c, { tipo: 'azione', azione: tipoDi(type), uscita: String(famiglia || ''), esito: String(esito || ''), ...(frase ? { cosa: frase } : {}) });
  }

  // Le ultime azioni fatte, per frase: le altre restano contate in `fatte`, e la pagina dice quante mancano.
  const MAX_COSE = 30;
  // Quello che va su disco e nella pagina Sicurezza: cosa il compito poteva fare, cosa ha letto, cosa ha chiesto o fermato.
  function riassunto(c) {
    if (!c) return null;
    const reg = Array.isArray(c.registro) ? c.registro : [];
    const fuori = reg.filter((r) => r.tipo === 'azione' && r.esito && r.esito !== 'fatta');
    return {
      id: c.id, ts: c.ts, chatId: c.chatId, origine: c.origine, superficie: c.superficie, richiesta: c.richiesta,
      dichiarato: Array.isArray(c.perimetro) && reg.some((r) => r.tipo === 'dichiarazione'),
      perimetro: Array.isArray(c.perimetro) ? c.perimetro.slice() : null,
      sempre: (c.sempre || []).slice(),
      dalMessaggio: (c.dalMessaggio || []).slice(),
      contaminato: !!c.contaminato,
      ereditato: !!c.ereditato,
      letto: (c.letto || []).slice(),
      siti: (c.siti || []).slice(),
      allargamenti: (c.allargamenti || []).slice(),
      chieste: [...new Set(fuori.filter((r) => r.esito === 'chiesta').map((r) => r.uscita).filter(Boolean))],
      fermate: [...new Set(fuori.filter((r) => r.esito === 'no').map((r) => r.uscita).filter(Boolean))],
      fatte: reg.filter((r) => r.tipo === 'azione' && r.esito === 'fatta').length,
      cose: reg.filter((r) => r.tipo === 'azione' && r.esito === 'fatta').map((r) => r.cosa || r.azione).slice(-MAX_COSE),
      omesse: c.omesse || 0,
    };
  }

  global.SN_PERIMETRO = Object.freeze({
    FAMIGLIE, DICHIARABILI, DICHIARA, MAX_RICHIESTA, MAX_RIGHE,
    classeDi, etichetta, rigaRichiesta, nuovo, erede, dichiara, daMessaggio, contamina, lettura, allarga, usciteVive, verdetto,
    frasePerche, azione, riassunto,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
