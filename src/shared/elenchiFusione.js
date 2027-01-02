// Gli elenchi dove ogni lavoro aggiunge una riga, uniti tenendo le righe dei due lati (#3036): la stessa regola per driver
// del rebase, finish:check e server, che la incorpora (bake). Nessuna dipendenza; i testi uniti non si eseguono né si
// compilano. Sentinella: tests/unit/elenchiFusione.test.mjs.

(function (global) {
  'use strict';

  // Le parti di messages.js (#2497): i tipi nuovi entrano lì. In .gitattributes non ci sono, il controllo di sicurezza
  // ferma chi lo tocca: le uniscono il server e finish:check, nel rebase restano un conflitto di git.
  const PARTI_MESSAGGI = ['comuni', 'schede', 'siti', 'scaricamenti', 'documenti', 'cartelle', 'chat', 'filo', 'wallet', 'giochi', 'feedback', 'gestione', 'redteam']
    .map((nome) => `src/shared/messages/${nome}.js`);
  const FILE = Object.freeze(['src/shared/capabilities.js', 'src/shared/constants.js', 'src/shared/messages.js', ...PARTI_MESSAGGI, 'PATTERNS.md', 'PATTERNS-SICUREZZA.md']);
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
      // Lo stesso nome dichiarato due volte rompe il file: è una voce anche quella.
      const d = /^\s*(?:export\s+)?(?:const|let|var|class|(?:async\s+)?function\*?)\s+([A-Za-z_$][\w$]*)/.exec(r);
      if (d) { out.push(`nome ${d[1]}`); continue; }
      const k =/^\s*(?:(['"])([^'"\\]+)\1|([A-Za-z_$][\w$]*))\s*:(?!:)\s*(.*)$/.exec(r);
      if (!k) continue;
      out.push(`chiave ${k[2] || k[3]}`);
      const valore = /^(['"])([^'"\\]*)\1/.exec(k[4]);
      if (valore && /messages(\.js|\/[^/]+\.js)$/.test(file)) out.push(`valore ${valore[2]}`);
    }
    return out;
  }

  const tocca = (x, y) => Math.max(x.da, y.da) <= Math.min(x.a, y.a);
  const uguali = (x, y) => x.da === y.da && x.a === y.a && x.righe.length === y.righe.length && x.righe.every((r, i) => r === y.righe[i]);
  const pura = (h) => h.da === h.a;
  // Lo scontro è sulla stessa riga della base: cambiata dai due lati, o un'aggiunta in mezzo a un tratto che l'altro
  // sostituisce. Righe attaccate e aggiunte accanto a una riga cambiata no: le giudicano le sentinelle sull'unione.
  function scontro(x, y) {
    if (pura(x) && pura(y)) return false;
    if (pura(x)) return y.da < x.da && x.da < y.a;
    if (pura(y)) return x.da < y.da && y.da < x.a;
    return x.da < y.a && y.da < x.a;
  }

  /**
   * L'elenco `file` di `main` e di `ramo`, partiti da `base`, in uno solo. Le modifiche su righe diverse della base si
   * applicano tutte, anche attaccate; due aggiunte nello stesso punto si tengono tutte e due, prima quella di main. Una
   * riga cambiata da tutti e due, o due modifiche vicine che portano la stessa voce, restano un conflitto. PURA.
   * → { ok: true, src, unite: <punti dove si sono unite modifiche dei due lati> } | { ok: false, motivo }
   */
  function uniscaElenco({ file, base, main, ramo }) {
    const no = (motivo) => ({ ok: false, motivo: `${file}: ${motivo}` });
    if (!FILE.includes(file)) return no('non è un elenco che si unisce da sé');
    if ([base, main, ramo].some((t) => typeof t !== 'string')) return no('manca uno dei tre lati');
    const B = righeDi(base);
    const mm = modifiche(B, righeDi(main));
    const mr = modifiche(B, righeDi(ramo));
    if (!mm || !mr) return no('i due lati sono troppo lontani dalla base per unirli a macchina');
    const diMain = mm.map((h) => Object.assign({ lato: 'main' }, h));
    // La stessa modifica fatta dai due lati si tiene una volta.
    const delRamo = mr.filter((h) => !mm.some((x) => uguali(x, h))).map((h) => Object.assign({ lato: 'ramo' }, h));
    for (const x of diMain) {
      const y = delRamo.find((h) => scontro(x, h));
      if (y) return no(`main e il ramo hanno cambiato la stessa riga (riga ${Math.max(x.da, y.da) + 1} della base)`);
    }
    const tutte = [...diMain, ...delRamo].sort((x, y) => x.da - y.da || x.a - y.a || (x.lato === 'main' ? -1 : 1));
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
    let unite = 0;
    for (const g of gruppi) {
      if (new Set(g.map((h) => h.lato)).size === 1) continue;
      const vm = new Set(g.filter((h) => h.lato === 'main').flatMap((h) => vociDi(file, h.righe)));
      const doppia = g.filter((h) => h.lato === 'ramo').flatMap((h) => vociDi(file, h.righe)).find((x) => vm.has(x));
      if (doppia) return no(`main e il ramo aggiungono tutti e due la voce «${doppia.replace(/^\S+ /, '')}»`);
      unite++;
    }
    // Nello stesso punto prima le aggiunte (di main, poi del ramo), poi la riga sostituita.
    const applicate = tutte.slice().sort((x, y) => x.da - y.da || (pura(x) ? 0 : 1) - (pura(y) ? 0 : 1) || (x.lato === 'main' ? -1 : 1));
    const out = [];
    let pos = 0;
    for (const h of applicate) {
      for (; pos < h.da; pos++) out.push(B[pos]);
      out.push(...h.righe);
      pos = h.a;
    }
    for (; pos < B.length; pos++) out.push(B[pos]);
    return { ok: true, src: out.join('\n'), unite };
  }

  /** Gli elenchi che vanno uniti: quelli che main e il ramo hanno cambiato tutti e due, in modo diverso. PURA. */
  function daUnire({ file, base, main, ramo }) {
    return FILE.includes(file) && typeof base === 'string' && typeof main === 'string' && typeof ramo === 'string'
      && main !== base && ramo !== base && main !== ramo;
  }

  global.SN_ELENCHI_FUSIONE = { FILE, TETTO_DIFFERENZE, modifiche, vociDi, uniscaElenco, daUnire };
})(typeof globalThis !== 'undefined' ? globalThis : this);
