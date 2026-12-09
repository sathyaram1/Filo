// Il tratto vivo della chat (SPEC-CONTESTO fase 3): il CONTESTO dell'utente a sezioni, fotografato, e prima di ogni
// messaggio dell'utente quello che è successo dal messaggio prima e le sezioni cambiate. Logica pura: fotografie e
// letture del filo stanno in src/main/services/contestoFilo.js. Sentinella: tests/unit/richiestaChat.test.mjs.

(function (global) {
  'use strict';

  const C = () => global.SN_CONST;
  const P = () => global.SN_CONST.PROMPTS;
  function E() {
    if (!global.SN_ESTERNO && typeof require === 'function') require('./contenutoEsterno.js');
    return global.SN_ESTERNO;
  }
  const stringa = (s) => typeof s === 'string' && s.length > 0;

  // Gruppi `{ testi, fonte }` del testo di altri, uniti per fonte senza doppioni: l'ingresso di CONTESTO_DAI_SITI
  // (urlExfil.js), che ogni sezione e ogni preambolo dichiara col suo `daFuori` (#2305).
  function unisciDaFuori(...liste) {
    const perFonte = new Map();
    for (const g of liste.flat()) {
      if (!g || !Array.isArray(g.testi)) continue;
      const fonte = String(g.fonte || '');
      if (!perFonte.has(fonte)) perFonte.set(fonte, new Set());
      for (const t of g.testi) if (typeof t === 'string' && t.trim()) perFonte.get(fonte).add(t);
    }
    return [...perFonte].filter(([, s]) => s.size).map(([fonte, s]) => ({ testi: [...s], fonte }));
  }
  const conDaFuori = (...liste) => {
    const daFuori = unisciDaFuori(...liste.map((l) => (Array.isArray(l) ? l : [])));
    return daFuori.length ? { daFuori } : {};
  };

  // ── Il CONTESTO dell'utente (blocco 3) ─────────────────────────────────────
  // Una sezione: `chiave`, `testo`, `confronto` (cosa deve cambiare perché la chat la riceva di nuovo), `righe` (la
  // memoria, che si confronta riga per riga), `perId` (i file, per id), `rifai` (un cambio rifà la fotografia),
  // `daFuori` (il testo di altri che porta, per le uscite).
  const RIGHE_NEUTRE = /^(PROFILO UTENTE:|PREFERENZE:|\(vuoto\))$/;

  function righeMemoria({ profilo, preferenze, espansioni }) {
    return [profilo, preferenze, espansioni]
      .flatMap((t) => String(t || '').split('\n'))
      .map((r) => r.trim())
      .filter((r) => r && !RIGHE_NEUTRE.test(r));
  }

  function sezioniUtente({
    sistema, capacita = '', stile = '', modelName = '', profilo = '', preferenze = '', espansioni = '',
    statoSezioni = null, stato = '', cambi = '', files = '', filesList = null, filo = '', terminale = null,
    versione = null,
  } = {}) {
    const out = [];
    const metti = (chiave, testo, extra = {}) => {
      const t = String(testo || '').trim();
      if (t) out.push({ chiave, testo: t, ...extra });
    };
    metti('COMPUTER', P().filoChatComputer(sistema, terminale));
    metti('VERSIONE', versione ? P().filoChatVersione(versione) : '', { rifai: true });
    metti('CAPACITA', capacita ? P().filoChatCapacita(capacita) : '', { rifai: true });
    // Lo stile cambia di rado e vale per ogni risposta: cambiato, si rifà la fotografia invece di dirlo in un messaggio.
    // `dati`: quello che la sezione porta dell'utente, il corpus che la porta delle uscite riconosce (#533, datiDellUtente).
    metti('STILE', P().filoChatStile(stile), { rifai: true, dati: String(stile || '') });
    metti('MODELLO', C().rigaNomeModello(modelName));
    metti('MEMORIA', C().memoriaImbustata({ profilo, preferenze, espansioni }), {
      righe: righeMemoria({ profilo, preferenze, espansioni }),
      dati: righeMemoria({ profilo, preferenze, espansioni }).join('\n'),
    });
    // Il filo compattato cambia solo alla compattazione e una volta al giorno: ogni cambio rifà la fotografia.
    metti('FILO', String(filo || '').trim() ? E().imbusta({ tipo: 'FILO_COMPATTATO', testo: String(filo).trim(), conIntestazione: true }) : '', { rifai: true, dati: String(filo || '') });
    const sezStato = Array.isArray(statoSezioni) ? statoSezioni : (stato ? [{ chiave: 'STATO', testo: stato }] : []);
    for (const x of sezStato) {
      if (x && stringa(x.chiave)) {
        metti(`STATO:${x.chiave}`, x.testo, {
          stato: true, ...(x.confronto != null ? { confronto: x.confronto } : {}), ...(x.riservate ? { riservate: x.riservate } : {}),
          ...conDaFuori(x.daFuori),
        });
      }
    }
    metti('CAMBI', P().filoChatCambiValute(cambi));
    const lista = Array.isArray(filesList) ? filesList.filter((f) => f && stringa(String(f.id || ''))) : null;
    const perId = lista ? lista.map((f) => [String(f.id), `- [${f.id}] ${f.title}: ${f.summary}`]) : null;
    // Titoli e riassunti dei file dell'Editor: un appunto lo può scrivere un modello che leggeva una pagina (#592.4).
    const dalleNote = perId ? [{ testi: perId.map(([, r]) => E().neutralizza(r, { unaRiga: true })), fonte: 'dai file dell\'editor' }] : [];
    metti('FILE', P().filoChatFile(files), { ...(perId ? { perId } : {}), ...conDaFuori(dalleNote), dati: String(files || '') });
    return out;
  }

  // I dati dell'utente che le sezioni mettono davanti al modello: sono quelli, e non un elenco a parte, che un'uscita non
  // deve portare fuori (#533, rilievo del giro 11).
  function datiDellUtente(sezioni) {
    return (Array.isArray(sezioni) ? sezioni : []).map((s) => String((s && s.dati) || '').trim()).filter(Boolean).join('\n');
  }
  // Gli ingressi di sezioniUtente che finiscono in un `dati`: chi ricompone il corpus delle uscite li passa tutti. La
  // sentinella (tests/unit/perimetroUscite.test.mjs) li ricava dalle sezioni e li confronta con questo elenco.
  const INGRESSI_CON_DATI = Object.freeze(['stile', 'profilo', 'preferenze', 'espansioni', 'filo', 'files']);

  function quando(ts) {
    const FC = global.SN_FILO_CONTESTO;
    return FC && typeof FC.quando === 'function' ? FC.quando(ts) : new Date(ts).toISOString();
  }

  // Il testo del blocco 3: la data della fotografia in testa, lo STATO raccolto sotto il suo titolo, il richiamo in fondo.
  function parteUtente(sezioni, { ts = null } = {}) {
    const lista = Array.isArray(sezioni) ? sezioni : [];
    const q = ts != null && Number.isFinite(Date.parse(ts) || Number(ts)) ? quando(ts) : '';
    const parti = [`${C().INIZIO_PARTE_UTENTE}${q ? ` il ${q}` : ''}; quello che cambia dopo arriva nei messaggi dell'utente) ═══`];
    let statoAperto = false;
    for (const s of lista) {
      if (s.stato && !statoAperto) { parti.push('STATO:'); statoAperto = true; }
      parti.push(s.testo);
    }
    parti.push(P().filoChatRicorda());
    return parti.join('\n\n');
  }

  // Cosa è cambiato dalle sezioni già viste (`viste`: Map chiave → { confronto, righe, perId, rifai }). `rifai`: un
  // cambio che non si dice con un'aggiunta (una riga di memoria tolta, le capacità), e la fotografia si rifà: una riga
  // dimenticata non deve restare davanti al modello con accanto «tolta». Così anche una pagina mostrata col titolo che
  // adesso è delicata (`riservate`): il titolo deve uscire anche dai messaggi già mandati.
  function confronta(viste, sezioni) {
    const prima = viste instanceof Map ? viste : new Map();
    const nuove = new Map();
    const cambiate = [];
    let rifai = false;
    for (const s of Array.isArray(sezioni) ? sezioni : []) {
      const conf = s.confronto != null ? s.confronto : s.testo;
      const v = prima.get(s.chiave);
      const ris = s.riservate || null;
      const giaVisti = v && v.riservate ? v.riservate.visibili : [];
      const visibili = ris ? [...new Set([...giaVisti, ...(ris.visibili || [])])] : null;
      // Il testo di altri che la fotografia ha mostrato resta davanti al modello finché lei vive (#2293).
      nuove.set(s.chiave, {
        confronto: conf, righe: s.righe || null, perId: s.perId || null, rifai: !!s.rifai, ...(ris ? { riservate: { visibili } } : {}),
        ...conDaFuori(v && v.daFuori, s.daFuori),
      });
      if (ris && (ris.nascosti || []).some((u) => giaVisti.includes(u))) { rifai = true; continue; }
      if (v && v.confronto === conf) continue;
      if (s.rifai) { rifai = true; continue; }
      if (!v) { cambiate.push({ sezione: s }); continue; }
      if (Array.isArray(s.righe) && Array.isArray(v.righe)) {
        const ora = new Set(s.righe);
        if (v.righe.some((r) => !ora.has(r))) { rifai = true; continue; }
        const vecchie = new Set(v.righe);
        const aggiunte = s.righe.filter((r) => !vecchie.has(r));
        if (aggiunte.length) cambiate.push({ sezione: s, aggiunte });
        continue;
      }
      if (Array.isArray(s.perId) && Array.isArray(v.perId)) {
        const vecchi = new Map(v.perId);
        const ora = new Map(s.perId);
        const aggiornati = s.perId.filter(([id, r]) => vecchi.get(id) !== r).map(([, r]) => r);
        const tolti = v.perId.filter(([id]) => !ora.has(id)).map(([id]) => id);
        if (aggiornati.length || tolti.length) cambiate.push({ sezione: s, aggiornati, tolti });
        continue;
      }
      cambiate.push({ sezione: s });
    }
    // Una sezione tolta resta nel testo della fotografia: il suo testo di altri resta contato (#2305).
    const tolte = [prima.has(TOLTE) ? prima.get(TOLTE).daFuori : null];
    for (const [k, v] of prima) {
      if (k === TOLTE || nuove.has(k)) continue;
      tolte.push(v.daFuori);
      if (v.rifai || Array.isArray(v.righe)) rifai = true;
      else cambiate.push({ tolta: k });
    }
    const resto = conDaFuori(...tolte);
    if (resto.daFuori) nuove.set(TOLTE, resto);
    return { cambiate, rifai, viste: nuove };
  }
  const TOLTE = '\u0000tolte';

  // Una sezione che non c'è più si dice com'è adesso, non «tolta».
  const SEZIONI_VUOTE = {
    'STATO:SITI SEMPRE APERTI': 'SITI SEMPRE APERTI\n(nessuno)',
    'STATO:ZOOM DELLA PAGINA': 'ZOOM DELLA PAGINA\n(la scheda davanti non lo dice)',
    MODELLO: 'Il nome del modello che ti sta eseguendo adesso non lo sai.',
    CAMBI: 'CAMBI:\n(i cambi delle valute adesso non ci sono: cercali con web(cerca))',
    FILE: 'FILE DELL\'EDITOR:\n(nessuno)',
  };
  function sezioneVuota(chiave) {
    const k = String(chiave);
    return SEZIONI_VUOTE[k] || `${k.startsWith('STATO:') ? k.slice(6) : k}\n(non c'è più)`;
  }

  function rendiCambiate(cambiate) {
    const parti = [];
    for (const c of Array.isArray(cambiate) ? cambiate : []) {
      if (c.tolta) { parti.push(sezioneVuota(c.tolta)); continue; }
      const s = c.sezione;
      if (c.aggiunte) {
        parti.push(`MEMORIA, righe nuove (si aggiungono a quelle del CONTESTO):\n${E().imbusta({ tipo: 'MEMORIA_FILO', testo: c.aggiunte.join('\n'), conIntestazione: true })}`);
      } else if (c.aggiornati) {
        const righe = [];
        if (c.aggiornati.length) {
          righe.push(`FILE DELL'EDITOR nuovi o cambiati:\n${E().imbusta({ tipo: 'TESTO_SALVATO', conIntestazione: true, testo: c.aggiornati.map((r) => E().neutralizza(r, { unaRiga: true })).join('\n') })}`);
        }
        if (c.tolti.length) righe.push(`FILE DELL'EDITOR tolti: ${c.tolti.map((id) => `[${E().neutralizza(id, { unaRiga: true })}]`).join(', ')}`);
        parti.push(righe.join('\n'));
      } else parti.push(s.testo);
    }
    return parti.join('\n\n');
  }

  // ── Quello che è successo prima di un messaggio ───────────────────────────
  // Le azioni di una chat dentro un suo turno le racconta già il turno (strumenti ed esiti): qui no. Fuori da un turno
  // (una conferma data dopo, un tasto della home, l'Aiuto) sì.
  function turniDi(lista) {
    const turni = new Map();
    const aperti = new Map();
    const metti = (chat, u, r) => { if (!turni.has(chat)) turni.set(chat, []); turni.get(chat).push([u, r]); };
    for (const m of Array.isArray(lista) ? lista : []) {
      if (!m || m.riga || !m.chat) continue;
      const t = Date.parse(m.ts);
      if (!Number.isFinite(t)) continue;
      if (m.role === 'user') { if (!aperti.has(m.chat)) aperti.set(m.chat, t); } else if (aperti.has(m.chat)) {
        metti(m.chat, aperti.get(m.chat), t);
        aperti.delete(m.chat);
      }
    }
    for (const [chat, u] of aperti) metti(chat, u, Infinity);
    return turni;
  }

  const DI_UNA_CHAT = new Set(['azione', 'ricerca']);
  // I messaggi che portano in testa le cose successe, con da dove le contano: dal messaggio dell'utente prima, di qualunque
  // chat, ma non oltre il limite dei giorni di quando sono partiti. L'inizio dipende solo dal messaggio, mai da chi chiede
  // né da quando: la chat e la compattazione devono contare uguale (#1563.9). Un seguito (#1296) sta nel turno che segue.
  function portatori(lista, giorni) {
    let prima = -Infinity;
    const out = [];
    for (const m of Array.isArray(lista) ? lista : []) {
      if (!m || m.riga || m.role !== 'user' || m.seguito) continue;
      const t = Date.parse(m.ts);
      if (!Number.isFinite(t)) continue;
      out.push({ m, t, da: Math.max(prima, giorni == null ? -Infinity : global.SN_FILO_CONTESTO.taglio(t, giorni)) });
      prima = t;
    }
    return out;
  }
  // Da quando leggere il filo per avere tutto quello che portano i messaggi da `dal` (ms) in poi.
  function inizioEventi(lista, { dal, giorni = null }) {
    const primo = portatori(lista, giorni).find((x) => x.t >= dal);
    return primo ? Math.min(dal, primo.da) : dal;
  }
  // Gli eventi in testa a ogni messaggio dell'utente. `dal` (ms): i messaggi prima non ne ricevono. → { perMessaggio:
  // chiave → eventi in ordine, saltati: gli eventi oltre il limite dei giorni, che nessun messaggio ha mai portato }.
  function eventiPerMessaggi(lista, eventi, { dal = -Infinity, giorni = null, chiave = (m) => `${m.chat}|${m.ts}` } = {}) {
    const perMessaggio = new Map();
    const saltati = new Set();
    const turni = turniDi(lista);
    const nelTurno = (ev, t) => DI_UNA_CHAT.has(ev.tipo) && stringa(ev.chat)
      && (turni.get(ev.chat) || []).some(([u, r]) => t >= u && t <= r);
    const ordinati = (Array.isArray(eventi) ? eventi : [])
      .map((ev, i) => ({ ev, i, t: Date.parse(ev && ev.ts) }))
      .filter((x) => x.ev && Number.isFinite(x.t) && !nelTurno(x.ev, x.t))
      .sort((a, b) => (a.t - b.t) || (a.i - b.i));
    let k = 0;
    for (const { m, t, da } of portatori(lista, giorni)) {
      const presi = [];
      for (; k < ordinati.length && ordinati[k].t <= t; k++) {
        if (t < dal) continue;
        if (ordinati[k].t <= da) saltati.add(ordinati[k].ev); else presi.push(ordinati[k].ev);
      }
      perMessaggio.set(chiave(m), presi);
    }
    return { perMessaggio, saltati };
  }

  const MAX_RIGHE_EVENTI = 60;
  const MAX_CAMPO = 200;
  const p2 = (n) => String(n).padStart(2, '0');
  function oraDi(ts, rif) {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    const hh = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
    const r = rif != null ? new Date(rif) : null;
    const stessoGiorno = r && !Number.isNaN(r.getTime()) && r.toDateString() === d.toDateString();
    return stessoGiorno ? hh : `${p2(d.getDate())}/${p2(d.getMonth() + 1)} ${hh}`;
  }
  const campo = (s, max = MAX_CAMPO) => {
    const t = E().neutralizza(String(s == null ? '' : s), { unaRiga: true });
    return t.length > max ? `${t.slice(0, max)}…` : t;
  };
  function hostDi(url) {
    try { return new URL(url).hostname; } catch (_) { return ''; }
  }

  // Chi ha fatto l'azione (#2371): con un «Filo» unico l'assistente non distingueva le sue azioni dalla conferma
  // cliccata dall'utente né dalla segnalazione automatica partita a nome dell'utente.
  function autoreDellaRiga(ev) {
    if (ev.via === 'segnalazione') return 'la segnalazione automatica di Filo (non l\'assistente)';
    if (ev.autore === 'utente') return ev.via === 'conferma' ? 'l\'utente, col pulsante di conferma' : 'l\'utente';
    return ev.autore === 'automazione' ? 'Filo da sé' : 'l\'assistente';
  }
  // Il testo di una segnalazione va intero: l'assistente deve poterla spiegare o correggere (tetto in esitoAzione.js).
  function testoSegnalazione(ev) {
    const t = ev.nome === 'INVIA_FEEDBACK' && ev.parametri && stringa(ev.parametri.testo) ? ev.parametri.testo : '';
    if (!t) return '';
    if (!global.SN_ESITO && typeof require === 'function') { try { require('./esitoAzione.js'); } catch (_) {} }
    const n = E().neutralizza(t, { unaRiga: true });
    return ` — testo intero: «${global.SN_ESITO ? global.SN_ESITO.testoSegnalazione(n) : n}»`;
  }

  function rigaAzione(ev) {
    const chi = autoreDellaRiga(ev);
    let par = '';
    const testo = testoSegnalazione(ev);
    const { testo: _t, ...senzaTesto } = ev.parametri || {};
    const parametri = testo ? senzaTesto : ev.parametri;
    try { par = parametri && Object.keys(parametri).length ? ` ${JSON.stringify(parametri)}` : ''; } catch (_) { par = ''; }
    const e = ev.esito || {};
    let esito;
    if (e.eseguita) esito = stringa(e.fatto) ? `fatta: ${e.fatto}` : 'fatta';
    else if (e.chiede != null) esito = e.chiede === 'conferma scritta' ? 'aspetta la conferma scritta dell\'utente' : 'aspetta la conferma dell\'utente';
    else if (e.rifiutata) esito = 'rifiutata';
    else if (stringa(e.fermata)) esito = `fermata (${e.fermata})`;
    else esito = stringa(e.errore) ? `non riuscita: ${e.errore}` : 'non fatta';
    const cambi = Array.isArray(e.cambi) && e.cambi.length ? ` (cambio ${e.cambi.join(', ')})` : '';
    return `${chi}: ${campo(ev.nome, 60)}${campo(par)} → ${campo(esito)}${cambi}${testo}`;
  }

  function rigaCambio(e) {
    const K = global.SN_CAMBI;
    const frase = K && typeof K.frase === 'function' ? K.frase(e, 6) : '';
    const da = K && typeof K.provenienza === 'function' ? K.provenienza(e) : '';
    const no = K && typeof K.annullabile === 'function' && !K.annullabile(e) ? ' (non si annulla: il valore non è conservato)' : '';
    return `cambio ${da ? `${da} ` : ''}${campo(e.id, 60)}${stringa(e.annulla) ? ` (annulla ${campo(e.annulla, 60)})` : ''}: ${campo(frase, 400)}${no}`;
  }

  // Una riga per evento, ognuna con l'ora; null se l'evento non si racconta qui: le pagine visitate e le ricerche fatte su
  // un sito (le ripiega rendiPagine), la scheda portata davanti (la dice TAB APERTE).
  function rigaDi(ev) {
    switch (ev.tipo) {
      case 'azione': return rigaAzione(ev);
      case 'cambio': return rigaCambio(ev.cambio || ev);
      case 'scheda.aperta':
      case 'scheda.chiusa': {
        if (!stringa(ev.interna)) return null;
        return `${ev.tipo === 'scheda.aperta' ? 'aperta' : 'chiusa'} la pagina di Filo «${campo(hostDi(ev.interna) || ev.interna, 80)}»`;
      }
      case 'ricerca':
        if (stringa(ev.visita)) return null;
        if (ev.fallita === true) return `ricerca sul web «${campo(ev.testo)}» (non riuscita)`;
        return `ricerca sul web «${campo(ev.testo)}»${Number.isFinite(ev.risultati) ? ` (${ev.risultati} risultati)` : ''}`;
      case 'download': return `scaricamento «${campo(ev.file || ev.scaricamento)}»: ${campo(ev.stato, 40)}`;
      case 'file': {
        const prima = stringa(ev.prima) ? ` (prima «${campo(ev.prima)}»)` : '';
        return `documento dell'Editor «${campo(ev.titolo || ev.file)}» ${campo(ev.azione, 40)}${prima}`;
      }
      case 'timer.scattato': return `${ev.genere === 'sveglia' ? 'suonata la sveglia' : 'suonato il timer'} «${campo(ev.nome || '')}»`;
      case 'notifica': return `avviso di Filo: «${campo(ev.testo, 400)}»`;
      case 'sistema':
        if (ev.cosa === 'rete') return ev.online ? `rete tornata${stringa(ev.nome) ? ` (Wi-Fi «${campo(ev.nome, 80)}»)` : ''}` : 'rete caduta: il computer è offline';
        if (ev.cosa === 'batteria') return `batteria al ${Number(ev.livello)}%, sotto il ${Number(ev.soglia)}%`;
        if (ev.cosa === 'bluetooth') return `Bluetooth: ${ev.collegato ? 'collegato' : 'scollegato'} «${campo(ev.dispositivo, 80)}»`;
        return `computer: ${campo(ev.cosa, 40)}`;
      default: return null;
    }
  }

  // Le pagine visitate ripiegate per sito, come nella home («14 pagine, fra cui YouTube: orche»): quante, quando, le
  // ricerche e gli ultimi titoli. Delicate e della rete di casa arrivano già senza titolo (contestoFilo.js, vociDiPagine)
  // e qui non lo prenderebbero comunque. Oltre il tetto dei siti si dice quante ne mancano: si trovano con CERCA_CHAT.
  const MAX_SITI = 30;
  const MAX_TITOLI = 3;
  const CASA = '\u0000casa';
  const FILE = '\u0000file';
  const ALTRO = '\u0000altro';
  const NOMI = { [FILE]: 'file del computer', [ALTRO]: 'pagine senza sito' };
  function rendiPagine(pagine, opts) {
    return pagineResa(pagine, opts).testo;
  }
  // `daFuori`: i titoli e le ricerche che il blocco porta, scritti dai siti: le uscite li contano come testo di sconosciuti (#2293).
  function pagineResa(pagine, { rif = null } = {}) {
    const gruppi = new Map();
    for (const p of Array.isArray(pagine) ? pagine : []) {
      const t = Date.parse(p && p.ts);
      if (!Number.isFinite(t)) continue;
      const k = p.casa ? CASA : (p.file ? FILE : (stringa(p.sito) ? p.sito.toLowerCase() : ALTRO));
      let g = gruppi.get(k);
      if (!g) { g = { k, n: 0, delicate: 0, primo: p.ts, ultimo: p.ts, tUltimo: t, titoli: [], cercati: [] }; gruppi.set(k, g); }
      g.n++;
      if (t >= g.tUltimo) { g.ultimo = p.ts; g.tUltimo = t; }
      if (p.casa) continue;
      if (p.delicata) { g.delicate++; continue; }
      if (stringa(p.cercato)) g.cercati.push(p.cercato);
      else if (stringa(p.titolo)) g.titoli.push(p.titolo);
    }
    if (!gruppi.size) return { testo: '', daFuori: [] };
    const daSiti = [];
    const ultimiDistinti = (lista) => {
      const visti = new Set();
      const out = [];
      for (let i = lista.length - 1; i >= 0 && out.length < MAX_TITOLI; i--) {
        const c = campo(lista[i], 120);
        if (c && !visti.has(c.toLowerCase())) { visti.add(c.toLowerCase()); out.unshift(c); }
      }
      return out;
    };
    const tutti = [...gruppi.values()].sort((a, b) => a.tUltimo - b.tUltimo);
    const tenuti = tutti.slice(-MAX_SITI);
    const fuori = tutti.slice(0, tutti.length - tenuti.length);
    const pagineN = (n) => `${n} pagin${n === 1 ? 'a' : 'e'}`;
    const righe = tenuti.map((g) => {
      const a = oraDi(g.primo, rif);
      const b = oraDi(g.ultimo, rif);
      const ora = a === b ? a : `${a}–${b}`;
      if (g.k === CASA) return `- ${ora} ${pagineN(g.n)} della rete di casa (qui solo il numero)`;
      const nome = NOMI[g.k] || campo(g.k, 80);
      const pezzi = [pagineN(g.n)];
      if (g.delicate) pezzi[0] += g.delicate === g.n ? ` (delicat${g.n === 1 ? 'a' : 'e'}: qui solo il sito)` : ` (${g.delicate} delicat${g.delicate === 1 ? 'a' : 'e'}: di quell${g.delicate === 1 ? 'a' : 'e'} solo il sito)`;
      const cercati = ultimiDistinti(g.cercati);
      if (cercati.length) pezzi.push(`cercato ${cercati.map((c) => `«${c}»`).join(', ')}`);
      const titoli = ultimiDistinti(g.titoli);
      daSiti.push(...cercati, ...titoli);
      // «fra cui» solo se resta fuori qualcosa: un titolo oltre i tre, o una pagina senza titolo.
      const diversi = new Set(g.titoli.map((t) => campo(t, 120).toLowerCase())).size;
      const senzaTitolo = g.n - g.delicate - g.cercati.length - g.titoli.length;
      if (titoli.length) pezzi.push(`${titoli.length < diversi || senzaTitolo > 0 ? 'fra cui ' : ''}${titoli.map((c) => `«${c}»`).join(', ')}`);
      return `- ${ora} ${nome}: ${pezzi.join('; ')}`;
    });
    if (fuori.length) {
      const n = fuori.reduce((s, g) => s + g.n, 0);
      righe.unshift(`- (prima di queste, altre ${pagineN(n)} su ${fuori.length} sit${fuori.length === 1 ? 'o' : 'i'}: qui non ci sono)`);
    }
    const busta = E().imbusta({ tipo: 'DATI_PAGINA', conIntestazione: true, testo: righe.join('\n'), max: Infinity });
    return { testo: `Pagine aperte dal messaggio prima, per sito (gli indirizzi, e le pagine che qui non ci sono, li trova filo(cerca)):\n${busta}`, daFuori: unisciDaFuori([{ testi: daSiti, fonte: 'dalle pagine visitate' }]) };
  }

  // Le righe degli eventi di un messaggio, dentro una busta: con l'ora (e il giorno se non è quello del messaggio) e,
  // oltre il tetto, il numero di quelle più vecchie che non ci sono; sotto, le pagine visitate. `ids`: gli eventi
  // raccontati, per sapere se uno è stato cancellato dopo.
  function rendiEventi(eventi, { rif = null } = {}) {
    const lista = Array.isArray(eventi) ? eventi : [];
    const ultimiDownload = new Map();
    lista.forEach((ev, i) => { if (ev && ev.tipo === 'download' && ev.scaricamento) ultimiDownload.set(ev.scaricamento, i); });
    let schede = { aperte: 0, chiuse: 0 };
    const righe = [];
    const ids = [];
    const pagine = [];
    lista.forEach((ev, i) => {
      if (!ev) return;
      if (ev.id) ids.push(ev.id);
      if (ev.tipo === 'navigazione') { pagine.push(ev); return; }
      if (ev.tipo === 'download' && ultimiDownload.get(ev.scaricamento) !== i) return;
      if ((ev.tipo === 'scheda.aperta' || ev.tipo === 'scheda.chiusa') && !stringa(ev.interna)) {
        schede = { ...schede, [ev.tipo === 'scheda.aperta' ? 'aperte' : 'chiuse']: schede[ev.tipo === 'scheda.aperta' ? 'aperte' : 'chiuse'] + 1 };
        return;
      }
      const r = rigaDi(ev);
      if (r) righe.push({ riga: `- ${oraDi(ev.ts, rif)} ${r}`, daFuori: daFuoriDi(ev) });
    });
    if (schede.aperte || schede.chiuse) {
      const pezzi = [schede.aperte ? `${schede.aperte} apert${schede.aperte === 1 ? 'a' : 'e'}` : '', schede.chiuse ? `${schede.chiuse} chius${schede.chiuse === 1 ? 'a' : 'e'}` : ''].filter(Boolean);
      righe.push({ riga: `- schede dei siti: ${pezzi.join(', ')} (quelle aperte adesso le dice TAB APERTE)`, daFuori: [] });
    }
    const visite = pagineResa(pagine, { rif });
    if (!righe.length) return { testo: visite.testo, ids, daFuori: visite.daFuori };
    const tenute = righe.slice(-MAX_RIGHE_EVENTI);
    const fuori = righe.length - tenute.length;
    const testa = fuori ? [`- (prima di queste, altre ${fuori} cose successe dal messaggio prima: qui non ci sono)`] : [];
    const busta = E().imbusta({ tipo: 'FILO_ACCADUTI', conIntestazione: true, testo: [...testa, ...tenute.map((x) => x.riga)].join('\n') });
    return {
      testo: [`Successo dal messaggio prima:\n${busta}`, visite.testo].filter(Boolean).join('\n\n'),
      ids,
      daFuori: unisciDaFuori(...tenute.map((x) => x.daFuori), visite.daFuori),
    };
  }

  // Il nome scelto da altri in un'azione o in un avviso (`nomiDi`, SN_FILO_ACCADUTI): come lo chiama chi lo legge.
  // Volume, batteria, Bluetooth e Wi-Fi hanno la fonte dei loro esiti: SN_SISTEMA.fonteNomi.
  const FONTE_DEI_NOMI = {
    scaricati: 'dai nomi dei file scaricati', pagine: 'dalle pagine visitate', etichette: 'dalle pagine visitate',
    timer: 'dai nomi di timer e sveglie',
  };
  function fonteDeiNomi(k) {
    if (Object.hasOwn(FONTE_DEI_NOMI, k)) return FONTE_DEI_NOMI[k];
    if (!global.SN_SISTEMA && typeof require === 'function') require('./sistema.js');
    return global.SN_SISTEMA.fonteNomi(String(k).replace(/-nuov[ei]$/, '')) || 'dalle cose successe';
  }
  const foglie = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object'
    ? Object.entries(v).flatMap(([k, x]) => (k === 'scaricamento' || k === 'indirizzo' ? [] : foglie(x))) : []);

  // Il testo di altri nella riga di un evento, con la sua fonte (#2305): lo stesso pezzo che la riga mostra. Azioni e
  // avvisi solo quando chi li ha scritti dice di chi è il nome (#3462): il resto sono parole di Filo o di chi ha chiesto.
  // Vale anche per le righe del filo riletto (filo(espandi)): lì una pagina è una riga sua, col titolo e la ricerca.
  function daFuoriDi(ev) {
    const g = (testi, fonte) => [{ testi: testi.filter(Boolean), fonte }];
    if (!ev) return [];
    switch (ev.tipo) {
      case 'navigazione':
        if (ev.casa || ev.delicata) return [];
        return stringa(ev.titolo) || stringa(ev.cercato) ? g([stringa(ev.titolo) ? campo(ev.titolo, 120) : '', stringa(ev.cercato) ? campo(ev.cercato, 120) : ''], 'dalle pagine visitate') : [];
      case 'download': return stringa(ev.file || ev.scaricamento) ? g([campo(ev.file || ev.scaricamento)], 'dai nomi dei file scaricati') : [];
      case 'file': return g([campo(ev.titolo || ev.file), stringa(ev.prima) ? campo(ev.prima) : ''], 'dai file dell\'editor');
      case 'timer.scattato': return g([campo(ev.nome || '')], 'dai nomi di timer e sveglie');
      case 'sistema':
        if (ev.cosa === 'rete' && ev.online && stringa(ev.nome)) return g([campo(ev.nome, 80)], fonteDeiNomi('wifi'));
        if (ev.cosa === 'bluetooth') return g([campo(ev.dispositivo, 80)], fonteDeiNomi('bluetooth'));
        return [];
      case 'azione': {
        if (!stringa(ev.nomiDi)) return [];
        const e = ev.esito || {};
        // Titolo e pulsante di una pagina li nomina l'esito: i parametri li ha scritti chi ha chiesto l'azione.
        const chiesti = ev.nomiDi === 'pagine' || ev.nomiDi === 'etichette' ? [] : foglie(ev.parametri);
        return g([...chiesti, e.fatto, e.errore].filter(stringa).map((t) => campo(t)), fonteDeiNomi(ev.nomiDi));
      }
      case 'notifica': return stringa(ev.nomiDi) ? g([campo(ev.testo, 400)], fonteDeiNomi(ev.nomiDi)) : [];
      default: return [];
    }
  }

  // Una pagina sola, da una voce di contestoFilo.vociDiPagine: delicate e di casa arrivano già senza titolo.
  function frasePagina(ev) {
    if (ev.casa) return 'una pagina della rete di casa';
    if (ev.delicata) return `una pagina di ${ev.sito}`;
    return `pagina di ${ev.sito || 'un file'}${ev.titolo ? `: «${ev.titolo}»` : ''}${ev.cercato ? ` (cercato «${ev.cercato}»)` : ''}`;
  }

  // filo(espandi): messaggi, pagine e cose successe fra due istanti, una riga ciascuna, in ordine. Il testo di altri lo
  // decide daFuoriDi, la stessa regola del blocco di ogni messaggio. Oltre il tetto di un esito (SPEC-CONTESTO § Gli
  // esiti degli strumenti) si ferma e dice da dove riprendere. Regole: tests/unit/filoRiletto.test.mjs.
  const RILETTO_MAX_CARATTERI = 70000;
  function rileggi({ da, a = null, chat = [], eventi = [], classeDelMessaggio = null, max = RILETTO_MAX_CARATTERI } = {}) {
    const t0 = Date.parse(String(da ?? ''));
    if (!Number.isFinite(t0)) return { errore: '«da» non è un istante: scrivilo come 2026-11-12T20:24' };
    const t1 = a == null || a === '' ? t0 + 60 * 60 * 1000 : Date.parse(String(a));
    if (!Number.isFinite(t1)) return { errore: '«a» non è un istante: scrivilo come 2026-11-12T21:30' };
    if (t1 <= t0) return { errore: '«a» viene prima di «da»' };
    const dentro = (ts) => { const t = Date.parse(ts); return Number.isFinite(t) && t >= t0 && t < t1 ? t : null; };
    const voci = [];
    for (const c of Array.isArray(chat) ? chat : []) {
      for (const m of Array.isArray(c && c.messages) ? c.messages : []) {
        const t = dentro(m && m.ts);
        const testo = String((m && m.text) || '').replace(/\s+/g, ' ').trim();
        if (t == null || !testo) continue;
        // Una risposta nata da testo di altri resta sospetta come quando la si rilegge con filo(cerca) (#1508).
        const classe = typeof classeDelMessaggio === 'function' ? classeDelMessaggio(m, c.fonti) : 1;
        const chi = m.role !== 'user' ? 'Filo' : m.osservata ? `altri, nella scheda osservata ${m.osservata},`
          : m.dallaPagina === true ? 'una pagina' : 'utente';
        if (!global.SN_FILO_CONTESTO && typeof require === 'function') require('./filoContesto.js');
        const fuori = !!(m.esterno || global.SN_FILO_CONTESTO.fonteDiFuori(m));
        voci.push({ t, riga: `${chi} nella chat «${c.title || 'senza titolo'}» (id ${c.id}): ${testo}`, fuori, classe });
      }
    }
    const conTesto = (ev) => daFuoriDi(ev).some((g) => g.testi.length);
    for (const ev of Array.isArray(eventi) ? eventi : []) {
      const t = dentro(ev && ev.ts);
      if (t == null) continue;
      if (ev.tipo === 'navigazione') {
        voci.push({ t, riga: frasePagina(ev), fuori: conTesto(ev) });
        continue;
      }
      const r = rigaDi(ev);
      if (r) voci.push({ t, riga: r, fuori: conTesto(ev) });
    }
    voci.sort((x, y) => x.t - y.t);
    const ora = (t) => new Date(t).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const righe = [];
    let caratteri = 0;
    let seguito = null;
    for (const v of voci) {
      const riga = `- ${ora(v.t)} ${v.riga}`;
      if (caratteri + riga.length > max && righe.length) { seguito = new Date(v.t).toISOString(); break; }
      righe.push(riga);
      caratteri += riga.length + 1;
    }
    const tenute = voci.slice(0, righe.length);
    return {
      da: new Date(t0).toISOString(), a: new Date(t1).toISOString(), testo: righe.join('\n'), righe: righe.length, totale: voci.length,
      ...(seguito ? { seguito } : {}), esterno: tenute.some((v) => v.fuori),
      classeLetta: tenute.reduce((n, v) => Math.max(n, v.classe || 1), 1),
    };
  }

  // Il blocco che Filo scrive in un messaggio dell'utente, dopo l'ora e la chat: vuoto se non c'è niente da dire.
  function preambolo({ eventi = '', stato = '', turno = '' } = {}) {
    const parti = [eventi, stato ? `Cambiato da quando è stato scritto il CONTESTO (vale questo):\n${stato}` : '', turno]
      .map((x) => String(x || '').trim()).filter(Boolean);
    if (!parti.length) return '';
    return `${C().INIZIO_DA_FILO}\n${parti.join('\n\n')}\n${C().INIZIO_MESSAGGIO_UTENTE}`;
  }

  global.SN_TRATTO_VIVO = {
    MAX_RIGHE_EVENTI, MAX_SITI, MAX_TITOLI, sezioniUtente, datiDellUtente, INGRESSI_CON_DATI, parteUtente, confronta, rendiCambiate, turniDi, inizioEventi, eventiPerMessaggi,
    rendiEventi, rendiPagine, rigaDi, daFuoriDi, frasePagina, rileggi, RILETTO_MAX_CARATTERI, preambolo, righeMemoria, unisciDaFuori,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
