// Gli elenchi dove ogni lavoro aggiunge una riga, uniti nella fusione tenendo le righe dei due lati (#3036): la regola che
// il driver del rebase, la prova degli unit sulla fusione e il server applicano uguale. Niente dipendenze né globali
// dell'app: il server la incorpora (bake) e non esegue mai i testi che unisce. Sentinella: tests/unit/elenchiFusione.test.mjs.

(function (global) {
  'use strict';

  const FILE = Object.freeze(['src/shared/capabilities.js', 'src/shared/constants.js', 'src/shared/messages.js', 'PATTERNS.md']);
  // Righe diverse fra un lato e la base oltre le quali l'unione non si tenta (resta un conflitto, col motivo): il conto
  // tiene in memoria circa il quadrato di questo numero, e anche un ramo vecchio di settimane ne cambia poche centinaia.
  const TETTO_DIFFERENZE = 3000;

  const righeDi = (t) => String(t).split('\n');

  /** Le coppie di righe uguali di `a` e `b` lungo una via più corta (Myers), dalla prima. PURA. */
  function coppieUguali(a, b) {
    const n = a.length;
    const m = b.length;
    let inizio = 0;
    while (inizio < n && inizio < m && a[inizio] === b[inizio]) inizio++;
    let fine = 0;
    while (fine < n - inizio && fine < m - inizio && a[n - 1 - fine] === b[m - 1 - fine]) fine++;
    const A = a.slice(inizio, n - fine);
    const B = b.slice(inizio, m - fine);
    const N = A.length;
    const M = B.length;
    const max = N + M;
    if (max > TETTO_DIFFERENZE * 4) return null;
    const off = max + 1;
    const v = new Int32Array(2 * max + 3);
    const tracce = [];
    let D = -1;
    for (let d = 0; d <= max && D < 0; d++) {
      if (d > TETTO_DIFFERENZE) return null;
      tracce.push(v.slice(off - d - 1, off + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let x = (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) ? v[off + k + 1] : v[off + k - 1] + 1;
        let y = x - k;
        while (x < N && y < M && A[x] === B[y]) { x++; y++; }
        v[off + k] = x;
        if (x >= N && y >= M) { D = d; break; }
      }
    }
    const mezzo = [];
    let x = N;
    let y = M;
    for (let d = D; d > 0; d--) {
      const vp = tracce[d];
      const k = x - y;
      const prima = (k === -d || (k !== d && vp[k - 1 + d + 1] < vp[k + 1 + d + 1])) ? k + 1 : k - 1;
      const px = vp[prima + d + 1];
      const py = px - prima;
      const sx = prima === k + 1 ? px : px + 1;
      while (x > sx) { x--; y--; mezzo.push([x, y]); }
      x = px;
      y = py;
    }
    while (x > 0 && y > 0) { x--; y--; mezzo.push([x, y]); }
    const out = [];
    for (let i = 0; i < inizio; i++) out.push([i, i]);
    for (let k = mezzo.length - 1; k >= 0; k--) out.push([mezzo[k][0] + inizio, mezzo[k][1] + inizio]);
    for (let i = fine; i > 0; i--) out.push([n - i, m - i]);
    return out;
  }

  /** Le modifiche che portano `base` a `ora`: `{ da, a, righe }`, le righe [da, a) della base sostituite da `righe`. PURA. */
  function modifiche(base, ora) {
    const coppie = coppieUguali(base, ora);
    if (!coppie) return null;
    const out = [];
    let pi = -1;
    let pj = -1;
    for (const [i, j] of [...coppie, [base.length, ora.length]]) {
      if (i > pi + 1 || j > pj + 1) out.push({ da: pi + 1, a: i, righe: ora.slice(pj + 1, j) });
      pi = i;
      pj = j;
    }
    return out;
  }

  const rientro = (r) => /^[ \t]*/.exec(r)[0].length;
  const piene = (righe) => righe.filter((r) => r.trim());

  // Cosa fa di una riga aggiunta una voce: due aggiunte con la stessa voce sono una chiave doppia, non due righe.
  function vociDi(file, righe) {
    const out = [];
    const testo = piene(righe);
    if (!testo.length) return out;
    if (/\.md$/.test(file)) {
      for (const r of testo) { const m = /\]\((patterns\/[^)\s]+\.md)\)/.exec(r); if (m) out.push(`pattern ${m[1]}`); }
      return out;
    }
    const livello = Math.min(...testo.map(rientro));
    for (const r of testo) {
      const id = /\bid\s*:\s*(['"])([^'"\\]+)\1/.exec(r);
      if (id && /capabilities\.js$/.test(file)) out.push(`id ${id[2]}`);
      if (rientro(r) !== livello) continue;
      const k = /^\s*(?:(['"])([^'"\\]+)\1|([A-Za-z_$][\w$]*))\s*:(?!:)\s*(.*)$/.exec(r);
      if (!k) continue;
      out.push(`chiave ${k[2] || k[3]}`);
      const valore = /^(['"])([^'"\\]*)\1/.exec(k[4]);
      if (valore && /messages\.js$/.test(file)) out.push(`valore ${valore[2]}`);
    }
    return out;
  }

  // Un sorgente che dopo l'unione non si compila resta un conflitto. Compilato, mai eseguito.
  function compila(file, src) {
    if (!/\.js$/.test(file)) return null;
    try {
      // eslint-disable-next-line no-new-func
      Function(String(src));
      return null;
    } catch (e) {
      return `l'unione non darebbe un sorgente valido (${String((e && e.message) || e).slice(0, 120)})`;
    }
  }

  const tocca = (x, y) => Math.max(x.da, y.da) <= Math.min(x.a, y.a);
  const uguali = (x, y) => x.da === y.da && x.a === y.a && x.righe.length === y.righe.length && x.righe.every((r, i) => r === y.righe[i]);

  /**
   * L'elenco `file` di `main` e di `ramo`, partiti da `base`, in uno solo. Le modifiche lontane si applicano tutte e due;
   * due aggiunte nello stesso punto si tengono tutte e due, prima quella di main; una riga cambiata da tutti e due, o
   * un'aggiunta attaccata a una riga cambiata dall'altro, o due aggiunte con la stessa voce, restano un conflitto. PURA.
   * → { ok: true, src, unite: <punti con le aggiunte dei due lati> } | { ok: false, motivo }
   */
  function uniscaElenco({ file, base, main, ramo }) {
    const no = (motivo) => ({ ok: false, motivo: `${file}: ${motivo}` });
    if (!FILE.includes(file)) return no('non è un elenco che si unisce da sé');
    if ([base, main, ramo].some((t) => typeof t !== 'string')) return no('manca uno dei tre lati');
    const B = righeDi(base);
    const mm = modifiche(B, righeDi(main));
    const mr = modifiche(B, righeDi(ramo));
    if (!mm || !mr) return no('i due lati sono troppo lontani dalla base per unirli a macchina');
    const tutte = [...mm.map((h) => Object.assign({ lato: 'main' }, h)), ...mr.map((h) => Object.assign({ lato: 'ramo' }, h))]
      .sort((x, y) => x.da - y.da || x.a - y.a || (x.lato === 'main' ? -1 : 1));
    // Le modifiche che si toccano, anche attraverso una terza, stanno nello stesso gruppo.
    const gruppi = [];
    for (const h of tutte) {
      const g = gruppi.find((gr) => gr.some((x) => x.lato !== h.lato && tocca(x, h)));
      if (g) g.push(h); else gruppi.push([h]);
    }
    for (let i = 0; i < gruppi.length; i++) {
      for (let j = i + 1; j < gruppi.length; j++) {
        if (gruppi[i].some((x) => gruppi[j].some((y) => x.lato !== y.lato && tocca(x, y)))) {
          gruppi[i].push(...gruppi[j]);
          gruppi.splice(j, 1);
          j = i;
        }
      }
    }
    const applicate = [];
    let unite = 0;
    for (const g of gruppi) {
      const lati = new Set(g.map((h) => h.lato));
      if (lati.size === 1) { applicate.push(...g); continue; }
      if (g.length === 2 && uguali(g[0], g[1])) { applicate.push(g[0]); continue; }
      const [m, r] = [g.find((h) => h.lato === 'main'), g.find((h) => h.lato === 'ramo')];
      const pura = (h) => h.da === h.a;
      if (g.length !== 2 || !pura(m) || !pura(r) || m.da !== r.da) {
        return no(`main e il ramo hanno cambiato la stessa riga (riga ${Math.min(...g.map((h) => h.da)) + 1} della base)`);
      }
      const vm = new Set(vociDi(file, m.righe));
      const doppia = vociDi(file, r.righe).find((x) => vm.has(x));
      if (doppia) return no(`main e il ramo aggiungono tutti e due la voce «${doppia.replace(/^\S+ /, '')}»`);
      applicate.push({ da: m.da, a: m.a, righe: [...m.righe, ...r.righe] });
      unite++;
    }
    applicate.sort((x, y) => x.da - y.da);
    const out = [];
    let pos = 0;
    for (const h of applicate) {
      for (; pos < h.da; pos++) out.push(B[pos]);
      out.push(...h.righe);
      pos = h.a;
    }
    for (; pos < B.length; pos++) out.push(B[pos]);
    const src = out.join('\n');
    const rotto = compila(file, src);
    if (rotto) return no(rotto);
    return { ok: true, src, unite };
  }

  /** Gli elenchi che vanno uniti: quelli che main e il ramo hanno cambiato tutti e due, in modo diverso. PURA. */
  function daUnire({ file, base, main, ramo }) {
    return FILE.includes(file) && typeof base === 'string' && typeof main === 'string' && typeof ramo === 'string'
      && main !== base && ramo !== base && main !== ramo;
  }

  global.SN_ELENCHI_FUSIONE = { FILE, TETTO_DIFFERENZE, modifiche, vociDi, uniscaElenco, daUnire };
})(typeof globalThis !== 'undefined' ? globalThis : this);
