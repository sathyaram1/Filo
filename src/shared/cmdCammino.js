// Parte di cmdClassify.js (#2401): da quali cartelle e con quali valori può partire ogni comando di una riga di sh, bash o zsh.
// Cammina sull'albero di cmdGrammatica.js come farebbe la shell e tiene tutte le possibilità: un cambio di cartella può non
// riuscire, un ramo può non partire, un ciclo può girare ancora. Prove: tests/unit/datiFiloConfine.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const {
    testoDellaParola, graffe, chiaveCwd, SPOSTAMENTI, programOf, alberi, listeDi, comandiDi, ovunque, paroleDi, listeNelle, soloTesto, testoDi,
    senzaCommentiPosix, JOLLY,
  } = P;

  // Il giudizio gira nel processo che disegna la finestra: oltre queste misure la ferma per secondi, e decide la riga com'è scritta.
  const VISITE_MAX = 3000;
  const PASSI_MAX = 30000;
  const STATI_MAX = 256;
  const POSTI_MAX = 48;
  const VALORE_MAX = 4096;
  class Troppo extends Error {}
  const INTERROMPONO = new Set(['break', 'continue']);
  // Danno un valore alle variabili che nominano: i primi solo se c'è un `=`, gli ultimi a qualunque.
  const LO_TENGONO = new Set(['export', 'declare', 'typeset', 'local', 'readonly']);
  const DANNO_VALORI = new Set([...LO_TENGONO, 'read', 'unset', 'mapfile', 'readarray', 'getopts', 'printf', 'let']);
  const CAMBIANO_TUTTO = new Set(['eval', 'source', '.']);
  // In un valore o in un percorso, il posto di un pezzo che si sa solo eseguendo.
  const IGNOTO = '\uE0F2';

  // Uno stato: il contesto `c` con la sua cartella, i `valori` scritti nella riga, per nome, e, solo se la riga torna indietro
  // (`cd -`, `popd`), la cartella di prima (`vecchia`) e quelle messe da parte (`pila`). `rimasta`: l'ultimo cambio di cartella può non
  // essere riuscito; `salito`: dopo di quello si è andati nella cartella sopra.
  const chiave = (s) => [chiaveCwd(s.c), !!s.c.soloDentro, !!s.rimasta, !!s.salito, JSON.stringify(Object.entries(s.valori).sort()),
    s.vecchia ? chiaveCwd(s.vecchia) : '', (s.pila || []).map(chiaveCwd).join(':')].join('\n');
  const con = (s, nome, v) => {
    if (v === null ? !(nome in s.valori) : s.valori[nome] === v) return s;
    const valori = { ...s.valori };
    delete valori[nome];
    if (v !== null) valori[nome] = v;
    return { ...s, valori };
  };
  const TORNA = /(?:^|\s)-(?=$|[\s;&|)}])|\bpopd\b/;

  // `visita(testo, stato)` guarda un comando coi suoi tubi e dà i contesti in cui la shell può trovarsi dopo. `note` raccoglie ciò
  // che il cammino non segue: allora conta anche la riga com'è scritta.
  function cammina(albero, c0, { variabili, visita, note, torna }) {
    let visite = 0;
    let passi = 0;
    const fatte = new Map();
    const guarda = (testo, s) => {
      const k = `${testo}\n${chiaveCwd(s.c)}\n${!!s.c.soloDentro}\n${/\$/.test(testo) ? JSON.stringify(Object.entries(s.valori).sort()) : ''}`;
      if (!fatte.has(k)) {
        const dove = visita(testo, s);
        // Una cartella più in basso costa di più: si chiede al disco un pezzo alla volta.
        visite += dove.reduce((t, c) => t + 1 + ((c.cwd && c.cwd.segs) || []).length / 8, 0);
        if (visite > VISITE_MAX) throw new Troppo();
        // Chi è rimasto dov'era ha lo stesso contesto di partenza, non una cartella uguale: `cd .` si è mosso.
        fatte.set(k, dove.map((c) => (c === s.c ? null : c)));
      }
      return fatte.get(k).map((c) => c || s.c);
    };
    const senzaDoppi = (stati) => {
      if ((passi += stati.length) > PASSI_MAX) throw new Troppo();
      return [...new Map(stati.map((s) => [chiave(s), s])).values()];
    };
    const unisci = (...gruppi) => {
      const out = senzaDoppi(gruppi.flat());
      if (out.length <= STATI_MAX) return out;
      note.incompleto = true;
      const sole = senzaDoppi(out.map((s) => ({ ...s, valori: {} })));
      if (sole.length > STATI_MAX) throw new Troppo();
      return sole;
    };

    // Il valore di una parola, con IGNOTO al posto di ciò che si sa solo eseguendo; null se è tutto così. Uno che cresce a ogni
    // giro del ciclo non si segue.
    const valoreDi = (p, s, mutevoli) => {
      let t = '';
      for (const x of p.pezzi) {
        if (x.tipo === 'testo') { t += x.v; continue; }
        if (x.tipo === 'variabile' && mutevoli.has(x.nome)) { note.incompleto = true; return null; }
        t += (x.tipo === 'variabile' ? s.valori[x.nome] ?? variabili[x.nome] ?? (x.nome === 'HOME' ? '~' : undefined) : undefined) ?? IGNOTO;
      }
      if (/^\uE0F2+$/.test(t)) return null;
      if (t.length <= VALORE_MAX) return t;
      note.incompleto = true;
      return null;
    };
    // Le voci di un `for`, con le graffe aperte; null al posto di una che si sa solo eseguendo.
    const vociDi = (n, s, mutevoli) => (n.valori || []).flatMap((p) => {
      const v = valoreDi(p, s, mutevoli);
      if (v === null) return [null];
      if (p.pezzi.some((x) => x.tipo === 'testo' && !x.citato && x.v === '{')) return graffe([v]) || [null];
      return p.pezzi.some((x) => x.tipo === 'variabile' && !x.citato) ? v.split(/\s+/).filter(Boolean) : [v];
    });

    const assegnate = (liste) => liste.flatMap((l) => [...comandiDi(l)].flatMap((n) => (n.assegna || []).map((a) => a.nome)));

    // Dove può stare la shell dopo un pezzo che è riuscito (`ok`) e dopo uno che no (`ko`): `&&`, `||` e i rami di un `if` partono da lì.
    const esito = (stati) => ({ ok: stati, ko: stati });
    const esiti = (...e) => ({ ok: unisci(...e.map((x) => x.ok)), ko: unisci(...e.map((x) => x.ko)) });
    const tutti = ({ ok, ko }) => (ok === ko ? ok : unisci(ok, ko));

    // `da`: dove sta il pezzo. `prima`, i tubi che lo alimentano, ognuno coi suoi stati: partono una volta sola, all'inizio; `dopo`, chi
    // ne riceve l'uscita; `fermi`, per ogni ciclo attorno, dove stava la shell a un `break`; `mutevoli`, i nomi che il ciclo riassegna.
    function lista(l, stati, da) {
      let r = esito(stati);
      let inizio = stati;
      l.forEach((v, i) => {
        if (v.op === ';') {
          inizio = tutti(r);
          r = negato(v.tubo, inizio, da);
        } else if (v.op === '&&') {
          const x = negato(v.tubo, r.ok, da);
          r = { ok: x.ok, ko: unisci(r.ko, x.ko) };
        } else {
          const x = negato(v.tubo, r.ko, da);
          r = { ok: unisci(r.ok, x.ok), ko: x.ko };
        }
        // In sottofondo la catena gira in un'altra shell, che questa non segue.
        if (v.sfondo && (!l[i + 1] || l[i + 1].op === ';')) r = esito(inizio);
      });
      return r;
    }
    function negato(nodi, stati, da) {
      const r = tubo(nodi, stati, da);
      return nodi.nega ? { ok: r.ko, ko: r.ok } : r;
    }

    function tubo(nodi, stati, da) {
      if ((passi += stati.length) > PASSI_MAX) throw new Troppo();
      const testi = nodi.map(testoDi);
      if (testi.every((t) => t !== null)) {
        nodi.forEach((n, i) => parole(n, stati, { ...da, dopo: [...testi.slice(i + 1), ...da.dopo] }));
        const dopo = passa([...testi, ...da.dopo], stati, da);
        // Solo l'ultimo pezzo di un tubo può girare nella shell stessa, e solo in alcune.
        const uscita = semplice(nodi[nodi.length - 1], dopo, da);
        return nodi.length === 1 ? uscita : esiti(esito(stati), uscita);
      }
      let uscita = null;
      nodi.forEach((n, i) => {
        const prima = testi.slice(0, i).filter((t) => t !== null);
        const suo = { ...da, dopo: [...testi.slice(i + 1).filter((t) => t !== null), ...da.dopo] };
        if (prima.length) suo.prima = [...da.prima.map((p) => ({ ...p, testi: [...p.testi, ...prima] })), { testi: prima, stati }];
        uscita = nodo(n, stati, suo, testi[i]);
      });
      return nodi.length === 1 ? uscita : esiti(esito(stati), uscita);
    }

    // Un tubo di soli comandi: da ogni stato, i contesti in cui può lasciare la shell. Chi lo alimenta è partito da dove stava.
    function passa(testi, stati, da) {
      const testo = testi.join(' | ');
      for (const p of da.prima) for (const s of p.stati) guarda([...p.testi, testo].join(' | '), s);
      return stati.map((s) => [s, guarda(testo, s)]);
    }

    // I comandi dentro le parole e i documenti: girano prima, in un'altra shell.
    function parole(n, stati, da) {
      const fuori = { prima: [], dopo: [], fermi: [], mutevoli: da.mutevoli };
      for (const l of listeNelle(paroleDi(n, false))) lista(l, stati, fuori);
      for (const r of n.rimandi) {
        if (r.documento === undefined) continue;
        const legge = [...comandiDi([{ tubo: [n] }])].every(soloTesto);
        for (const l of listeNelle([r.parola])) lista(l, stati, { ...fuori, dopo: [...(legge ? [] : [testoDi(n) ?? 'sh']), ...da.dopo] });
        // Per un programma che può eseguirlo anche il testo di un documento è una riga.
        if (!legge && r.documento) for (const s of stati) guarda(r.documento, s);
      }
    }

    // Gli stati dopo un comando solo, dati i contesti in cui può aver lasciato la shell.
    function semplice(n, dopo, da) {
      const stati = dopo.map(([s]) => s);
      if (n.tipo !== 'semplice') return esito(stati);
      const nome = n.parole.length ? testoDellaParola(n.parole[0]) : '';
      // Con un file che non si apre il comando non parte, e la shell può saltare anche l'assegnazione.
      const saltato = n.rimandi.every((r) => r.documento !== undefined || /^(?:\d+|-|\/dev\/null)$/.test(r.parola ? testoDellaParola(r.parola) ?? '' : '')) ? [] : stati;
      if (n.parole.length && (nome === null || SPOSTAMENTI.has(programOf(nome)) || SPOSTAMENTI.has(programOf(n.comando)))) {
        const ok = [];
        const ko = [...saltato];
        for (const [s, cs] of dopo) {
          const mossi = dopoIlCambio(n, s, cs, da);
          // Verso una cartella che non si sa qual è può essere riuscito: conta quella di prima.
          ok.push(...mossi.filter((x) => !x.rimasta || cs.every((c) => c === s.c || (c.soloDentro && !s.c.soloDentro))));
          ko.push(...mossi.filter((x) => x.rimasta));
        }
        return { ok: unisci(ok), ko: unisci(ko) };
      }
      if (!n.parole.length) {
        return esito(n.assegna.length ? unisci(saltato, stati.map((s) => n.assegna.reduce((x, a) => con(x, a.nome, a.aggiunge ? null : valoreDi(a.parola, x, da.mutevoli)), s))) : stati);
      }
      if (nome === 'exit') return esito([]);
      if (INTERROMPONO.has(nome) && da.fermi.length) {
        for (const f of n.parole.length > 1 ? da.fermi : da.fermi.slice(-1)) f.push(...stati);
        return esito([]);
      }
      if (CAMBIANO_TUTTO.has(nome)) return esito(unisci(stati.map((s) => ({ ...s, valori: {} }))));
      if (!DANNO_VALORI.has(nome)) return esito(stati);
      return esito(unisci(saltato, stati.map((s) => n.parole.slice(1).reduce((x, p) => {
        const m = /^(\w+)(=?)/.exec(p.scritta);
        if (!m || (!m[2] && LO_TENGONO.has(nome))) return x;
        const v = m[2] && !da.mutevoli.has(m[1]) ? valoreDi(p, x, da.mutevoli) : null;
        return con(x, m[1], v === null ? null : v.slice(m[0].length));
      }, s))));
    }

    function dopoIlCambio(n, s, cs, da) {
      const verso = n.parole.slice(1).map(testoDellaParola);
      const via = programOf(testoDellaParola(n.parole[0]) || '');
      const a = (c, pila) => [c ? { ...s, c, vecchia: s.c, pila, rimasta: false } : { ...s, rimasta: true }];
      if (torna && via === 'popd') return a((s.pila || [])[0], (s.pila || []).slice(1));
      if (torna && via === 'cd' && verso.length === 1 && verso[0] === '-') return a(s.vecchia, s.pila);
      // `cd $x` con `x` vuota porta nella cartella personale.
      const dove = n.parole.slice(1).filter((p) => !/^-/.test(p.scritta));
      const vuoto = dove.length === 1 && dove[0].pezzi.every((x) => x.tipo !== 'testo' && !x.citato) && !valoreDi(dove[0], s, da.mutevoli);
      return (vuoto && s.c.home ? [...cs, { ...s.c, cwd: s.c.home, soloDentro: true }] : cs).map((c) => {
        if (c === s.c) return { ...s, rimasta: true };
        const mosso = { ...s, c, rimasta: false, salito: !!s.salito || (!!s.rimasta && chiaveCwd(s.c).startsWith(chiaveCwd(c))) };
        return torna ? { ...mosso, vecchia: s.c, pila: via === 'pushd' ? [s.c, ...(s.pila || [])] : s.pila } : mosso;
      });
    }

    function nodo(n, stati, da, testo) {
      parole(n, stati, da);
      if (testo !== null) return semplice(n, passa([testo, ...da.dopo], stati, da), da);
      const file = n.rimandi.filter((r) => r.parola && r.documento === undefined).map((r) => [r.op, `cat ${r.op} ${r.parola.scritta}`]);
      for (const [, t] of file) for (const s of stati) guarda(t, s);
      // Ciò che sta nel blocco finisce anche nel file del blocco.
      const dopo = struttura(n, stati, { ...da, dopo: [...file.filter(([op]) => op.startsWith('>')).map(([, t]) => t), ...da.dopo] });
      if (n.sotto) return esito(stati);
      // Con una redirezione che non riesce il pezzo intero non parte.
      return n.rimandi.length ? { ok: dopo.ok, ko: unisci(dopo.ko, stati) } : dopo;
    }

    function struttura(n, stati, da) {
      if (n.tipo === 'gruppo') return lista(n.lista, stati, da);
      if (n.tipo === 'caso') return esiti(esito(stati), ...n.rami.map((r) => lista(r, stati, da)));
      if (n.tipo !== 'se') return esito(ciclo(n, stati, da));
      let resto = stati;
      const uscite = n.rami.map((r) => { const prova = lista(r.prima, resto, da); resto = prova.ko; return lista(r.corpo, prova.ok, da); });
      return esiti(...uscite, n.altro ? lista(n.altro, resto, da) : esito(resto));
    }

    // Il giro dopo parte da dove può averlo lasciato quello prima. Dove si arriva con un `cd ..` dopo un cambio non riuscito, e ogni
    // giro sale di uno in più, conta un percorso scritto, non una ricerca che scende.
    const giroDopo = (stati) => unisci(stati.map((s) => (s.salito && !s.c.soloDentro ? { ...s, c: { ...s.c, soloDentro: true } } : s)));
    // Il corpo di un ciclo che non si sa quanto giri, finché non nascono posti nuovi. `unGiro` dà dove finisce e da dove si esce.
    function ripeti(stati, unGiro) {
      const viste = new Set();
      let uscite = [];
      let coda = stati;
      while (coda.length) {
        coda.forEach((s) => viste.add(chiave(s)));
        const [fine, esce] = unGiro(coda);
        uscite = unisci(uscite, esce);
        // Un giro che entra ogni volta più in basso non finirebbe mai.
        if (viste.size > POSTI_MAX) { note.incompleto = true; break; }
        coda = giroDopo(fine).filter((s) => !viste.has(chiave(s)) && !viste.has(chiave({ ...s, c: { ...s.c, soloDentro: false } })));
      }
      return uscite;
    }
    function ciclo(n, stati, da) {
      const mutevoli = new Set([...da.mutevoli, ...assegnate(listeDi(n))]);
      if (n.tipo === 'finche') {
        return ripeti(stati, (coda) => {
          const fermi = [];
          const giro = { ...da, mutevoli, fermi: [...da.fermi, fermi] };
          const prova = lista(n.prima, coda, giro);
          const [entra, esce] = n.fuori ? [prova.ko, prova.ok] : [prova.ok, prova.ko];
          return [[...tutti(lista(n.corpo, entra, giro)), ...fermi], [...esce, ...fermi]];
        });
      }
      return unisci(...stati.map((s) => {
        let qui = [s];
        let uscite = [];
        // Una voce scritta è un giro; una con un jolly uno o più, una che si sa solo eseguendo anche nessuno.
        (n.valori ? vociDi(n, s, da.mutevoli) : [null]).forEach((v, k) => {
          const gira = (coda, nomi) => {
            const fermi = [];
            const fine = tutti(lista(n.corpo, coda.map((x) => con(x, n.nome, v)), { ...da, mutevoli: nomi, fermi: [...da.fermi, fermi] }));
            uscite = unisci(uscite, fermi);
            return unisci(fine, fermi);
          };
          if (k) qui = giroDopo(qui);
          if (v !== null && !JOLLY.test(v)) qui = gira(qui, da.mutevoli);
          else qui = unisci(v === null ? qui : [], ripeti(qui, (coda) => { const fine = gira(coda, mutevoli); return [fine, fine]; }));
        });
        return unisci(qui, uscite);
      }));
    }

    lista(albero, [{ c: c0, valori: {} }], { prima: [], dopo: [], fermi: [], mutevoli: new Set() });
  }

  // Ciò che il cammino non sa seguire: voci di ciclo scritte da un comando, o un valore attaccato a uno che non si sa (`$x$f`).
  function daGuardareScritta(tutti) {
    const cicli = new Set(tutti.filter((n) => n.tipo === 'per').map((n) => n.nome));
    const mista = (p) => p.pezzi.some((x) => x.tipo === 'variabile' && cicli.has(x.nome)) && p.pezzi.some((x) => x.tipo === 'variabile' && !cicli.has(x.nome));
    return tutti.some((n) => (n.tipo === 'per' ? listeNelle(n.valori || []).length > 0 : (n.parole || []).some(mista)));
  }

  // Cammina su ogni lettura della riga. Vero se ogni comando è stato visto da ogni posto: se no conta anche la riga com'è scritta.
  // `variabili`, quelle dell'ambiente di cui si conosce il valore: una riga che ne riassegna una non si segue.
  function camminaPosix(cmd, c, variabili, visita) {
    const note = { incompleto: false };
    const fisse = Object.keys(variabili).map((x) => x.toLowerCase());
    for (const albero of alberi(senzaCommentiPosix(cmd, c), c)) {
      const tutti = albero ? [...ovunque(albero)] : [];
      const date = tutti.flatMap((n) => [...(n.assegna || []).map((a) => a.nome), ...(n.tipo === 'per' ? [n.nome] : [])]);
      if (!albero || date.some((n) => fisse.includes(n.toLowerCase()))) { note.incompleto = true; continue; }
      if (daGuardareScritta(tutti)) note.incompleto = true;
      try { cammina(albero, c, { variabili, visita, note, torna: TORNA.test(cmd) }); } catch (e) { if (!(e instanceof Troppo)) throw e; note.incompleto = true; }
    }
    return !note.incompleto;
  }

  Object.assign(P, { camminaPosix, IGNOTO });
})(typeof globalThis !== 'undefined' ? globalThis : self);
