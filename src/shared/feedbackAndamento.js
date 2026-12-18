// I conti del giorno per giorno delle Statistiche feedback (#3115): giorni della finestra, arrivi per origine, fusioni
// e fotografie del server (forma: functions/src/statisticheGiorno.js di filo-security), altezze e quote delle barre.
// Logica PURA, niente rete né DOM. Prove: tests/unit/feedbackAndamento.test.mjs.

(function (global) {
  'use strict';

  var COLLEZIONE = 'statistiche-giorni';
  var GIORNO_RE = /^\d{4}-\d{2}-\d{2}$/;
  var GIORNO_MS = 24 * 60 * 60 * 1000;
  // Tre anni di barre: oltre, una colonna è più stretta di un pixel. Chi chiede di più lo sa dal numero.
  var GIORNI_MAX = 1100;

  // Dall'alto della barra in giù: la priorità più alta in cima, dove l'occhio arriva prima.
  var PRIORITA = [
    { key: 'p3', label: 'Priorità 3' }, { key: 'p2', label: 'Priorità 2' },
    { key: 'p1', label: 'Priorità 1' }, { key: 'p0', label: 'Senza priorità' },
  ];
  var ORIGINI = [
    { key: 'utenti', label: 'Utenti' }, { key: 'owner', label: 'Owner' },
    { key: 'sessione_locale', label: 'Sessioni locali' }, { key: 'routine', label: 'Routine' },
    { key: 'manutentore', label: 'Manutentore' }, { key: 'audit', label: 'Audit' },
    { key: 'altro', label: 'Altro' },
  ];
  var FERMI = [
    { key: 'domande', label: 'Domande che fermano un lavoro' },
    { key: 'sicurezza', label: 'Controlli di sicurezza bocciati' },
    { key: 'fusioni', label: 'Fusioni da approvare' },
  ];
  // I ruoli di routine che cercano difetti invece di lavorare un feedback.
  var RUOLI_AUDIT = ['prober', 'secaudit'];

  function dueCifre(n) { return n < 10 ? '0' + n : String(n); }

  /** 'AAAA-MM-GG' locale da un istante. PURA. */
  function giornoDi(t) {
    var d = new Date(t);
    return String(d.getFullYear()).padStart(4, '0') + '-' + dueCifre(d.getMonth() + 1) + '-' + dueCifre(d.getDate());
  }

  function msDi(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    var t = new Date(String(v)).getTime();
    return Number.isFinite(t) ? t : null;
  }

  // Le chiavi si contano sul calendario in UTC: un passo di 24 ore locale salta o ripete un giorno al cambio d'ora.
  // `setUTCFullYear` e non Date.UTC: quello porta gli anni da 0 a 99 nel Novecento (la finestra dal 1/3/42 dava il 1942).
  function chiaveMs(k) { var d = new Date(0); d.setUTCFullYear(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)); return d.getTime(); }
  function chiaveDa(ms) { return new Date(ms).toISOString().slice(0, 10); }

  /** I giorni da `dal` ad `al` inclusi. PURA. */
  function giorniFra(dal, al) {
    if (!GIORNO_RE.test(String(dal)) || !GIORNO_RE.test(String(al)) || dal > al) return [];
    var out = [];
    for (var t = chiaveMs(dal), fine = chiaveMs(al); t <= fine; t += GIORNO_MS) out.push(chiaveDa(t));
    return out;
  }

  /**
   * I giorni da disegnare per la finestra della scheda ({ da, a } in ms, null = senza estremo). Senza inizio si parte
   * dal primo giorno con un dato; la fine non va oltre oggi. → { dal, al, giorni } o { troppi: n } oltre GIORNI_MAX. PURA.
   */
  function finestra(range, adesso, primo) {
    var r = range || {};
    var oggi = giornoDi(adesso);
    var dal = r.da != null ? giornoDi(r.da) : (GIORNO_RE.test(String(primo || '')) ? primo : oggi);
    var al = r.a != null ? giornoDi(r.a) : oggi;
    if (al > oggi) al = oggi;
    if (dal > al) return { dal: dal, al: al, giorni: [] };
    var n = Math.round((chiaveMs(al) - chiaveMs(dal)) / GIORNO_MS) + 1;
    if (n > GIORNI_MAX) return { dal: dal, al: al, giorni: [], troppi: n };
    return { dal: dal, al: al, giorni: giorniFra(dal, al) };
  }

  function FS() {
    var f = global.SN_FEEDBACK_STATS;
    if (!f || typeof f.mittenteDi !== 'function') throw new Error('feedbackAndamento: manca SN_FEEDBACK_STATS (va caricato prima)');
    return f;
  }

  /** L'origine di un feedback per il grafico degli arrivi. PURA. */
  function origineDi(fb) {
    var m = FS().mittenteDi(fb);
    switch (m.classe) {
      case 'owner': return 'owner';
      case 'utente': case 'filo_per_utente': return 'utenti';
      case 'sessione_locale': return 'sessione_locale';
      case 'routine':
        if (m.ruolo === 'manutentore') return 'manutentore';
        return RUOLI_AUDIT.indexOf(m.ruolo) >= 0 ? 'audit' : 'routine';
      default: return 'altro';
    }
  }

  /** Il primo giorno con un arrivo o una fusione: dove comincia «Tutto». PURA. */
  function primoGiorno(feedbacks) {
    var min = null;
    (Array.isArray(feedbacks) ? feedbacks : []).forEach(function (f) {
      var t = msDi(f && f.createdAt);
      if (t != null && (min == null || t < min)) min = t;
    });
    return min == null ? '' : giornoDi(min);
  }

  /**
   * Gli arrivi per giorno e origine, con gli `_id` di chi è arrivato: il clic su una barra apre proprio quelli.
   * `creatori`: il filtro per mittente della scheda (vuoto = tutti). → { giorno: { origine: [id] } } per i soli giorni
   * di `giorni`; un giorno senza arrivi ha {} (zero, non dato mancante). PURA.
   */
  function arriviIds(feedbacks, giorni, creatori) {
    var out = Object.create(null);
    (giorni || []).forEach(function (g) { out[g] = Object.create(null); });
    var filtro = Array.isArray(creatori) && creatori.length ? creatori : null;
    (Array.isArray(feedbacks) ? feedbacks : []).forEach(function (f) {
      var t = msDi(f && f.createdAt);
      if (t == null) return;
      var g = giornoDi(t);
      if (!out[g]) return;
      if (filtro && filtro.indexOf(FS().creatoreDi(f)) < 0) return;
      var o = origineDi(f);
      (out[g][o] = out[g][o] || []).push(f && f._id != null ? String(f._id) : '');
    });
    return out;
  }

  /** Arrivi per giorno e origine, contati: la stessa regola di arriviIds. → { giorno: { origine: n } }. PURA. */
  function arrivi(feedbacks, giorni, creatori) {
    var ids = arriviIds(feedbacks, giorni, creatori);
    var out = Object.create(null);
    Object.keys(ids).forEach(function (g) {
      out[g] = Object.create(null);
      Object.keys(ids[g]).forEach(function (o) { out[g][o] = ids[g][o].length; });
    });
    return out;
  }

  /** 'AAAA-MM-GG' → '17/12/2026', come le altre date della scheda. PURA. */
  function etichettaGiorno(g) {
    var p = String(g).split('-');
    return Number(p[2]) + '/' + Number(p[1]) + '/' + Number(p[0]);
  }

  /**
   * Fusioni su main per giorno: una per commit di fusione, nel giorno della prima chiusura che lo porta (le unite di un
   * pacchetto e un «già risolto» citano la stessa fusione). Prima della prima fusione segnata i giorni non hanno dato.
   * → { perGiorno: { giorno: n }, primo }. PURA.
   */
  function fusioni(feedbacks, giorni) {
    var prima = Object.create(null);
    (Array.isArray(feedbacks) ? feedbacks : []).forEach(function (f, i) {
      var t = msDi(f && f.fusoIl);
      if (t == null || t <= 0) return;
      var sha = String((f && f.fusioneSha) || '').trim();
      var chiave = sha ? 'sha:' + sha : 'id:' + String((f && f._id) || '#' + i);
      if (prima[chiave] == null || t < prima[chiave]) prima[chiave] = t;
    });
    var perGiorno = Object.create(null);
    var min = null;
    Object.keys(prima).forEach(function (k) {
      var g = giornoDi(prima[k]);
      if (min == null || g < min) min = g;
      perGiorno[g] = (perGiorno[g] || 0) + 1;
    });
    var out = Object.create(null);
    (giorni || []).forEach(function (g) { if (min != null && g >= min) out[g] = perGiorno[g] || 0; });
    return { perGiorno: out, primo: min || '' };
  }

  function intero(v) {
    var n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
  }
  function ore(v) {
    var n = Number(v);
    return v != null && Number.isFinite(n) && n >= 0 ? n : null;
  }

  /** Il documento del server, ridotto ai campi noti e validati; null se non è una fotografia. PURA. */
  function fotografiaDa(doc) {
    var d = doc && typeof doc === 'object' ? doc : null;
    if (!d || !GIORNO_RE.test(String(d.giorno || ''))) return null;
    var aperti = null;
    if (d.aperti && typeof d.aperti === 'object') {
      var pp = d.aperti.perPriorita || {};
      aperti = { perPriorita: {}, illeggibili: intero(d.aperti.illeggibili) || 0 };
      PRIORITA.forEach(function (p) { aperti.perPriorita[p.key] = intero(pp[p.key]) || 0; });
    }
    var fermi = null;
    if (d.fermi && typeof d.fermi === 'object') {
      fermi = {};
      FERMI.concat([{ key: 'tutti' }]).forEach(function (t) {
        var x = d.fermi[t.key] || {};
        fermi[t.key] = { n: intero(x.n) || 0, medianaOre: ore(x.medianaOre), massimaOre: ore(x.massimaOre) };
      });
    }
    var fila = d.fila && typeof d.fila === 'object'
      ? { accesa: d.fila.accesa === true, inFila: intero(d.fila.inFila) }
      : { accesa: false, inFila: null };
    return { giorno: String(d.giorno), presoIl: msDi(d.presoIl), aperti: aperti, fila: fila, fermi: fermi };
  }

  /**
   * Le colonne di un grafico: una per giorno, `voci` null = nessun dato quel giorno (niente barra, non zero).
   * `valori(giorno)` → { chiave: n } o null. PURA.
   */
  function colonne(giorni, elenco, valori) {
    return (giorni || []).map(function (g) {
      var v = valori(g);
      if (!v) return { giorno: g, voci: null, totale: null };
      var tot = 0;
      var voci = elenco.map(function (e) { var n = intero(v[e.key]) || 0; tot += n; return { key: e.key, label: e.label, n: n }; });
      return { giorno: g, voci: voci, totale: tot };
    });
  }

  /**
   * Altezze in percento del grafico: in numeri sulla colonna più alta, in percentuali ogni colonna piena a 100.
   * `quota` è la parte della voce sul suo giorno, in tutti e due i modi. PURA.
   */
  function altezze(cols, percentuali) {
    var max = 0;
    cols.forEach(function (c) { if (c.totale != null && c.totale > max) max = c.totale; });
    return {
      max: max,
      colonne: cols.map(function (c) {
        if (!c.voci) return { giorno: c.giorno, vuota: true, segmenti: [], totale: null, altezza: 0 };
        var scala = percentuali ? c.totale : max;
        return {
          giorno: c.giorno,
          vuota: false,
          totale: c.totale,
          altezza: c.totale && scala ? (percentuali ? 100 : (c.totale / max) * 100) : 0,
          segmenti: c.voci.filter(function (v) { return v.n > 0; }).map(function (v) {
            return {
              key: v.key, label: v.label, n: v.n,
              altezza: scala ? (v.n / scala) * 100 : 0,
              quota: c.totale ? Math.round((v.n / c.totale) * 1000) / 10 : 0,
            };
          }),
        };
      }),
    };
  }

  global.SN_FEEDBACK_ANDAMENTO = {
    COLLEZIONE: COLLEZIONE, GIORNO_RE: GIORNO_RE, GIORNI_MAX: GIORNI_MAX,
    PRIORITA: PRIORITA, ORIGINI: ORIGINI, FERMI: FERMI, RUOLI_AUDIT: RUOLI_AUDIT,
    giornoDi: giornoDi, giorniFra: giorniFra, finestra: finestra, origineDi: origineDi, primoGiorno: primoGiorno,
    arrivi: arrivi, arriviIds: arriviIds, etichettaGiorno: etichettaGiorno, fusioni: fusioni, fotografiaDa: fotografiaDa, colonne: colonne, altezze: altezze,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
