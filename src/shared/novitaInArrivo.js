// Quello che porta una versione di Filo uscita e non ancora installata (#3487): cosa c'è di nuovo rispetto a questa copia,
// se una richiesta ci rientra, e le frasi che lo dicono. PURA: la lettura dalla release sta in
// src/main/services/novitaInArrivo.js, l'allegato lo scrive scripts/release-allegato-novita.mjs con `componi`.

(function (global) {
  'use strict';

  const NOME_ALLEGATO = 'novita.json';
  const FORMATO = 1;
  // Quanto spazio prendono le righe nel CONTESTO della chat: con un rilascio al giorno sono settimane di novità.
  const MAX_CARATTERI = 8000;
  // Le parole che il prompt della chat chiede al modello, e da cui il codice riconosce che l'ha detto.
  const FRASE = 'Arriva con l\'aggiornamento';
  const FRASE_RE = /\barriva(?:no)?\s+con\s+l['’]\s*aggiornamento/i;

  const testo = (v) => (typeof v === 'string' ? v.trim() : '');
  const numeriDi = (s) => (Array.isArray(s) ? s : [s]).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const numeroDi = (m) => Number((/^#?(\d+)/.exec(String(m.num || '')) || [])[1]) || 0;
  const versioneValida = (v) =>/^\d+\.\d+\.\d+$/.test(String(v || ''));
  // Una versione illeggibile non è più nuova di niente.
  const piuNuova = (a, b) => versioneValida(a) && versioneValida(b) && global.SN_PATCH_NOTES.cmpVersion(a, b) > 0;

  /**
   * Il manifesto senza le voci dietro un cancello e senza i segnaposto (il tasto scelto, il sistema): due copie di Filo
   * si confrontano parola per parola solo così. PURA. → [{ id, title, testo }]
   */
  function manifestoPubblico(capacita) {
    const pulisci = (s) => testo(s)
      .replace(/\{se:[a-z-]+\}[\s\S]*?(?:\{altrimenti\}([\s\S]*?))?\{\/se\}/g, (_, no) => no || '')
      .replace(/\{[A-Za-z]+(?::[a-z-]+)?\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return (Array.isArray(capacita) ? capacita : [])
      .filter((c) => c && c.id && !c.cancello)
      .map((c) => ({ id: String(c.id), title: pulisci(c.title), testo: [c.desc, c.invoke].map(pulisci).filter(Boolean).join(' ') }));
  }

  /** L'allegato della release: le righe di ogni versione e il manifesto della più nuova. PURA. */
  function componi({ versione, note, capacita } = {}) {
    return {
      formato: FORMATO,
      versione: String(versione || ''),
      note: (Array.isArray(note) ? note : []).filter((n) => n && versioneValida(n.version)).map((n) => ({
        versione: n.version,
        righe: [...(n.features || []), ...(n.fixes || [])]
          .map((r) => (typeof r === 'string' ? { testo: r } : r))
          .filter((r) => r && testo(r.testo))
          .map((r) => ({ testo: testo(r.testo), ...(numeriDi(r.segnalazione).length ? { segnalazione: numeriDi(r.segnalazione) } : {}) })),
      })),
      capacita: manifestoPubblico(capacita),
    };
  }

  /** L'allegato com'è arrivato, o null se non è la versione attesa o non ha la forma giusta. PURA. */
  function leggi(json, versione) {
    if (!json || typeof json !== 'object' || json.formato !== FORMATO || !versioneValida(json.versione)) return null;
    if (versione && json.versione !== versione) return null;
    if (!Array.isArray(json.note) || !Array.isArray(json.capacita)) return null;
    return {
      versione: json.versione,
      note: json.note.filter((n) => n && versioneValida(n.versione) &&Array.isArray(n.righe)).map((n) => ({
        versione: n.versione,
        righe: n.righe.filter((r) => r && testo(r.testo)).map((r) => ({ testo: testo(r.testo), segnalazione: numeriDi(r.segnalazione) })),
      })),
      capacita: json.capacita.filter((c) => c && testo(c.id) && testo(c.title))
        .map((c) => ({ id: testo(c.id), title: testo(c.title), testo: testo(c.testo) })),
    };
  }

  const frasi = (s) => testo(s).split(/(?<=[.!?;])\s+/).map((x) => x.trim()).filter(Boolean);

  /**
   * Cosa ha la versione dell'allegato e non questa copia, dalla più nuova: le righe delle versioni dopo `inUso`, le voci
   * nuove del manifesto, le frasi nuove di quelle che c'erano. null se non c'è niente di più nuovo. PURA.
   * `mie`: le segnalazioni dell'utente ({ num, creataIl, testo, titolo, risposta, versione }), per riconoscere ciò che
   * aveva chiesto lui: dal numero sulla riga, o dalla versione in cui è risolta quando nessuna riga lo porta.
   */
  function inArrivo({ dati, inUso, capacita, mie } = {}) {
    if (!dati || !piuNuova(dati.versione, inUso)) return null;
    const sue = (Array.isArray(mie) ? mie : []).filter(Boolean);
    const chiesta = (m) => ({ creataIl: m.creataIl, testo: `${testo(m.titolo)}\n${testo(m.testo)}`.trim() });
    const perNumero = new Map();
    for (const m of sue) {
      const n = numeroDi(m);
      if (n > 0 && !perNumero.has(n)) perNumero.set(n, m);
    }
    const righe = [];
    const viste = new Set();
    const conRiga = new Set();
    for (const n of dati.note.slice().sort((a, b) => global.SN_PATCH_NOTES.cmpVersion(b.versione, a.versione))) {
      if (!piuNuova(n.versione, inUso) || piuNuova(n.versione, dati.versione)) continue;
      for (const r of n.righe) {
        if (viste.has(r.testo)) continue;
        viste.add(r.testo);
        const mia = r.segnalazione.map((x) => perNumero.get(x)).find(Boolean) || null;
        for (const x of r.segnalazione) conRiga.add(x);
        righe.push({ versione: n.versione, testo: r.testo, ...(mia ? { mia: chiesta(mia) } : {}) });
      }
    }
    for (const m of sue) {
      const cosa = (testo(m.risposta) || testo(m.titolo) || testo(m.testo)).replace(/\s+/g, ' ');
      if (m.stato !== 'risolta' || !cosa || conRiga.has(numeroDi(m)) || !piuNuova(m.versione, inUso) || piuNuova(m.versione, dati.versione)) continue;
      righe.push({ versione: m.versione, testo: cosa, mia: chiesta(m) });
    }
    righe.sort((a, b) => global.SN_PATCH_NOTES.cmpVersion(b.versione, a.versione));
    const qui = new Map(manifestoPubblico(capacita).map((c) => [c.id, c]));
    const voci = [];
    for (const c of dati.capacita) {
      const v = qui.get(c.id);
      if (!v) { voci.push({ id: c.id, titolo: c.title, nuova: true, frasi: [c.title, ...frasi(c.testo)] }); continue; }
      const prima = new Set(frasi(v.testo));
      const nuove = frasi(c.testo).filter((f) => !prima.has(f));
      if (nuove.length) voci.push({ id: c.id, titolo: c.title, nuova: false, frasi: nuove });
    }
    return righe.length || voci.length ? { versione: dati.versione, righe, voci } : null;
  }

  // Le parole di una richiesta che non dicono niente della cosa chiesta.
  const MUTE = new Set(('uno una gli del dei dal dai nel nei sul sui col coi per con tra fra che chi cui non piu come dove quando dello della '
    + 'delle degli dallo dalla dalle dagli nello nella nelle negli sullo sulla sulle sugli allo alla alle agli mio mia mie miei tuo tua tue '
    + 'tuoi suo sua sue suoi nostro nostra nostri nostre questa questo queste questi quella quello quelle quelli quel quei altro altra altri '
    + 'altre tutto tutta tutti tutte ogni qualche sono sia essere fare fai fatto cosa cose filo posso puoi potresti possiamo vorrei voglio '
    + 'vuoi piacerebbe riesci riesce adesso ora subito poi gia prima dopo favore grazie ciao sapere possibile possibilita esiste invece '
    + 'ancora sempre anche oppure mentre perche siccome bene male cosi modo avere utente').split(' '));
  // Azioni che stanno in bocca a chiunque: con una di queste conta solo il resto della richiesta.
  const VAGA_RE = /^(?:met(?:t|ter)|aggiung(?:er)?|impost(?:ar)?|attiv(?:ar)?|cambi(?:ar)?|us(?:ar)?|f(?:amm|ar|all)|mand(?:ar)?|damm)[aeio]?(?:mi|me|te|ti|ce|ci)?(?:l[aoie]|ne)?$/;

  // «scarica», «scaricare» e «scaricato» sono la stessa parola, «converti» e «conversazione» no.
  function radice(w) {
    const nuda = w.replace(/(?:iamo|ando|endo|ano|[aei]r(?:e|(?:mi|ti|ci|si|me|te|ce)?(?:l[aoei]|ne)|mi|ti|ci|si)|[aiu]t[oaie]|[aeiou]+)$/, '');
    return (nuda.length >= 4 ? nuda : w).replace(/([cg])h$/, '$1');
  }
  const parole = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !MUTE.has(w));

  function chiede(s) {
    const tutte = parole(s);
    const dette = tutte.filter((w) => !VAGA_RE.test(w));
    // Accanto a ogni radice quella senza il pronome attaccato: «esportami», «scaricala».
    const radici = new Map(dette.map((w) => [radice(w), radice(w.replace(/(?:mi|ti|ci|(?:me|te|ce)?(?:l[aoei]|ne))$/, ''))]));
    return { radici: [...radici], vaga: dette.length < tutte.length };
  }

  /**
   * Quante parole della richiesta quel testo dice in una frase sola: tutte, o zero. Una parola che manca è spesso l'azione
   * («rinomina il file scaricato»), e Filo prometterebbe una cosa che la versione nuova non fa. In una frase lunga il
   * triplo le parole ci sono di passaggio. I sinonimi li riconosce il modello, che le righe le ha davanti.
   */
  function risponde({ radici, vaga }, dove) {
    if (radici.length < (vaga ? 3 : 2)) return 0;
    const una = testo(dove).split(/[.!?;:\n]+/).some((f) => {
      const li = new Set(parole(f).map(radice));
      return li.size <= radici.length * 3 && radici.every(([r, nuda]) => li.has(r) || li.has(nuda));
    });
    return una ? radici.length : 0;
  }

  /** La cosa in arrivo che risponde alla richiesta, o null. PURA. → { versione, testo, chiestaIl? } */
  function cerca(richiesta, arrivo) {
    if (!arrivo) return null;
    const chiesto = chiede(richiesta);
    let meglio = null;
    let voto = 0;
    const prova = (p, esito) => { if (p > voto) { voto = p; meglio = esito; } };
    for (const r of arrivo.righe) {
      const p = Math.max(risponde(chiesto, r.testo), r.mia ? risponde(chiesto, r.mia.testo) : 0);
      prova(p, { versione: r.versione, testo: r.testo, ...(r.mia ? { chiestaIl: r.mia.creataIl } : {}) });
    }
    for (const v of arrivo.voci) for (const f of v.frasi) prova(risponde(chiesto, f), { versione: arrivo.versione, testo: v.nuova ? v.titolo : f });
    return meglio;
  }

  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  function giorno(iso, ora = Date.now()) {
    const d = new Date(iso || NaN);
    if (Number.isNaN(d.getTime())) return '';
    const anno = d.getFullYear() === new Date(ora).getFullYear() ? '' : ` ${d.getFullYear()}`;
    const n = d.getDate();
    return `${n === 1 ? '1°' : n} ${MESI[d.getMonth()]}${anno}`;
  }
  const il = (g) => (/^(?:8|11)\b/.test(g) ? `l'${g}` : `il ${g}`);

  /** La frase che Filo mette nella risposta quando il modello non l'ha detto. PURA. */
  function frase(trovata, ora) {
    const g = trovata.chiestaIl ? giorno(trovata.chiestaIl, ora) : '';
    const cosa = `«${trovata.testo.replace(/[«»]/g, '"')}»`;
    return g
      ? `${FRASE}: l'avevi chiesto ${il(g)}, è nella ${trovata.versione}. ${cosa}`
      : `${FRASE}: è nella ${trovata.versione}. ${cosa}`;
  }

  /** Le righe per il CONTESTO della chat, dalla più nuova. Quelle che non ci stanno si contano. PURA. */
  function righePerChat(arrivo, ora) {
    if (!arrivo) return '';
    const E = global.SN_ESTERNO;
    const una = (s) => (E ? E.neutralizza(s, { unaRiga: true }) : String(s).replace(/\s+/g, ' '));
    const tutte = [
      ...arrivo.righe.map((r) => {
        const g = r.mia ? giorno(r.mia.creataIl, ora) : '';
        return `- [${r.versione}] ${una(r.testo)}${g ? ` (l'utente l'aveva chiesto ${il(g)})` : ''}`;
      }),
      ...arrivo.voci.filter((v) => v.nuova).map((v) => `- [${arrivo.versione}] ${una(v.titolo)}`),
    ];
    const out = [];
    let n = 0;
    for (const r of tutte) {
      if (out.length && n + r.length > MAX_CARATTERI) break;
      out.push(r);
      n += r.length;
    }
    if (out.length < tutte.length) out.push(`- (altre ${tutte.length - out.length} novità, non elencate qui)`);
    return out.join('\n');
  }

  global.SN_NOVITA_IN_ARRIVO = {
    NOME_ALLEGATO, FORMATO, FRASE, MAX_CARATTERI, detta: (s) => FRASE_RE.test(String(s || '')),
    // Il segno di una risposta che nomina l'aggiornamento, com'è nell'archivio.
    perIlDisco: (v) => (v && versioneValida(v.versione) ? { versione: v.versione } : null),
    piuNuova, componi, leggi, inArrivo, cerca, frase, righePerChat,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
