// Chat pura (#1381): la conversazione come DATI, le sue modifiche e cosa vede ogni modello. Logica pura: l'I/O sta in
// src/main/services/chatPura.js, la pagina in src/pages/chatpura/. Un modello vede solo questa conversazione e solo le
// sue risposte, mai la memoria di Filo né un prompt di sistema. Prove: tests/unit/chatPura.test.mjs.

(function (global) {
  'use strict';

  // Tetti di sicurezza, non d'uso: oltre si rifiuta col numero, niente taglio.
  const MAX_MODELLI = 8;
  const MAX_DOMANDA = 200000;
  const MAX_TURNI = 2000;
  const MAX_TITOLO = 200;
  const MAX_RISPOSTA = 2000000;
  const MAX_TENTATIVI = 50;

  const STATI = ['attesa', 'ok', 'errore', 'fermata', 'interrotta'];

  // Un modello del catalogo del router scritto per indirizzo («produttore/modello»): le voci del registro hanno un
  // nome senza barra. Il nome di passaggio non è un modello: la voce che lo porta esiste solo per una chiamata.
  const ID_CATALOGO = /^[a-z0-9][a-z0-9._-]{0,80}\/[a-z0-9][a-z0-9._:+-]{0,120}$/i;
  const NOME_DI_PASSAGGIO = 'chat-pura-scelto';

  const str = (v) => (typeof v === 'string' ? v : '');
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const oggetto = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

  function eDelCatalogo(ref) { return ID_CATALOGO.test(str(ref)); }

  // La voce con cui chiamare `ref`: quella del registro, o una di passaggio per un modello del catalogo. null se `ref`
  // non è né l'uno né l'altro (una voce tolta dal registro): la chiamata si ferma invece di scegliere da sé.
  function registroCon(ref, registro) {
    const r = str(ref).trim();
    const reg = oggetto(registro) || {};
    if (!r || r === NOME_DI_PASSAGGIO) return null;
    if (Object.prototype.hasOwnProperty.call(reg, r) && oggetto(reg[r])) return { ref: r, registro: reg };
    if (!eDelCatalogo(r)) return null;
    return { ref: NOME_DI_PASSAGGIO, registro: { ...reg, [NOME_DI_PASSAGGIO]: { label: r, provider: 'openrouter', model: r } } };
  }

  function modelloPulito(m) {
    const o = oggetto(m);
    const ref = str(o ? o.ref : m).trim();
    if (!ref || ref.length > 220) return null;
    return { ref, nome: str(o && o.nome).trim().slice(0, 200) || ref };
  }

  function modelliPuliti(lista) {
    const out = [];
    const visti = new Set();
    for (const m of Array.isArray(lista) ? lista : []) {
      const p = modelloPulito(m);
      if (!p || visti.has(p.ref)) continue;
      visti.add(p.ref);
      out.push(p);
    }
    return out;
  }

  // Una risposta è il tentativo scelto (quello che il modello rilegge) più i `precedenti`, gli altri tentativi dello
  // stesso modello alla stessa domanda: «Rifai la risposta» non butta via quella già pagata.
  function rispostaPulita(r, conPrecedenti = true) {
    const o = oggetto(r);
    if (!o) return null;
    const stato = STATI.includes(o.stato) ? o.stato : 'interrotta';
    const out = { stato, testo: str(o.testo).slice(0, MAX_RISPOSTA), at: num(o.at), nato: num(o.nato, num(o.at)) };
    if (o.tentativo) out.tentativo = str(o.tentativo).slice(0, 40);
    if (o.primaDi) out.primaDi = str(o.primaDi).slice(0, 40);
    if (o.errore) out.errore = str(o.errore).slice(0, 2000);
    if (o.codice) out.codice = str(o.codice).slice(0, 80);
    if (o.servitoDa) out.servitoDa = str(o.servitoDa).slice(0, 200);
    if (o.modello) out.modello = str(o.modello).slice(0, 220);
    if (o.tagliata === true) out.tagliata = true;
    if (o.ragionamento) out.ragionamento = str(o.ragionamento).slice(0, MAX_RISPOSTA);
    if (conPrecedenti && Array.isArray(o.precedenti) && o.precedenti.length) {
      out.precedenti = o.precedenti.map((p) => rispostaPulita(p, false)).filter(Boolean).slice(-MAX_TENTATIVI)
        .sort((a, b) => a.nato - b.nato);
    }
    return out;
  }

  // Tutti i tentativi di una risposta, dal primo all'ultimo; quello scelto è fra loro.
  function tentativiDi(r) {
    const o = rispostaPulita(r);
    if (!o) return [];
    const { precedenti, ...scelto } = o;
    return [...(precedenti || []), scelto].sort((a, b) => a.nato - b.nato);
  }

  function turnoPulito(t) {
    const o = oggetto(t);
    if (!o || !str(o.id) || !str(o.domanda)) return null;
    const risposte = {};
    for (const [ref, r] of Object.entries(oggetto(o.risposte) || {})) {
      const p = rispostaPulita(r);
      if (p && ref) risposte[ref] = p;
    }
    return { id: str(o.id), domanda: str(o.domanda).slice(0, MAX_DOMANDA), at: num(o.at), fuori: o.fuori === true, risposte };
  }

  // Quello che arriva dallo storage o da una pagina diventa una conversazione ben formata, o null.
  function pulisci(c) {
    const o = oggetto(c);
    if (!o || !str(o.id)) return null;
    const turni = (Array.isArray(o.turni) ? o.turni : []).map(turnoPulito).filter(Boolean).slice(0, MAX_TURNI);
    return {
      id: str(o.id),
      titolo: str(o.titolo).trim().slice(0, MAX_TITOLO),
      creata: num(o.creata),
      aggiornata: num(o.aggiornata, num(o.creata)),
      modelli: modelliPuliti(o.modelli).slice(0, MAX_MODELLI),
      turni,
      eliminata: o.eliminata ? num(o.eliminata) : null,
      // La memoria di Filo arriva ai modelli solo se l'utente l'ha data a questa conversazione.
      memoria: o.memoria === true,
    };
  }

  function nuova({ id, modelli, ora, memoria }) {
    return pulisci({ id, titolo: '', creata: ora, aggiornata: ora, modelli: modelli || [], turni: [], eliminata: null, memoria: memoria === true });
  }

  const trovaRisposta = (c, turnoId, ref) => {
    const i = c.turni.findIndex((t) => t.id === str(turnoId));
    return { i, r: i >= 0 ? c.turni[i].risposte[ref] : null };
  };
  const conRisposta = (c, i, ref, r) => {
    const turni = c.turni.slice();
    turni[i] = { ...turni[i], risposte: { ...turni[i].risposte, [ref]: r } };
    return turni;
  };

  const rifiuto = (errore, extra) => ({ ok: false, errore, ...(extra || {}) });

  // Le modifiche fatte dalla pagina. Il turno, la domanda e le risposte li scrive solo il main (aggiungiTurno,
  // scriviRisposta): la pagina non può mettere in bocca a un modello una risposta che non ha dato.
  function applica(conv, op, ora) {
    const c = pulisci(conv);
    const o = oggetto(op) || {};
    if (!c) return rifiuto('non_trovata');
    const fatto = (x) => ({ ok: true, conv: { ...x, aggiornata: ora } });
    switch (o.op) {
      case 'rinomina': {
        const titolo = str(o.titolo).replace(/\s+/g, ' ').trim();
        if (titolo.length > MAX_TITOLO) return rifiuto('titolo_lungo', { max: MAX_TITOLO });
        return fatto({ ...c, titolo });
      }
      case 'modelli': {
        const modelli = modelliPuliti(o.modelli);
        if (modelli.length > MAX_MODELLI) return rifiuto('troppi_modelli', { max: MAX_MODELLI });
        return fatto({ ...c, modelli });
      }
      case 'contesto': {
        const i = c.turni.findIndex((t) => t.id === str(o.turno));
        if (i < 0) return rifiuto('turno_non_trovato');
        const turni = c.turni.slice();
        turni[i] = { ...turni[i], fuori: o.dentro === false };
        return fatto({ ...c, turni });
      }
      case 'elimina': return fatto({ ...c, eliminata: ora });
      case 'ripristina': return fatto({ ...c, eliminata: null });
      case 'memoria': return fatto({ ...c, memoria: o.acceso === true });
      // Il tentativo mostrato diventa quello che il modello rilegge; gli altri restano fra i precedenti.
      case 'tentativo': {
        const ref = str(o.modello);
        const { i, r } = trovaRisposta(c, o.turno, ref);
        if (!r) return rifiuto('turno_non_trovato');
        if (r.stato === 'attesa') return rifiuto('in_corso');
        const tutti = tentativiDi(r);
        const scelto = tutti.find((x) => x.tentativo && x.tentativo === str(o.tentativo));
        if (!scelto) return rifiuto('tentativo_non_trovato');
        const precedenti = tutti.filter((x) => x !== scelto);
        const { primaDi: _p, ...mostrato } = scelto;
        return fatto({ ...c, turni: conRisposta(c, i, ref, { ...mostrato, ...(precedenti.length ? { precedenti } : {}) }) });
      }
      default: return rifiuto('operazione');
    }
  }

  // Il turno nuovo, con una risposta in attesa per ogni modello della conversazione.
  function aggiungiTurno(conv, { id, domanda, ora }) {
    const c = pulisci(conv);
    if (!c) return rifiuto('non_trovata');
    if (c.eliminata) return rifiuto('eliminata');
    const testo = str(domanda).trim();
    if (!testo) return rifiuto('vuota');
    if (testo.length > MAX_DOMANDA) return rifiuto('domanda_lunga', { max: MAX_DOMANDA, lunghezza: testo.length });
    if (!c.modelli.length) return rifiuto('nessun_modello');
    if (c.turni.length >= MAX_TURNI) return rifiuto('troppi_turni', { max: MAX_TURNI });
    const risposte = {};
    for (const m of c.modelli) risposte[m.ref] = { stato: 'attesa', testo: '', at: ora, nato: ora, tentativo: `${ora}-0` };
    const turno = { id: str(id), domanda: testo, at: ora, fuori: false, risposte };
    return { ok: true, turno, conv: { ...c, turni: [...c.turni, turno], aggiornata: ora } };
  }

  // Un tentativo nuovo del modello `ref` al turno (Riprova, Rifai, o un modello aggiunto dopo). Quello di prima resta
  // fra i precedenti se ha scritto qualcosa; un errore senza testo no, non c'è niente da rileggere.
  function inAttesa(conv, turnoId, ref, ora) {
    const c = pulisci(conv);
    if (!c) return rifiuto('non_trovata');
    const { i, r } = trovaRisposta(c, turnoId, ref);
    if (i < 0) return rifiuto('turno_non_trovato');
    if (!c.modelli.some((m) => m.ref === ref)) return rifiuto('modello_assente');
    let precedenti = [];
    let primaDi = '';
    if (r) {
      const { precedenti: prima, primaDi: _p, ...vecchio } = r;
      const stato = vecchio.stato === 'attesa' ? 'interrotta' : vecchio.stato;
      const tiene = Boolean(vecchio.testo.trim());
      if (tiene) primaDi = vecchio.tentativo || `${vecchio.nato}-v`;
      precedenti = [...(prima || []), ...(tiene ? [{ ...vecchio, stato, tentativo: primaDi }] : [])];
    }
    if (precedenti.length >= MAX_TENTATIVI) return rifiuto('troppi_tentativi', { max: MAX_TENTATIVI });
    const tentativo = `${ora}-${precedenti.length}`;
    // `primaDi`: il tentativo che era mostrato, quello che l'Annulla rimette.
    const nuovo = { stato: 'attesa', testo: '', at: ora, nato: ora, tentativo, ...(primaDi ? { primaDi } : {}), ...(precedenti.length ? { precedenti } : {}) };
    return { ok: true, tentativo, conv: { ...c, turni: conRisposta(c, i, ref, nuovo), aggiornata: ora } };
  }

  // Annulla di un «Rifai»: il tentativo `tentativo` se ne va e torna quello che era mostrato prima.
  function scartaTentativo(conv, turnoId, ref, tentativo, ora) {
    const c = pulisci(conv);
    if (!c) return rifiuto('non_trovata');
    const { i, r } = trovaRisposta(c, turnoId, ref);
    if (!r) return rifiuto('turno_non_trovato');
    if (r.tentativo !== str(tentativo)) return rifiuto('tentativo_non_trovato');
    if (!r.precedenti || !r.precedenti.length) return rifiuto('nessun_precedente');
    const k = r.primaDi ? r.precedenti.findIndex((p) => p.tentativo === r.primaDi) : -1;
    const quale = k >= 0 ? k : r.precedenti.length - 1;
    const precedenti = r.precedenti.filter((_, k) => k !== quale);
    const torna = { ...r.precedenti[quale], ...(precedenti.length ? { precedenti } : {}) };
    return { ok: true, conv: { ...c, turni: conRisposta(c, i, ref, torna), aggiornata: ora } };
  }

  // La risposta di un tentativo. Se nel frattempo il tentativo è stato annullato o sostituito, non si scrive: un «Ferma»
  // arrivato tardi non deve rimettere in cima una risposta scartata.
  function scriviRisposta(conv, turnoId, ref, risposta, ora, tentativo) {
    const c = pulisci(conv);
    if (!c) return rifiuto('non_trovata');
    const { i, r: prima } = trovaRisposta(c, turnoId, ref);
    if (i < 0) return rifiuto('turno_non_trovato');
    if (tentativo && prima && prima.tentativo && prima.tentativo !== str(tentativo)) return rifiuto('tentativo_superato');
    const r = rispostaPulita({
      ...risposta, at: ora, nato: prima ? prima.nato : ora,
      ...(prima && prima.tentativo ? { tentativo: prima.tentativo } : {}),
      ...(prima && prima.primaDi ? { primaDi: prima.primaDi } : {}),
      ...(prima && prima.precedenti ? { precedenti: prima.precedenti } : {}),
    });
    return { ok: true, conv: { ...c, turni: conRisposta(c, i, ref, r), aggiornata: ora } };
  }

  // Il riferimento a una conversazione trascinata in una chat (SN_RIFERIMENTI_CHAT): le domande che sono nel contesto,
  // ognuna con le risposte che i modelli le hanno dato. Oltre il tetto del riferimento restano le domande più recenti, e
  // il testo dice quante prime ne mancano: un taglio in coda perderebbe proprio le ultime risposte.
  function riferimentoDi(conv) {
    const c = pulisci(conv);
    if (!c) return null;
    const Rif = global.SN_RIFERIMENTI_CHAT;
    const blocchi = [];
    for (const t of c.turni) {
      if (t.fuori) continue;
      const righe = [`Domanda: ${t.domanda}`];
      for (const m of c.modelli) {
        const r = t.risposte[m.ref];
        if (r && ['ok', 'fermata'].includes(r.stato) && r.testo.trim()) righe.push(`Risposta di ${m.nome}: ${r.testo}`);
      }
      blocchi.push(righe.join('\n'));
    }
    const titolo = titoloDi(riepilogo(c)) || 'Conversazione nuova';
    if (!blocchi.length) return { titolo, testo: '(nessuna domanda)' };
    const max = Rif ? Rif.MAX : Infinity;
    let tenuti = 0;
    let lunghezza = 0;
    for (let i = blocchi.length - 1; i >= 0; i--) {
      const l = blocchi[i].length + (tenuti ? 2 : 0);
      if (tenuti && lunghezza + l + 200 > max) break;
      lunghezza += l;
      tenuti += 1;
    }
    const via = blocchi.length - tenuti;
    const mancano = via === 1 ? 'La prima domanda di questa conversazione non ci sta' : `Le prime ${via} domande di questa conversazione non ci stanno`;
    const testa = via ? `[${mancano}: qui ci sono le ultime ${tenuti}.]\n\n` : '';
    return { titolo, testo: testa + blocchi.slice(via).join('\n\n') };
  }

  // Cosa manda il modello `ref` al turno `turnoId`: le domande prima, ciascuna con la SUA risposta, e la domanda del
  // turno. I turni tolti dal contesto non ci sono; nemmeno quelli a cui `ref` non ha risposto (era fuori dalla
  // conversazione, o la risposta è fallita), così un modello non legge come sua la risposta di un altro.
  function messaggiPer(conv, turnoId, ref) {
    const c = pulisci(conv);
    if (!c) return [];
    const i = c.turni.findIndex((t) => t.id === str(turnoId));
    if (i < 0) return [];
    const out = [];
    for (const t of c.turni.slice(0, i)) {
      if (t.fuori) continue;
      const r = t.risposte[ref];
      if (!r || !['ok', 'fermata'].includes(r.stato) || !r.testo.trim()) continue;
      out.push({ role: 'user', content: t.domanda }, { role: 'assistant', content: r.testo });
    }
    out.push({ role: 'user', content: c.turni[i].domanda });
    return out;
  }

  // Una risposta in attesa che nessuno sta più scrivendo (Filo chiuso a metà) si legge come interrotta.
  function perLettura(conv, inVolo) {
    const c = pulisci(conv);
    if (!c) return null;
    const vivo = typeof inVolo === 'function' ? inVolo : () => false;
    return {
      ...c,
      turni: c.turni.map((t) => {
        let cambiato = false;
        const risposte = {};
        for (const [ref, r] of Object.entries(t.risposte)) {
          if (r.stato === 'attesa' && !vivo(c.id, t.id, ref)) { risposte[ref] = { ...r, stato: 'interrotta' }; cambiato = true; } else risposte[ref] = r;
        }
        return cambiato ? { ...t, risposte } : t;
      }),
    };
  }

  // La riga dell'elenco: il titolo scritto, o la prima domanda.
  function riepilogo(conv) {
    const c = pulisci(conv);
    if (!c) return null;
    const prima = c.turni.length ? senzaRiferimenti(c.turni[0].domanda).replace(/\s+/g, ' ').trim() : '';
    return {
      id: c.id, titolo: c.titolo, primaDomanda: prima.slice(0, 300), aggiornata: c.aggiornata, creata: c.creata,
      modelli: c.modelli, turni: c.turni.length, eliminata: c.eliminata, memoria: c.memoria,
    };
  }

  // Una domanda fatta coi soli riferimenti trascinati si legge coi loro titoli, non col testo che il modello riceve.
  function senzaRiferimenti(domanda) {
    const Rif = global.SN_RIFERIMENTI_CHAT;
    if (!Rif) return domanda;
    const p = Rif.separa(domanda);
    return p.testo.trim() || p.riferimenti.map((x) => `«${x.titolo}»`).join(', ') || domanda;
  }

  function titoloDi(r) {
    return (r && (r.titolo || r.primaDomanda)) || '';
  }

  global.SN_CHAT_PURA = {
    MAX_MODELLI, MAX_DOMANDA, MAX_TURNI, MAX_TITOLO, MAX_TENTATIVI, NOME_DI_PASSAGGIO,
    eDelCatalogo, registroCon, pulisci, nuova, applica, aggiungiTurno, inAttesa, scartaTentativo, scriviRisposta,
    tentativiDi, messaggiPer, perLettura, riepilogo, titoloDi, riferimentoDi,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
