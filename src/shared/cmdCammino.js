// Parte di cmdClassify.js (#2401): da quali cartelle e con quali valori può partire ogni comando di una riga di sh, bash o zsh.
// Cammina sull'albero di cmdGrammatica.js come farebbe la shell e tiene tutte le possibilità: un cambio di cartella può non
// riuscire, un ramo può non partire, un ciclo può girare ancora. Prove: tests/unit/datiFiloConfine.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const {
    testoDellaParola, graffe, chiaveCwd, SPOSTAMENTI, programOf, alberi, listeDi, comandiDi, paroleDi, listeNelle, soloTesto, nomina, senzaCommentiPosix,
  } = P;

  // Il giudizio gira nel processo che disegna la finestra: oltre queste misure la ferma per secondi, e decide la riga com'è scritta.
  const VISITE_MAX = 3000;
  const STATI_MAX = 256;
  class Troppo extends Error {}
  const INTERROMPONO = new Set(['break', 'continue', 'exit', 'return']);

  // Uno stato: il contesto `c`, con la sua cartella, e i `valori` scritti nella riga, per nome.
  const chiave = (s) => `${chiaveCwd(s.c)}\n${!!s.c.soloDentro}\n${JSON.stringify(Object.entries(s.valori).sort())}`;
  const con = ({ c, valori }, nome, v) => {
    const nuovi = { ...valori };
    delete nuovi[nome];
    if (v !== null) nuovi[nome] = v;
    return { c, valori: nuovi };
  };

  // `visita(testo, stato)` guarda un comando coi suoi tubi e dà i contesti in cui la shell può trovarsi dopo. `note` raccoglie ciò
  // che il cammino non segue: allora conta anche la riga com'è scritta.
  function cammina(albero, c0, visita, note) {
    let visite = 0;
    const fatte = new Map();
    const guarda = (testo, s) => {
      const k = `${testo}\n${/\$/.test(testo) ? chiave(s) : chiaveCwd(s.c) + !!s.c.soloDentro}`;
      if (!fatte.has(k)) {
        if ((visite += 1) > VISITE_MAX) throw new Troppo();
        fatte.set(k, visita(testo, s));
      }
      return fatte.get(k);
    };
    const unisci = (...gruppi) => {
      const out = new Map();
      for (const s of gruppi.flat()) { const k = chiave(s); if (!out.has(k)) out.set(k, s); }
      if (out.size <= STATI_MAX) return [...out.values()];
      note.incompleto = true;
      const sole = new Map();
      for (const s of out.values()) { const k = chiave({ c: s.c, valori: {} }); if (!sole.has(k)) sole.set(k, { c: s.c, valori: {} }); }
      if (sole.size > STATI_MAX) throw new Troppo();
      return [...sole.values()];
    };

    // Il valore scritto di una parola, null se si sa solo eseguendo. Uno che cresce a ogni giro del ciclo non si segue.
    const valoreDi = (p, s, mutevoli) => {
      let t = '';
      for (const x of p.pezzi) {
        if (x.tipo === 'testo') { t += x.v; continue; }
        const v = x.tipo === 'variabile' && !mutevoli.has(x.nome) ? (x.nome === 'HOME' ? '~' : s.valori[x.nome]) : undefined;
        if (v === undefined) { note.incompleto = true; return null; }
        t += v;
      }
      return t;
    };
    // Le voci di un `for`, con le graffe aperte; null al posto di una che si sa solo eseguendo.
    const vociDi = (n, s, mutevoli) => (n.valori || []).flatMap((p) => {
      const v = valoreDi(p, s, mutevoli);
      if (v === null) return [null];
      if (p.pezzi.some((x) => x.tipo === 'testo' && !x.citato && x.v === '{')) return graffe([v]) || [null];
      return p.pezzi.some((x) => x.tipo === 'variabile' && !x.citato) ? v.split(/\s+/).filter(Boolean) : [v];
    });

    const testoDi = (n) => {
      if (n.tipo === 'prova') return `[ ${n.parole.map((p) => p.scritta).join(' ')} ]`;
      if (n.tipo !== 'semplice') return null;
      return n.comando && !n.rimandi.length && n.assegna.every((a) => P.DI_LINGUA.test(a.nome) && !listeNelle([a.parola]).length) ? n.comando : n.testo;
    };
    const assegnate = (liste) => liste.flatMap((l) => [...comandiDi(l)].flatMap((n) => (n.assegna || []).map((a) => a.nome)));
    const siFerma = (liste) => liste.some((l) => [...comandiDi(l)].some((n) => n.tipo === 'semplice' && n.parole.length && nomina(n, [INTERROMPONO])));

    // `da`: dove sta il pezzo. `prima`, i tubi che lo alimentano, ognuno coi suoi stati: partono una volta sola, all'inizio; `dopo`, chi
    // ne riceve l'uscita; `salta`, se un comando può essere saltato da un `break`; `mutevoli`, i nomi che il ciclo riassegna.
    function lista(l, stati, da) {
      let qui = stati;
      let sfondo = null;
      for (const v of l) {
        const partenza = v.sfondo && v.op !== ';' ? sfondo : qui;
        let r = tubo(v.tubo, partenza, da);
        // Dopo `&&` e `||` può non partire.
        if (v.op !== ';' || da.salta) r = unisci(partenza, r);
        // In sottofondo gira in un'altra shell, che questa non segue.
        if (v.sfondo) sfondo = r; else qui = r;
      }
      return qui;
    }

    function tubo(nodi, stati, da) {
      const testi = nodi.map(testoDi);
      if (testi.every((t) => t !== null)) {
        nodi.forEach((n, i) => parole(n, stati, { ...da, dopo: [...testi.slice(i + 1), ...da.dopo] }));
        const testo = [...testi, ...da.dopo].join(' | ');
        for (const p of da.prima) for (const s of p.stati) guarda([...p.testi, testo].join(' | '), s);
        const dopo = stati.map((s) => [s, guarda(testo, s)]);
        if (nodi.length === 1) return semplice(nodi[0], dopo, da);
        // Solo l'ultimo pezzo di un tubo può girare nella shell stessa, e solo in alcune.
        return nomeDi(nodi[nodi.length - 1], stati) ? unisci(stati, dopo.flatMap(([s, cs]) => cs.map((c) => ({ ...s, c })))) : stati;
      }
      let uscita = [];
      nodi.forEach((n, i) => {
        const prima = testi.slice(0, i).filter((t) => t !== null);
        uscita = nodo(n, stati, { ...da, prima: prima.length ? [...da.prima.map((p) => ({ ...p, testi: [...p.testi, ...prima] })), { testi: prima, stati }] : da.prima,
          dopo: [...testi.slice(i + 1).filter((t) => t !== null), ...da.dopo] }, testi[i]);
      });
      return nodi.length === 1 ? uscita : unisci(stati, uscita);
    }

    // Se il comando può cambiare cartella.
    const nomeDi = (n, stati) => n.tipo === 'semplice' && n.parole.length > 0 && stati.some((s) => {
      const t = n.parole[0].pezzi.map((x) => (x.tipo === 'variabile' ? s.valori[x.nome] ?? '' : x.v || '')).join('');
      return SPOSTAMENTI.has(programOf(t)) || SPOSTAMENTI.has(programOf(n.comando));
    });

    // I comandi dentro le parole e i documenti: girano prima, in un'altra shell.
    function parole(n, stati, da) {
      const fuori = { prima: [], dopo: [], salta: da.salta, mutevoli: da.mutevoli };
      for (const l of listeNelle(paroleDi(n, false))) lista(l, stati, fuori);
      for (const r of n.rimandi) {
        if (r.documento === undefined) continue;
        const legge = [...comandiDi([{ tubo: [n] }])].every(soloTesto);
        for (const l of listeNelle([r.parola])) lista(l, stati, { ...fuori, dopo: [...(legge ? [] : [testoDi(n) ?? 'sh']), ...da.dopo] });
        // Per un programma che può eseguirlo anche il testo di un documento è una riga.
        if (!legge && r.documento) for (const s of stati) guarda(r.documento, s);
      }
    }

    function semplice(n, dopo, da) {
      if (nomeDi(n, dopo.map(([s]) => s))) return unisci(dopo.flatMap(([s, cs]) => cs.map((c) => ({ ...s, c }))));
      const stati = dopo.map(([s]) => s);
      if (n.tipo !== 'semplice' || n.parole.length || !n.assegna.length) return stati;
      return unisci(stati.map((s) => n.assegna.reduce((x, a) => {
        const v = a.aggiunge ? null : valoreDi(a.parola, x, da.mutevoli);
        return con(x, a.nome, v);
      }, s)));
    }

    function nodo(n, stati, da, testo) {
      if (testo !== null) {
        for (const p of da.prima) for (const s of p.stati) guarda([...p.testi, testo, ...da.dopo].join(' | '), s);
        parole(n, stati, da);
        return semplice(n, stati.map((s) => [s, guarda([testo, ...da.dopo].join(' | '), s)]), da);
      }
      parole(n, stati, da);
      for (const r of n.rimandi) if (r.parola && r.documento === undefined) for (const s of stati) guarda(`cat ${r.op} ${r.parola.scritta}`, s);
      // Ciò che sta nel blocco finisce anche nel file del blocco.
      const dentro = { ...da, dopo: [...n.rimandi.filter((r) => r.op.startsWith('>') && r.parola).map((r) => `cat ${r.op} ${r.parola.scritta}`), ...da.dopo] };
      const dopo = struttura(n, stati, dentro);
      if (n.sotto) return stati;
      // Con una redirezione che non riesce il pezzo intero non parte.
      return n.rimandi.length ? unisci(stati, dopo) : dopo;
    }

    function struttura(n, stati, da) {
      if (n.tipo === 'gruppo') return lista(n.lista, stati, da);
      if (n.tipo === 'caso') return unisci(stati, ...n.rami.map((r) => lista(r, stati, da)));
      if (n.tipo === 'se') {
        let prova = stati;
        const uscite = n.rami.map((r) => { prova = lista(r.prima, prova, da); return lista(r.corpo, prova, da); });
        return unisci(...uscite, n.altro ? lista(n.altro, prova, da) : prova);
      }
      // Un ciclo: ogni giro parte da dove può averlo lasciato quello prima, finché non nascono posti nuovi.
      const corpo = listeDi(n);
      const giro = { ...da, salta: da.salta || siFerma(corpo), mutevoli: new Set([...da.mutevoli, ...assegnate(corpo)]) };
      const viste = new Set();
      let uscite = [];
      let coda = n.tipo === 'per' ? unisci(stati.map((s) => con(s, n.nome, null))) : stati;
      let gira = n.tipo === 'per' && !giro.salta;
      while (coda.length) {
        coda.forEach((s) => viste.add(chiave(s)));
        let fine;
        if (n.tipo === 'finche') {
          const prova = lista(n.prima, coda, giro);
          fine = lista(n.corpo, prova, giro);
          uscite = unisci(uscite, prova, giro.salta ? fine : []);
        } else {
          const voci = coda.map((s) => [s, n.valori ? vociDi(n, s, giro.mutevoli) : [null]]);
          if (voci.some(([, vv]) => !vv.some((v) => v !== null))) gira = false;
          fine = unisci(...voci.map(([s, vv]) => vv.flatMap((v) => lista(n.corpo, [con(s, n.nome, v)], giro))));
          uscite = unisci(uscite, fine);
          fine = unisci(fine.map((s) => con(s, n.nome, null)));
        }
        coda = fine.filter((s) => !viste.has(chiave(s)));
        if (viste.size > STATI_MAX) throw new Troppo();
      }
      return gira ? uscite : unisci(stati, uscite);
    }

    lista(albero, [{ c: c0, valori: {} }], { prima: [], dopo: [], salta: false, mutevoli: new Set() });
  }

  // Ciò che il cammino non sa seguire: voci di ciclo scritte da un comando, o un valore attaccato a uno che non si sa (`$x$f`).
  function daGuardareScritta(albero) {
    const tutti = [...comandiDi(albero)];
    const cicli = new Set(tutti.filter((n) => n.tipo === 'per').map((n) => n.nome));
    const mista = (p) => p.pezzi.some((x) => x.tipo === 'variabile' && cicli.has(x.nome)) && p.pezzi.some((x) => x.tipo === 'variabile' && !cicli.has(x.nome));
    return tutti.some((n) => (n.tipo === 'per' ? listeNelle(n.valori || []).length > 0 : (n.parole || []).some(mista)));
  }

  // Cammina su ogni lettura della riga. Vero se ogni comando è stato visto da ogni posto: se no conta anche la riga com'è scritta.
  // `nomi`, le variabili dell'ambiente di cui si conosce il valore: una riga che ne riassegna una non si segue.
  function camminaPosix(cmd, c, nomi, visita) {
    const tutti = alberi(senzaCommentiPosix(cmd, c), c);
    const note = { incompleto: false };
    for (const albero of tutti) {
      if (!albero) { note.incompleto = true; continue; }
      const dati = [...comandiDi(albero)].flatMap((n) => [...(n.assegna || []).map((a) => a.nome), ...(n.tipo === 'per' ? [n.nome] : [])]);
      if (dati.some((n) => nomi.some((x) => x.toLowerCase() === n.toLowerCase()))) { note.incompleto = true; continue; }
      if (daGuardareScritta(albero)) note.incompleto = true;
      try { cammina(albero, c, visita, note); } catch (e) { if (!(e instanceof Troppo)) throw e; note.incompleto = true; }
    }
    return !note.incompleto;
  }

  Object.assign(P, { camminaPosix });
})(typeof globalThis !== 'undefined' ? globalThis : self);
