// Il foglio come lo si guarda: dove sono i titoli, quali righe si vedono e in che ordine, i conti su una selezione, la
// ricerca in tutti i fogli. Lavora su tutte le righe, mai su quelle a schermo. Il libro non cambia mai.
//
// stato di un foglio: { titoli?: riga | -1, ordine?: { c, verso: 1 | -1 }, letture?: { [c]: tipo }, spente?: [c],
//                       filtri?: { [c]: { solo: [] } | { senza: [] } | { frase, tiene, tranne: [] } },
//                       colonne?: [c nell'ordine], nascoste?: bool }

(function (global) {
  'use strict';

  const T = () => global.SN_FOGLIO_TIPI;
  const F = () => global.SN_FOGLIO_FORMATI;

  const RIGHE_DEI_TITOLI = 40;
  const NESSUNA = new Set();
  const chiave =(r, c) => r * 16384 + c;

  // Minuscole e senza accenti: «Perché» si trova scrivendo «perche».
  function piano(s) {
    const t = String(s).toLowerCase();
    // eslint-disable-next-line no-control-regex
    return /^[\x00-\x7f]*$/.test(t) ? t : t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  // I modi di riconoscere una parola cercata in un testo già passato da `piano`; un numero vale comunque sia scritto.
  function prove(parola, esatte = false) {
    const p = piano(parola);
    const numeri = T().comeNumero(p, esatte).map((re) => (s) => re.test(s));
    if (!esatte) return [(s) => s.includes(p), ...numeri];
    const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}\\p{N}])`, 'u');
    return [(s) => re.test(s), ...numeri];
  }

  // Un filtro come prova su un testo: solo questi valori, tutti tranne questi, o quelli che contengono una frase (`tiene`
  // false: che non la contengono) tranne quelli cambiati a mano.
  function passaDi(filtro) {
    if (filtro.frase == null) {
      const elenco = new Set(filtro.solo || filtro.senza || []);
      return (t) => elenco.has(t) === !!filtro.solo;
    }
    const contiene = conFrase(filtro.frase);
    const cambiati = new Set(filtro.tranne || []);
    return (t) => (contiene(t) === !!filtro.tiene) !== cambiati.has(t);
  }
  function conFrase(frase) {
    const modi = prove(frase);
    return (s) => { const t = piano(s); return modi.some((p) => p(t)); };
  }

  /** Il filtro più corto che accende i `valori` ({ t, si }) come sono: un elenco, o una delle `frasi` scritte per sceglierli. */
  function filtroDi(valori, frasi) {
    const si = valori.filter((x) => x.si);
    const no = valori.filter((x) => !x.si);
    if (!no.length) return null;
    // Pochi scelti si ricordano come «solo questi», molti come «tutti tranne»: un valore nuovo nel file si comporta come
    // chi ha filtrato si aspetta.
    let meglio = si.length <= no.length ? { solo: si.map((x) => x.t) } : { senza: no.map((x) => x.t) };
    let quanti = Math.min(si.length, no.length);
    for (const frase of new Set(frasi.filter(Boolean))) {
      const contiene = conFrase(frase);
      for (const tiene of [true, false]) {
        const tranne = valori.filter((x) => (contiene(x.t) === tiene) !== x.si).map((x) => x.t);
        if (tranne.length < quanti) { meglio = { frase, tiene, tranne }; quanti = tranne.length; }
      }
    }
    return meglio;
  }

  // Quanto è largo un testo, a spanne: serve solo a scegliere quale misurare, la misura la prende la pagina col suo carattere.
  function spanna(t) {
    let n = 0;
    for (let i = 0; i < t.length; i++) {
      const k = t[i];
      n += /[A-Z]/.test(k) ? 9 : 'iljtfr.,:;\'|! ()[]'.includes(k) ? 4 : k === 'm' || k === 'w' ? 11 : 8;
    }
    return n;
  }

  function crea(libro) {
    const fogli = libro.fogli.map((f) => ({ f, titoliTrovati: undefined, letture: new Map(), vista: null, coperte: null, totali: new Map(), misure: new Map() }));
    const stileDi = (x) => libro.stili[x] || libro.stili[0] || { nf: 'General' };

    function grezzo(f, r, c) { const x = f.righe[r]; return x ? x.v[c] : undefined; }
    function testo(f, r, c) {
      const x = f.righe[r];
      if (!x) return '';
      const v = x.v[c];
      if (v == null) return '';
      if (typeof v === 'string') return v;
      if (typeof v === 'number') return F().formatta(v, stileDi(x.s ? x.s[c] : 0).nf, libro.dal1904);
      if (typeof v === 'boolean') return v ? 'VERO' : 'FALSO';
      return v.t || (v.n != null ? F().formatta(v.n, 'dd/mm/yyyy', false) : '');
    }
    const eData = (f, r, c) => {
      const v = grezzo(f, r, c);
      if (v && typeof v === 'object') return v.k === 'd';
      const x = f.righe[r];
      return typeof v === 'number' && F().eData(stileDi(x.s ? x.s[c] : 0).nf);
    };

    // Le celle unite in verticale valgono per ogni loro riga: ordinando o filtrando, il nome non resta solo sulla prima.
    function coperte(x) {
      if (!x.coperte) {
        x.coperte = new Map();
        for (const [r1, c1, r2, c2] of x.f.unioni) {
          if (c1 !== c2 && r1 === r2) continue;
          for (let r = r1; r <= Math.min(r2, x.f.righe.length - 1); r++) if (r !== r1) x.coperte.set(chiave(r, c1), r1);
        }
      }
      return x.coperte;
    }
    const riga = (x, r, c) => { const k = coperte(x); return k.size ? (k.get(chiave(r, c)) ?? r) : r; };

    const quanti = (v) => { let n = 0; for (const k of v) if (k != null && k !== '') n++; return n; };

    const misurabile = (v) => typeof v === 'number' || (!!v && typeof v === 'object')
      || (typeof v === 'string' && (!!T().nudo(v) || Number.isFinite(T().data(v, 'gma'))));

    // Vero se la riga `q` sta sopra colonne di numeri e date come fanno i titoli, e le righe `sopra` no: sono la testata
    // di una banca, non i primi dati di una tabella senza titoli.
    function spicca(f, q, sopra) {
      const simili = sopra.map(() => 0);
      let tipizzate = 0;
      f.righe[q].v.forEach((titolo, c) => {
        if (titolo == null || titolo === '') return;
        let pieni = 0;
        let misure = 0;
        for (let r = q + 1; r < f.righe.length && r < q + 60 && pieni < 30; r++) {
          const v = grezzo(f, r, c);
          if (v == null || v === '' || (typeof v === 'string' && T().vuoto(v))) continue;
          pieni++;
          if (misurabile(v)) misure++;
        }
        if (!pieni || misure < pieni * 0.8) return;
        tipizzate++;
        sopra.forEach((r, k) => { if (misurabile(grezzo(f, r, c))) simili[k]++; });
      });
      return tipizzate > 0 && simili.every((n) => n < tipizzate / 2);
    }

    // La riga dei titoli: la prima larga quanto la tabella e tutta di parole, che possono ripetersi («Valuta» due volte).
    // Sopra può esserci una testata quasi altrettanto larga. -1 se il foglio non ne ha.
    function trovaTitoli(f) {
      const prime = [];
      const n = Math.min(f.righe.length, RIGHE_DEI_TITOLI * 2);
      const larghe = [];
      for (let r = 0; r < n; r++) {
        const q = f.righe[r] ? quanti(f.righe[r].v) : 0;
        prime.push(q);
        if (q) larghe.push(q);
      }
      if (!larghe.length) return -1;
      const tipica = larghe.slice().sort((a, b) => a - b)[larghe.length >> 1];
      const minima = Math.max(f.colonne > 1 ? 2 : 1, Math.ceil(tipica * 0.6));
      const fine = Math.min(n, RIGHE_DEI_TITOLI);
      const pieneDi = (r) => f.righe[r].v.filter((x) => x != null && x !== '');
      const diTitoli = (r) => {
        const v = pieneDi(r);
        return f.righe.length > r + 1 && v.every((x) => typeof x === 'string' && !misurabile(x) && x.length < 120)
          && (v.length < 2 || new Set(v.map((x) => piano(x))).size > 1);
      };
      const sopra = [];
      for (let r = 0; r < fine; r++) {
        if (prime[r] < minima) continue;
        if (diTitoli(r)) {
          if (sopra.length) { if (spicca(f, r, sopra)) return r; sopra.push(r); continue; }
          // Una testata di sole parole ha qualche cella in meno dei titoli che le stanno sotto.
          for (let q = r + 1; q < fine; q++) {
            if (prime[q] > prime[r] && diTitoli(q) && !pieneDi(q).some((x) => T().vuoto(x)) && spicca(f, q, [r])) return q;
          }
          return r;
        }
        // Gli anni o i mesi in testa a un riepilogo («Voce, 2023, 2024») sono titoli anche se sono numeri.
        const v = pieneDi(r);
        if (!sopra.length && v.length > 1 && typeof v[0] === 'string' && v.slice(1).every((x) => /^(19|20)\d\d$/.test(String(x)))) return r;
        sopra.push(r);
      }
      return -1;
    }

    function titoliDi(x, stato) {
      if (Number.isInteger(stato.titoli) && stato.titoli < x.f.righe.length) return stato.titoli;
      if (x.titoliTrovati === undefined) x.titoliTrovati = trovaTitoli(x.f);
      return x.titoliTrovati;
    }

    // Le righe di totale: in fondo quando si ordina, fuori dai conti e dai filtri. Dipendono solo dal file.
    function totaliDi(x, primo) {
      if (!x.totali.has(primo)) {
        const { f } = x;
        const lettura = new Map();
        x.totali.set(primo, global.SN_FOGLIO_TOTALI.trova(f.righe, primo, {
          numeriche: () => {
            for (let c = 0; c < f.colonne; c++) { const l = letturaDi(x, c, primo, NESSUNA, {}); if (l.tipo === 'numero') lettura.set(c, l); }
            return [...lettura.keys()];
          },
          valore: (r, c) => T().valore(grezzo(f, r, c), lettura.get(c)),
          conData: (r) => f.righe[r].v.some((v, c) => (typeof v === 'string' ? Number.isFinite(T().data(v, 'gma')) : v != null && eData(f, r, c))),
        }));
      }
      return x.totali.get(primo);
    }

    function letturaDi(x, c, primo, senza, stato) {
      const forzata = (stato.letture && stato.letture[c]) || '';
      const k = `${c}:${primo}:${senza.size}:${forzata}`;
      let l = x.letture.get(k);
      if (!l) {
        const { f } = x;
        const fine = f.righe.length;
        let r = primo;
        const prossima = () => { while (r < fine && senza.has(r)) r++; return r < fine ? { done: false, value: grezzo(f, r++, c) } : { done: true }; };
        const valori = { [Symbol.iterator]: () => ({ next: prossima }) };
        l = T().analizza(valori, { decimale: libro.decimale, forzata, eData: () => eData(f, r - 1, c) });
        x.letture.set(k, l);
      }
      return l;
    }

    function vista(i, stato = {}) {
      const x = fogli[i];
      const { f } = x;
      const titoli = titoliDi(x, stato);
      const primo = titoli + 1;
      const totali = totaliDi(x, primo);
      const spente = new Set(stato.spente || []);
      const mostra = !!stato.nascoste;
      const nate = [];
      for (let c = 0; c < f.colonne; c++) nate.push(c);
      const scelte = (stato.colonne || []).filter((c) => c < f.colonne);
      const ordineCol = [...new Set([...scelte, ...nate])];
      const colonne = ordineCol.filter((c) => !spente.has(c) && (mostra || !f.colNascoste.has(c)));
      const filtri = Object.entries(stato.filtri || {}).filter(([c]) => Number(c) < f.colonne).map(([c, v]) => [Number(c), passaDi(v)]);
      let righe = [];
      let totale = 0;
      let righeNascoste = 0;
      for (let r = primo; r < f.righe.length; r++) {
        // Le righe vuote in mezzo si vedono solo nell'ordine del file.
        const piena = !!f.righe[r] && quanti(f.righe[r].v) > 0;
        if (f.righeNascoste.has(r)) { if (piena) righeNascoste++; if (!mostra) continue; }
        if (piena && !totali.has(r)) totale++;
        if (filtri.length && (totali.has(r) || !piena || !filtri.every(([c, passa]) => passa(testo(f, riga(x, r, c), c))))) continue;
        righe.push(r);
      }
      const o = stato.ordine && stato.ordine.c < f.colonne ? stato.ordine : null;
      if (o) {
        const l = letturaDi(x, o.c, primo, totali, stato);
        const ordinabili = righe.filter((r) => !totali.has(r) && f.righe[r] && quanti(f.righe[r].v));
        const n = new Map();
        const t = new Map();
        for (const r of ordinabili) {
          const rr = riga(x, r, o.c);
          const v = T().valore(grezzo(f, rr, o.c), l);
          if (Number.isFinite(v)) n.set(r, v);
          else t.set(r, testo(f, rr, o.c));
        }
        const coll = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
        // I vuoti stanno in fondo in tutti e due i versi: chi ordina cerca i valori.
        ordinabili.sort((a, b) => {
          const na = n.get(a);
          const nb = n.get(b);
          if (na !== undefined && nb !== undefined) return (na - nb) * o.verso || a - b;
          if (na !== undefined || nb !== undefined) {
            const s = na === undefined ? t.get(a) : t.get(b);
            if (!s) return na === undefined ? 1 : -1;
            return (na !== undefined ? -1 : 1) * o.verso;
          }
          const ta = t.get(a);
          const tb = t.get(b);
          if (!ta || !tb) return !ta && !tb ? a - b : ta ? -1 : 1;
          return coll.compare(ta, tb) * o.verso || a - b;
        });
        righe = ordinabili.concat(righe.filter((r) => totali.has(r)));
      }
      const naturale = !o && !filtri.length;
      // Le righe vuote in fondo non sono righe da guardare.
      if (naturale) while (righe.length && !(f.righe[righe[righe.length - 1]] && (quanti(f.righe[righe[righe.length - 1]].v) || (f.righe[righe[righe.length - 1]].s || []).length))) righe.pop();
      const viste = naturale ? 0 : righe.filter((r) => !totali.has(r)).length;
      const posto = new Map();
      colonne.forEach((c, j) => posto.set(c, j));
      x.vista = { righe, colonne, posto, primo, totali, naturale, stato, titoli };
      return {
        righe: righe.length, prima: Math.max(0, titoli), titoli, naturale,
        totale, viste: naturale ? totale : viste,
        righeNascoste, colNascoste: [...f.colNascoste].filter((c) => c < f.colonne).length, spente: spente.size, mostraNascoste: mostra,
        motivo: f.motivo || '',
        colonne: colonne.map((c) => {
          const l = letturaDi(x, c, primo, totali, stato);
          return {
            c, titolo: titoli >= 0 ? testo(f, titoli, c) : '', lettera: global.SN_FOGLIO_XLSX.nomeColonna(c), tipo: l.tipo, dubbio: l.dubbio || '',
            ...daMisurare(x, c, primo), delFile: f.larghezze[c] || 0, filtrata: !!(stato.filtri && stato.filtri[c]), ordine: o && o.c === c ? o.verso : 0,
          };
        }),
      };
    }

    // I testi su cui la pagina misura la colonna: il più lungo, e quello che ne lascia fuori uno su venti. Si guardano le
    // prime righe e un campione delle altre, dove i numeri d'ordine crescono di una cifra.
    const MISURATO = 160;
    const daMisura = (x, r, c) => {
      const s = x.f.righe[r].s;
      return { t: testo(x.f, r, c).slice(0, MISURATO), b: !!(s && s[c] != null && stileDi(s[c]).b) };
    };
    function daMisurare(x, c, primo) {
      const k = `${c}:${primo}`;
      if (!x.misure.has(k)) x.misure.set(k, trovaDaMisurare(x, c, primo));
      return x.misure.get(k);
    }
    function trovaDaMisurare(x, c, primo) {
      const { f } = x;
      const trovati = [];
      const guarda = (r) => { const t = testo(f, r, c); if (t) trovati.push([spanna(t.slice(0, MISURATO)), r]); };
      let r = primo;
      for (; r < f.righe.length && trovati.length < 200; r++) guarda(r);
      for (const passo = Math.max(1, Math.floor((f.righe.length - r) / 200)); r < f.righe.length; r += passo) guarda(r);
      if (!trovati.length) return { lungo: null, tipico: null };
      trovati.sort((a, b) => a[0] - b[0]);
      return { lungo: daMisura(x, trovati[trovati.length - 1][1], c), tipico: daMisura(x, trovati[Math.floor((trovati.length - 1) * 0.95)][1], c) };
    }
    /** Il testo più lungo fra tutti quelli che si vedono in una colonna. */
    function piuLungo(i, c) {
      const x = fogli[i];
      let meglio = [0, -1];
      for (const r of x.vista.righe) { const n = spanna(testo(x.f, r, c).slice(0, MISURATO)); if (n > meglio[0]) meglio = [n, r]; }
      return meglio[1] < 0 ? null : daMisura(x, meglio[1], c);
    }

    function cella(x, r, c, stato) {
      const { f } = x;
      const rr = x.vista && !x.vista.naturale ? riga(x, r, c) : r;
      const t = testo(f, rr, c);
      const v = grezzo(f, rr, c);
      const st = f.righe[rr] && f.righe[rr].s && f.righe[rr].s[c] != null ? stileDi(f.righe[rr].s[c]) : null;
      const out = { t };
      if (r > x.vista.titoli) {
        const l = letturaDi(x, c, x.vista.primo, x.vista.totali, stato);
        if (st && st.al) out.al = st.al;
        else if (typeof v === 'number' || (v && typeof v === 'object' && v.k !== 'e') || (l.tipo !== 'testo' && Number.isFinite(T().valore(v, l)))) out.al = 'right';
        else if (typeof v === 'boolean') out.al = 'center';
      }
      if (st) { if (st.fondo) out.fondo = st.fondo; if (st.ink) out.ink = st.ink; if (st.b) out.b = 1; }
      if (f.formule.has(chiave(rr, c))) out.f = f.formule.get(chiave(rr, c)) || ' ';
      return out;
    }

    // Le righe da disegnare, da `da` ad `a` della vista. Le unioni che toccano la finestra arrivano a parte, intere.
    function finestra(i, da, a, sopra = false) {
      const x = fogli[i];
      const V = x.vista;
      const elenco = sopra ? Array.from({ length: Math.max(0, V.titoli) }, (_, k) => k) : V.righe;
      const righe = [];
      for (let k = Math.max(0, da); k < Math.min(a, elenco.length); k++) {
        const r = elenco[k];
        righe.push({ k, r, nascosta: x.f.righeNascoste.has(r), celle: V.colonne.map((c) => (x.f.righe[r] ? cella(x, r, c, V.stato) : { t: '' })) });
      }
      const unioni = [];
      if (V.naturale || sopra) {
        const posti = new Map();
        const trova = (r) => { if (!posti.size) elenco.forEach((q, k) => posti.set(q, k)); return posti.get(r); };
        for (const [r1, c1, r2, c2] of x.f.unioni) {
          const dentro = sopra ? r1 < V.titoli : r1 > V.titoli;
          if (!dentro) continue;
          const k1 = trova(r1);
          const k2 = trova(r2) ?? k1;
          const j1 = V.posto.get(c1);
          const j2 = V.posto.get(c2) ?? j1;
          if (k1 == null || j1 == null || j2 < j1 || k2 < da || k1 >= a) continue;
          // Colonne spostate dall'utente: un'unione a pezzi non si disegna.
          if (j2 - j1 > c2 - c1) continue;
          unioni.push({ k: k1, j: j1, alte: k2 - k1 + 1, larghe: j2 - j1 + 1, cella: cella(x, r1, c1, V.stato) });
        }
      }
      return { righe, unioni };
    }

    // I numeri di un rettangolo della vista: le date e i codici non si sommano, e il conto dice quante celle ha usato. Un
    // totale scritto nel file conta solo se si sono scelti totali e nient'altro: insieme alle sue voci le raddoppierebbe.
    function conti(i, k1, k2, j1, j2) {
      const x = fogli[i];
      const V = x.vista;
      const { f } = x;
      const o = { celle: 0, numeri: 0, somma: 0, min: Infinity, max: -Infinity, totaliFuori: 0 };
      let resto = 0;
      let decimali = 0;
      const fine = Math.min(k2, V.righe.length - 1);
      let conVoci = false;
      let totali = 0;
      for (let k = k1; k <= fine; k++) {
        if (V.totali.has(V.righe[k])) totali++;
        else if (!conVoci) conVoci = !!f.righe[V.righe[k]] && quanti(f.righe[V.righe[k]].v) > 0;
      }
      if (conVoci) o.totaliFuori = totali;
      for (let j = j1; j <= Math.min(j2, V.colonne.length - 1); j++) {
        const c = V.colonne[j];
        const l = letturaDi(x, c, V.primo, V.totali, V.stato);
        for (let k = k1; k <= fine; k++) {
          const r = V.righe[k];
          if (conVoci && V.totali.has(r)) continue;
          const v = grezzo(f, r, c);
          if (v == null || v === '') continue;
          o.celle++;
          if (l.tipo === 'data' || eData(f, r, c)) continue;
          const n = T().valore(v, l);
          if (!Number.isFinite(n)) continue;
          o.numeri++;
          // Somma compensata: mille importi coi centesimi non devono finire in …,9999.
          const y = n - resto;
          const t = o.somma + y;
          resto = (t - o.somma) - y;
          o.somma = t;
          const d = /\.(\d+)$/.exec(String(Number(n.toPrecision(15))));
          decimali = Math.max(decimali, d ? Math.min(d[1].length, 6) : 0);
          if (n < o.min) o.min = n;
          if (n > o.max) o.max = n;
        }
      }
      o.somma = Number(o.somma.toPrecision(15));
      o.media = o.numeri ? Number((o.somma / o.numeri).toPrecision(15)) : NaN;
      o.decimali = decimali;
      return o;
    }

    // La colonna intera di ciò che si vede.
    function contiColonna(i, c) {
      const V = fogli[i].vista;
      const j = V.posto.get(c);
      return conti(i, 0, V.righe.length - 1, j, j);
    }

    // I valori di una colonna con quante volte compaiono, contati sulle righe che gli altri filtri lasciano passare.
    function valori(i, c) {
      const x = fogli[i];
      const V = x.vista;
      const { f } = x;
      const altri = Object.entries(V.stato.filtri || {}).filter(([k]) => Number(k) !== c).map(([k, v]) => [Number(k), passaDi(v)]);
      const conta = new Map();
      const quanto = new Map();
      const lettura = letturaDi(x, c, V.primo, V.totali, V.stato);
      for (let r = V.primo; r < f.righe.length; r++) {
        if (V.totali.has(r) || !f.righe[r] || !quanti(f.righe[r].v) || (f.righeNascoste.has(r) && !V.stato.nascoste)) continue;
        if (!altri.every(([k, passa]) => passa(testo(f, riga(x, r, k), k)))) continue;
        const rr = riga(x, r, c);
        const t = testo(f, rr, c);
        const n = conta.get(t);
        if (!n) { const q = T().valore(grezzo(f, rr, c), lettura); if (Number.isFinite(q)) quanto.set(t, q); }
        conta.set(t, (n || 0) + 1);
      }
      const mio = V.stato.filtri && V.stato.filtri[c];
      const passa = mio ? passaDi(mio) : () => true;
      // Un valore escluso che gli altri filtri azzerano resta in elenco: senza, non si potrebbe più riaccendere.
      if (mio) for (const t of mio.solo || mio.senza || mio.tranne || []) if (!conta.has(t)) conta.set(t, 0);
      // Un Collator solo: localeCompare con le opzioni, su centinaia di migliaia di valori, tiene fermo il lavoratore per secondi.
      const coll = new Intl.Collator('it', { numeric: true });
      // Date e numeri a pari conto vanno per valore: come scritte, «09/03» verrebbe prima di «15/01».
      return [...conta].map(([t, n]) => ({ t, n, si: passa(t), q: quanto.has(t) ? quanto.get(t) : Infinity }))
        .sort((a, b) => b.n - a.n || (a.t ? 0 : 1) - (b.t ? 0 : 1) || (a.q < b.q ? -1 : a.q > b.q ? 1 : coll.compare(a.t, b.t)))
        .map(({ t, n, si }) => ({ t, n, si }));
    }

    // ── la ricerca ──────────────────────────────────────────────────────────
    const pianoDi = (f, r) => {
      const x = f.righe[r];
      let s = '';
      for (let c = 0; c < x.v.length; c++) if (x.v[c] != null) s += `${piano(testo(f, r, c))}\n`;
      return s;
    };
    let vocabolario = null;

    // Quanto una riga è ciò che si cercava, da 0: una cella dice la frase intera; la frase a pezzi di parola; una cella ha
    // tutte le parole; le parole sono sparse per la riga. A pari merito resta l'ordine del file.
    function grado(parole, prove) {
      const frase = parole.join(' ');
      const intera = new RegExp(`(?<![\\p{L}\\p{N}]|\\d[.,])${frase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}]|[.,]\\d)`, 'u');
      const tutte = (s) => prove.every((alt) => alt.some((p) => p(s)));
      return (s) => (intera.test(s) ? 0 : s.includes(frase) ? 1 : tutte(s) ? 2 : 3);
    }

    function cercaCon(parole, prove, dove, max) {
      const gradoDi = grado(parole, prove);
      const perGrado = [[], [], [], []];
      let quante = 0;
      for (const i of dove) {
        const { f, vista: V } = fogli[i];
        const inVista = V ? new Set(V.righe) : null;
        for (let r = 0; r < f.righe.length; r++) {
          if (!f.righe[r]) continue;
          const s = pianoDi(f, r);
          if (!prove.every((alt) => alt.some((p) => p(s)))) continue;
          quante++;
          const g = Math.min(...s.split('\n').map(gradoDi));
          const out = perGrado[g];
          if (out.length >= max) continue;
          const pieni = [];
          let c = -1;
          let prima = -1;
          for (let k = 0; k < f.righe[r].v.length; k++) {
            const t = testo(f, r, k);
            if (!t) continue;
            pieni.push(k);
            const q = `${piano(t)}\n`;
            if (c < 0 && g < 3 && q.split('\n').some((x) => gradoDi(x) === g)) c = k;
            if (prima < 0 && prove.some((alt) => alt.some((p) => p(q)))) prima = k;
          }
          if (c < 0) c = prima < 0 ? pieni[0] : prima;
          const accanto = pieni.filter((k) => k !== c).slice(0, 3).map((k) => testo(f, r, k));
          const titoli = V ? V.titoli : titoliDi(fogli[i], {});
          out.push({ foglio: i, r, c, testo: testo(f, r, c), accanto, fuori: r > titoli && !!inVista && !inVista.has(r) });
        }
      }
      return { righe: perGrado.flat().slice(0, max), quante };
    }

    function cerca(frase, { solo = -1, esatte = false, max = 500 } = {}) {
      const parole = piano(frase).split(/\s+/).filter(Boolean);
      if (!parole.length) return { righe: [], quante: 0, simili: false };
      const dove = solo >= 0 ? [solo] : fogli.map((_, i) => i);
      const strette = parole.map((p) => prove(p, esatte));
      const primo = cercaCon(parole, strette, dove, max);
      if (primo.quante || esatte) return { ...primo, simili: false };
      // Niente di uguale: si riprova con le parole del file che distano un errore di battitura.
      if (!vocabolario) {
        vocabolario = new Set();
        for (const { f } of fogli) for (let r = 0; r < f.righe.length; r++) if (f.righe[r]) for (const w of pianoDi(f, r).split(/[^\p{L}\p{N}]+/u)) if (w.length > 2 && !/^\d+$/.test(w)) vocabolario.add(w);
      }
      const larghe = parole.map((p, i) => {
        if (!/\p{L}/u.test(p)) return strette[i];
        // Una parola che nel file c'è può essere anche lei un refuso di un'altra: le vicine si aggiungono, non la sostituiscono.
        const altre = global.SN_NOVITA.simili(p, [...vocabolario].filter((w) => !w.includes(p)));
        return [...strette[i], ...altre.map((w) => (s) => s.includes(w))];
      });
      const r = cercaCon(parole, larghe, dove, max);
      return { ...r, simili: r.quante > 0 };
    }

    // Dove sta una riga del file nella vista di adesso; -1 se un filtro la tiene fuori.
    function dove(i, r, c) {
      const V = fogli[i].vista;
      return { k: V.righe.indexOf(r), j: V.posto.get(c) ?? -1, sopra: r <= V.titoli, nascosta: fogli[i].f.righeNascoste.has(r) };
    }

    // ── ciò che esce: testo a colonne e tabella HTML, solo di quello che si vede ──
    const html = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
    const perTsv = (s) => (/[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    function copia(i, k1, k2, j1, j2, conTitoli) {
      const x = fogli[i];
      const V = x.vista;
      const cols = V.colonne.slice(j1, j2 + 1);
      const righe = [];
      const t = [];
      if (conTitoli && V.titoli >= 0) {
        const nomi = cols.map((c) => testo(x.f, V.titoli, c));
        righe.push(nomi.map(perTsv).join('\t'));
        t.push(`<tr>${nomi.map((s) => `<th>${html(s)}</th>`).join('')}</tr>`);
      }
      for (let k = k1; k <= Math.min(k2, V.righe.length - 1); k++) {
        const celle = cols.map((c) => testo(x.f, V.naturale ? V.righe[k] : riga(x, V.righe[k], c), c));
        righe.push(celle.map(perTsv).join('\t'));
        t.push(`<tr>${celle.map((s) => `<td>${html(s)}</td>`).join('')}</tr>`);
      }
      // Una cella sola è il suo testo, non una tabella di una casella.
      if (righe.length === 1 && cols.length === 1) return { testo: testo(x.f, V.naturale ? V.righe[k1] : riga(x, V.righe[k1], cols[0]), cols[0]), html: '' };
      return { testo: righe.join('\n'), html: `<table>${t.join('')}</table>` };
    }

    const elenco = () => libro.fogli.map((f) => ({ nome: f.nome, nascosto: f.nascosto, righe: f.righe.reduce((n, x) => n + (x && quanti(x.v) ? 1 : 0), 0), motivo: f.motivo || '' }));

    return { elenco, vista, finestra, conti, contiColonna, piuLungo, valori, cerca, dove, copia };
  }

  global.SN_FOGLIO_VISTA = Object.freeze({ crea, conFrase, filtroDi });
})(typeof globalThis !== 'undefined' ? globalThis : self);
