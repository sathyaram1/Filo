// Le attese fra feedback (#903): «aspetta #676, #663.2». Lettura dei numeri, rifiuti alla scrittura, stato di ciascuno, priorità ereditata (#1630), lavoro già su main (#2193.1).
// Non tocca la rete: chi scrive passa `risolvi`, `leggiAttese` e `leggi`. Il server la incorpora al deploy (bake-shared): un cambio qui va su main solo con un lavoro server.
// Test: tests/unit/feedbackAttese.test.mjs. Il campo: FEEDBACK-STATES.md.

(function (global) {
  'use strict';

  const CAMPO = 'waitsFor';
  const MAX = 20;
  const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
  const NUM_RE = /^#?(\d{1,7})(?:\.(\d{1,6}))?$/;
  // L'id di un compito senza feedback (`C-12`), che un feedback può aspettare e l'ordine può portare (#2269).
  const COMPITO_RE = /^C-[1-9]\d{0,8}$/;
  const eCompito = (id) => COMPITO_RE.test(String(id == null ? '' : id));
  // Il giro di attese si cerca fino in fondo; oltre questi documenti si rifiuta invece di scrivere un giro non visto.
  const MAX_VISITATI = 2000;
  // Parole che si scrivono fra i numeri e non sono numeri.
  const PAROLE = new Set(['e', 'and', 'aspetta', 'aspettano', 'aspettare']);

  const STATO = Object.freeze({
    FUSO: 'fuso', APERTO: 'aperto', CHIUSO: 'chiuso', CANCELLATO: 'cancellato', IGNOTO: 'ignoto',
  });
  const ETICHETTA = Object.freeze({
    fuso: 'fuso', aperto: 'non ancora fuso', chiuso: 'chiuso senza fusione', cancellato: 'cancellato', ignoto: 'stato non letto',
  });
  const CHIUSI_SENZA_FUSIONE = new Set(['archived', 'attack_confirmed', 'spam_confirmed']);

  /** «676», «#676», «676.0» → '676'; «#663.2» → '663.2'; altro → ''. */
  function normalizzaNumero(raw) {
    const m = NUM_RE.exec(String(raw == null ? '' : raw).trim());
    if (!m || Number(m[1]) < 1) return '';
    const sub = m[2] !== undefined ? Number(m[2]) : 0;
    return sub > 0 ? `${Number(m[1])}.${sub}` : String(Number(m[1]));
  }

  /**
   * I numeri scritti dall'owner («aspetta #676, #663.2», «676 663.2», un array). Doppioni tolti, mai un taglio.
   * @returns {{ ok: true, numeri: string[] } | { ok: false, motivo: string }}
   */
  function leggiNumeri(testo) {
    const grezzo = Array.isArray(testo) ? testo.join(' ') : String(testo == null ? '' : testo);
    const pezzi = grezzo.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean)
      .filter((s) => !PAROLE.has(s.toLowerCase()));
    const numeri = [];
    for (const p of pezzi) {
      const n = normalizzaNumero(p);
      if (!n) return { ok: false, motivo: `«${p.slice(0, 30)}» non è un numero di feedback` };
      if (!numeri.includes(n)) numeri.push(n);
    }
    if (numeri.length > MAX) {
      return { ok: false, motivo: `sono ${numeri.length} numeri: un feedback ne aspetta al più ${MAX}, togline ${numeri.length - MAX}` };
    }
    return { ok: true, numeri };
  }

  /** Un'attesa che il server scriveva da sé fra due 3 sugli stessi file: non ferma più, e chi legge la salta (#4062). */
  const diIncrocio = (w) => !!w && typeof w === 'object' && w.da === 'incrocio';

  /** Le attese scritte su un feedback, ripulite: [{ id, num }] (id validi, senza doppioni). */
  function atteseDi(fb) {
    const raw = fb && fb[CAMPO];
    if (!Array.isArray(raw)) return [];
    const out = [];
    const visti = new Set();
    for (const w of raw) {
      if (diIncrocio(w)) continue;
      const id = String((w && typeof w === 'object' ? w.id : w) || '').trim();
      if (!ID_RE.test(id) || visti.has(id)) continue;
      visti.add(id);
      // Un compito aspettato (#2269) ha per numero il suo id: `C-12`.
      out.push({ id, num: eCompito(id) ? id : w && typeof w === 'object' ? normalizzaNumero(w.num) : '' });
    }
    return out;
  }

  /**
   * Lo stato di un aspettato: `doc` con lo stato leggibile, `{ missing: true }` se cancellato, undefined se non letto.
   * Fuso = done, o archived con resolvedInVersion (il done verificato dall'owner). Stessa regola della coda.
   */
  function statoAttesa(doc) {
    if (doc === undefined || doc === null) return STATO.IGNOTO;
    if (doc.missing) return STATO.CANCELLATO;
    const s = String(doc.status || '').trim();
    if (!s || s.startsWith('FENC')) return STATO.IGNOTO;
    if (s === 'done') return STATO.FUSO;
    if (s === 'archived' && String(doc.resolvedInVersion || '').trim()) return STATO.FUSO;
    if (CHIUSI_SENZA_FUSIONE.has(s)) return STATO.CHIUSO;
    return STATO.APERTO;
  }

  const SHA_FUSIONE_RE = /^[0-9a-f]{40}$/i;
  /**
   * La pratica è chiusa col suo lavoro su main? Un conto solo per la Gestione e per il server (#2193.1). Prove: la
   * fusione registrata alla chiusura (`fusioneSha`), la versione che la contiene, la chiusura «già risolto», una sua
   * richiesta di fusione fusa (`richieste`: viste pubbliche o righe { id, data }). Stato cifrato: vale `statusPublic`. PURA.
   */
  function lavoroSuMain(doc, richieste) {
    if (!doc || doc.missing) return false;
    const s = String(doc.status || '').trim();
    const leggibile = !!s && !s.startsWith('FENC');
    const chiusa = leggibile ? s === 'done' || s === 'archived' : String(doc.statusPublic || '') === 'closed';
    if (!chiusa) return false;
    if (SHA_FUSIONE_RE.test(String(doc.fusioneSha || '').trim()) || String(doc.resolvedInVersion || '').trim()) return true;
    if (s === 'done' && String(doc.statusReason || '') === 'gia_risolto') return true;
    return (Array.isArray(richieste) ? richieste : []).some((r) => {
      const v = r && r.data && typeof r.data === 'object' ? r.data : r;
      return !!v && v.used === true && v.outcome === 'merged';
    });
  }

  /** [{ id, num, stato }]. `trova(id)` → il documento noto, o undefined. */
  function statiDelleAttese(fb, trova) {
    const cerca = typeof trova === 'function' ? trova : () => undefined;
    return atteseDi(fb).map((w) => ({ id: w.id, num: w.num, stato: statoAttesa(cerca(w.id)) }));
  }

  /** Aspetta ancora almeno un feedback non fuso? Un aspettato mai letto conta come non fuso, come per la coda. */
  function aspettaAncora(fb, trova) {
    return statiDelleAttese(fb, trova).some((w) => w.stato !== STATO.FUSO);
  }

  /**
   * Le attese per la scheda del manutentore (#2262), con la regola di aspettaAncora: `aspetta` solo quelle che
   * bloccano, ciascuna col suo stato ([{ num, stato }]); `aspettava` i numeri di quelle già fuse.
   */
  function atteseDellaScheda(fb, trova) {
    const stati = statiDelleAttese(fb, trova);
    return {
      aspetta: stati.filter((w) => w.stato !== STATO.FUSO).map((w) => ({ num: w.num, stato: w.stato })),
      aspettava: stati.filter((w) => w.stato === STATO.FUSO).map((w) => w.num),
    };
  }

  function etichetta(w) {
    if (w && eCompito(w.num)) return `il compito ${w.num}`;
    return w && w.num ? `#${w.num}` : 'un feedback senza numero';
  }

  /** «#676, #663.2». */
  function testoAttese(lista) {
    return (Array.isArray(lista) ? lista : []).map(etichetta).join(', ');
  }

  /**
   * Le attese da scrivere su `id`, controllate: esistono, non sono lui, non chiudono un giro, al più MAX.
   * `risolvi(num)` → id o null (non esiste; un guasto si lancia). `leggiAttese(ids)` → Map id → attese di quel
   * feedback (`atteseDi`). `num` = il numero di `id`, per i messaggi. `gia` = le attese che `id` ha adesso: un loro
   * numero non si risolve di nuovo e quelle con l'id in `tieni` restano come sono, così un aspettato cancellato non blocca le altre.
   * @returns {Promise<{ ok: true, attese: Array<{id,num}> } | { ok: false, motivo: string }>}
   */
  async function valida({ id, num = '', numeri, gia = [], tieni = [], risolvi, leggiAttese }) {
    const lista = Array.isArray(numeri) ? numeri.map(normalizzaNumero) : [];
    if (lista.some((n) => !n)) return { ok: false, motivo: 'c’è un numero di feedback non valido' };
    const salvate = atteseDi({ [CAMPO]: gia });
    const perNumero = new Map(salvate.filter((w) => w.num).map((w) => [w.num, w]));
    const tenute = salvate.filter((w) => (Array.isArray(tieni) ? tieni : []).map(String).includes(w.id));
    const quante = new Set([...lista, ...tenute.map((w) => w.num || w.id)]).size;
    if (quante > MAX) {
      return { ok: false, motivo: `sono ${quante} numeri: un feedback ne aspetta al più ${MAX}, togline ${quante - MAX}` };
    }
    const proprio = normalizzaNumero(num);
    const attese = [];
    for (const n of lista) {
      if (proprio && n === proprio) return { ok: false, motivo: `#${n} è questo stesso feedback: non può aspettare sé stesso` };
      const nota = perNumero.get(n);
      // eslint-disable-next-line no-await-in-loop
      const altro = nota ? nota.id : await risolvi(n);
      if (!altro) return { ok: false, motivo: `#${n} non esiste` };
      if (String(altro) === String(id)) return { ok: false, motivo: `#${n} è questo stesso feedback: non può aspettare sé stesso` };
      if (!attese.some((a) => a.id === String(altro))) attese.push({ id: String(altro), num: n });
    }
    for (const w of tenute) if (!attese.some((a) => a.id === w.id)) attese.push({ id: w.id, num: w.num });
    if (!attese.length || !id) return { ok: true, attese };
    const giro = await cercaGiro(String(id), attese, leggiAttese);
    if (giro && giro.troppi) return { ok: false, motivo: `le attese a catena superano ${MAX_VISITATI} feedback: non so dire se chiudono un giro` };
    if (giro) {
      const io = proprio ? `#${proprio}` : 'questo feedback';
      const catena = giro.map((n) => (n ? `#${n}` : 'un feedback senza numero')).join(', che aspetta ');
      return { ok: false, motivo: `giro di attese: ${io} aspetterebbe ${catena}, che aspetta ${io}` };
    }
    return { ok: true, attese };
  }

  /**
   * Cosa passare a `valida`, calcolato sulle attese lette adesso (`prima`). `numeri` è l'elenco intero e sostituisce;
   * senza, restano quelle lette tranne `togli` (id), per numero o per id quelle senza, e `aggiungi` si unisce. PURA.
   * @returns {{ numeri: string[], tieni: string[] }}
   */
  function daScrivereSu(prima, { numeri, aggiungi = [], togli = [] } = {}) {
    if (Array.isArray(numeri)) return { numeri: numeri.slice(), tieni: [] };
    const via = new Set((Array.isArray(togli) ? togli : []).map(String));
    const restano = atteseDi({ [CAMPO]: prima }).filter((w) => !via.has(w.id));
    const nuovi = (Array.isArray(aggiungi) ? aggiungi : []).map(normalizzaNumero);
    return {
      numeri: [...new Set([...restano.map((w) => w.num).filter(Boolean), ...nuovi])],
      tieni: restano.filter((w) => !w.num).map((w) => w.id),
    };
  }

  // Le riletture concesse a una scrittura che trova il documento cambiato dopo averlo letto.
  const RILETTURE = 8;
  const pausaRilettura = (i) => new Promise((r) => setTimeout(r, Math.round(Math.min(1600, 100 * 2 ** (i - 1)) * (0.5 + Math.random()))));

  /** La risposta di Firestore a una scrittura con la versione come condizione, quando il documento non è più quello letto. PURA. */
  function conflittoDiScrittura(status, testo) {
    if (status === 404 || status === 409 || status === 412) return true;
    return status === 400 && /FAILED_PRECONDITION|ABORTED|base version/i.test(String(testo || ''));
  }

  /**
   * Le attese si scrivono solo sull'elenco letto (#1756.1): chi le scrive ricalcola da quelle di adesso e scrive con la
   * versione letta come condizione; se intanto un altro ha scritto, rilegge e ricalcola, invece di cancellargli la sua.
   * `leggi()` → { versione, ... } o null; `calcola(letto)` → { fine: esito } per chiudere senza scrivere, o { scrivi: dati };
   * `scrivi(dati, versione)` → l'esito, o { conflitto: true } se il documento non era più a quella versione.
   */
  async function scriviSullaLettura({ leggi, calcola, scrivi, tentativi = RILETTURE, pausa = pausaRilettura }) {
    for (let i = 1; i <= tentativi; i++) {
      // eslint-disable-next-line no-await-in-loop
      const letto = await leggi();
      // eslint-disable-next-line no-await-in-loop
      const passo = await calcola(letto);
      if (!passo || !('scrivi' in passo)) return passo ? passo.fine : { ok: false, motivo: 'niente da scrivere' };
      if (!letto || !letto.versione) {
        return { ok: false, motivo: 'la lettura non dice la versione del documento: non scrivo su un elenco che potrebbe essere cambiato' };
      }
      // eslint-disable-next-line no-await-in-loop
      const esito = await scrivi(passo.scrivi, letto.versione);
      if (!esito || !esito.conflitto) return esito;
      // eslint-disable-next-line no-await-in-loop
      if (i < tentativi) await pausa(i);
    }
    return { ok: false, conflitto: true, motivo: `le attese sono cambiate ${tentativi} volte di seguito mentre le scrivevo: non ho scritto niente, riprova` };
  }

  /** Il percorso (numeri) da un'attesa diretta fino a un feedback che aspetta `selfId`, o null. */
  async function cercaGiro(selfId, attese, leggiAttese) {
    const prima = new Map();
    let frontiera = [];
    for (const a of attese) {
      if (prima.has(a.id)) continue;
      prima.set(a.id, { da: null, num: a.num });
      frontiera.push(a.id);
    }
    const percorso = (id) => {
      const out = [];
      for (let x = id; x; x = prima.get(x).da) out.unshift(prima.get(x).num);
      return out;
    };
    while (frontiera.length) {
      // eslint-disable-next-line no-await-in-loop
      const mappa = await leggiAttese(frontiera.slice());
      const prossima = [];
      for (const id of frontiera) {
        const sue = mappa && typeof mappa.get === 'function' ? (mappa.get(id) || []) : [];
        for (const w of sue) {
          if (!w || !w.id) continue;
          if (w.id === selfId) return percorso(id);
          if (prima.has(w.id)) continue;
          prima.set(w.id, { da: id, num: w.num || '' });
          prossima.push(w.id);
          if (prima.size > MAX_VISITATI) return { troppi: true };
        }
      }
      frontiera = prossima;
    }
    return null;
  }

  /**
   * 1..3, 0 = nessuna. null = illeggibile (un cifrato, un testo storto): chi eredita non lo scambia per 0,
   * altrimenti una priorità vera rimasta cifrata verrebbe riscritta più bassa.
   */
  function prioritaDi(doc) {
    const raw = doc ? doc.priority : undefined;
    if (raw === undefined || raw === null || raw === '' || raw === false) return 0;
    const n = typeof raw === 'number' ? raw : (/^\s*\d+(?:\.\d+)?\s*$/.test(String(raw)) ? Number(raw) : NaN);
    if (!Number.isFinite(n)) return null;
    const p = Math.round(n);
    return p >= 1 && p <= 3 ? p : 0;
  }

  /** La scrittura `prima` → `dopo` (prima null alla nascita) chiede l'eredità: priorità salita, un'attesa nuova, o chi aspetta reso fidato. */
  function scattaEredita(prima, dopo) {
    const p = prioritaDi(dopo);
    if (!p || !atteseDi(dopo).length) return false;
    const p0 = prima ? prioritaDi(prima) : 0;
    if (p0 === null || p > p0) return true;
    if (dopo.fidato === true && prima && prima.fidato !== true) return true;
    const gia = new Set(atteseDi(prima).map((w) => w.id));
    return atteseDi(dopo).some((w) => !gia.has(w.id));
  }

  // Perché un'eredità resta sospesa (#3587): chi è aspettato è fermo per volontà di qualcuno, o chi aspetta non è fidato.
  const SOSPESA = Object.freeze({ FERMO: 'fermo', NON_FIDATO: 'non_fidato' });

  /**
   * Chi sale quando `fonte` ({ id, num, priority, waitsFor, fidato }, in chiaro) ha la priorità o le attese nuove: ogni
   * aspettato aperto sotto la sua priorità sale fino a lei, e a catena i suoi. Mai verso il basso; fusi, chiusi e cancellati restano.
   * Passa la priorità solo chi ha `fidato: true`, e un aspettato con `fermo: true` non sale: vanno in `sospesi`, col motivo.
   * `leggi(ids)` → Map id → documento in chiaro ({ num, status, resolvedInVersion, priority, waitsFor, fidato, fermo }) o { missing: true }.
   * `da` è chi lo aspetta direttamente (per le note); `illeggibili` sono quelli saltati per stato o priorità non letti.
   * @returns {Promise<{ ok: true, alzati: Array<{ id, num, prima, dopo, da: { id, num } }>, sospesi: Array<{ id, num, prima, dopo, da, motivo }>,
   *   illeggibili: Array<{ id, num }> } | { ok: false, motivo: string }>}
   */
  async function ereditaPriorita(fonte, leggi) {
    const p = prioritaDi(fonte);
    const alzati = [];
    const sospesi = [];
    const illeggibili = [];
    const chiusa = [STATO.FUSO, STATO.CHIUSO, STATO.CANCELLATO].includes(statoAttesa(fonte));
    if (!p || chiusa) return { ok: true, alzati, sospesi, illeggibili };
    const fonteFidata = fonte.fidato === true;
    const fonteId = String((fonte && fonte.id) || '');
    const visti = new Set(fonteId ? [fonteId] : []);
    let frontiera = [{ id: fonteId, num: normalizzaNumero(fonte && fonte.num), attese: atteseDi(fonte) }];
    while (frontiera.length) {
      const coppie = [];
      for (const chi of frontiera) {
        for (const w of chi.attese) {
          if (visti.has(w.id)) continue;
          visti.add(w.id);
          coppie.push({ w, da: { id: chi.id, num: chi.num } });
        }
      }
      if (visti.size > MAX_VISITATI) {
        return { ok: false, motivo: `le attese a catena superano ${MAX_VISITATI} feedback: l'eredità di priorità non è stata calcolata` };
      }
      if (!coppie.length) break;
      // eslint-disable-next-line no-await-in-loop
      const mappa = await leggi(coppie.map((c) => c.w.id));
      const prossima = [];
      for (const { w, da } of coppie) {
        const doc = mappa && typeof mappa.get === 'function' ? mappa.get(w.id) : undefined;
        const num = normalizzaNumero(doc && doc.num) || w.num;
        const stato = statoAttesa(doc);
        if (stato === STATO.IGNOTO) { illeggibili.push({ id: w.id, num }); continue; }
        if (stato !== STATO.APERTO) continue;
        const prima = prioritaDi(doc);
        if (prima === null) { illeggibili.push({ id: w.id, num }); continue; }
        // Chi vale già quanto la fonte ha i suoi aspettati in regola: l'eredità li ha alzati quando è salito lui.
        if (prima >= p) continue;
        const voce = { id: w.id, num, prima, dopo: p, da };
        if (!fonteFidata) { sospesi.push({ ...voce, motivo: SOSPESA.NON_FIDATO }); continue; }
        if (doc.fermo === true) { sospesi.push({ ...voce, motivo: SOSPESA.FERMO }); continue; }
        alzati.push(voce);
        // Un non fidato può salire, ma si ferma lì: quando sale, la sua scrittura rifà il conto con lui come fonte.
        if (doc.fidato === true) prossima.push({ id: w.id, num, attese: atteseDi(doc) });
      }
      frontiera = prossima;
    }
    return { ok: true, alzati, sospesi, illeggibili };
  }

  /** «priorità 3: la eredita da #1630, che lo aspetta». */
  function notaEredita(alzato) {
    const a = alzato || {};
    return `priorità ${a.dopo}: la eredita da ${etichetta(a.da)}, che lo aspetta`;
  }

  /** «priorità 3 da #3566, che lo aspetta: sospesa finché resta fermo». Solo numeri e motivo fisso: mai un testo altrui. */
  function notaSospesa(sospeso) {
    const s = sospeso || {};
    const finche = s.motivo === SOSPESA.NON_FIDATO ? `${etichetta(s.da)} non è fidato` : 'resta fermo';
    return `priorità ${s.dopo} da ${etichetta(s.da)}, che lo aspetta: sospesa finché ${finche}`;
  }

  // Fin dove scende la frase di un pacchetto nei pacchetti dentro: lo stesso tetto della chiusura (PROFONDITA_MAX sul server).
  const PROFONDITA_PACCHETTI = 5;

  /** `unisce` già letto ([{ id, num }]) ripulito; altro → []. */
  function uniteDelCampo(raw) {
    return (Array.isArray(raw) ? raw : [])
      .map((u) => ({ id: String((u && u.id) || '').trim(), num: normalizzaNumero(u && u.num) }))
      .filter((u) => ID_RE.test(u.id));
  }

  /**
   * Le unite che la frase del pacchetto `p` ({ id, unisce, resolvedInVersion }) raggiunge, a ogni livello: le `done` con
   * `statusReason: pacchetto`, e di una che è a sua volta un pacchetto le sue. Ogni strada che scrive la frase di un
   * pacchetto passa di qui. Una chiusa da un altro pacchetto resta fuori: aspetta solo pacchetti fuori da questa catena,
   * o porta un'altra versione (la chiusura le dà quella del pacchetto). `leggi(ids)` → documenti
   * { _id, status in chiaro ('' se non si legge), statusReason, resolvedInVersion, waitsFor, unisce }.
   * → { unite: [{ id, num }], illeggibili: [{ id, num }] }
   */
  async function uniteDellaFrase(p, leggi) {
    const unite = [];
    const illeggibili = [];
    const radice = String((p && p.id) || '');
    const versione = String((p && p.resolvedInVersion) || '').trim();
    const viste = new Set([radice]);
    let livello = [{ catena: [radice], unisce: p && p.unisce }];
    for (let l = 0; l < PROFONDITA_PACCHETTI && livello.length; l += 1) {
      const voci = [];
      for (const q of livello) {
        for (const u of uniteDelCampo(q.unisce)) if (!viste.has(u.id)) { viste.add(u.id); voci.push({ ...u, catena: q.catena }); }
      }
      if (!voci.length) break;
      // eslint-disable-next-line no-await-in-loop
      const docs = new Map(((await leggi(voci.map((v) => v.id))) || []).filter(Boolean).map((d) => [String(d._id), d]));
      livello = [];
      for (const v of voci) {
        const d = docs.get(v.id);
        if (!d) continue;
        const stato = String(d.status || '').trim();
        if (!stato) { illeggibili.push({ id: v.id, num: v.num }); continue; }
        if (stato !== 'done' || d.statusReason !== 'pacchetto') continue;
        // Chi apre un pacchetto sposta su di lui le attese verso le sue unite: l'unita di un pacchetto dentro può
        // aspettare quello sopra. Conta la catena intera.
        const attese = atteseDi(d);
        if (attese.length && !attese.some((w) => v.catena.includes(w.id))) continue;
        const sua = String(d.resolvedInVersion || '').trim();
        if (versione && sua && sua !== versione) continue;
        unite.push({ id: v.id, num: v.num });
        if (uniteDelCampo(d.unisce).length) livello.push({ catena: [...v.catena, v.id], unisce: d.unisce });
      }
    }
    return { unite, illeggibili };
  }

  /**
   * L'originale `fb` ({ _id, status, unitoIn } in chiaro) è assorbito nel suo pacchetto (#2270, #3367)? Solo se il
   * pacchetto del rimando (`pacchetto`: { _id, status, resolvedInVersion, unisce }, null se non c'è) lo elenca fra le
   * unite e non si è chiuso senza fondere (statoAttesa): il rimando da solo restava anche sui genitori del riordino e
   * sotto un pacchetto archiviato, e nessuna fusione li avrebbe più chiusi. Verificato dall'owner (archived con la
   * versione) è fuso. La regola sola per Gestione, scheda pubblica, attese e nascita dei pacchetti sul server. PURA.
   */
  function assorbito(fb, pacchetto) {
    const p = String((fb && fb.unitoIn) || '').trim();
    const stato = String((fb && fb.status) || '').trim();
    if (!p || (stato !== 'archived' && stato !== 'done')) return false;
    if (!pacchetto || String(pacchetto._id || '') !== p) return false;
    if (!uniteDelCampo(pacchetto.unisce).some((u) => u.id === String(fb._id || ''))) return false;
    return statoAttesa({ status: pacchetto.status, resolvedInVersion: pacchetto.resolvedInVersion }) !== STATO.CHIUSO;
  }

  global.SN_FB_ATTESE = {
    CAMPO, MAX, STATO, ETICHETTA, eCompito, PROFONDITA_PACCHETTI, uniteDelCampo, uniteDellaFrase, assorbito,
    normalizzaNumero, leggiNumeri, diIncrocio, atteseDi, statoAttesa, lavoroSuMain, statiDelleAttese, aspettaAncora, atteseDellaScheda, etichetta, testoAttese, valida,
    daScrivereSu, conflittoDiScrittura, scriviSullaLettura, RILETTURE,
    prioritaDi, scattaEredita, ereditaPriorita, notaEredita, SOSPESA, notaSospesa,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
