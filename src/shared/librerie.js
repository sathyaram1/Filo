// Quando un aggiornamento delle librerie di altri può entrare su main senza che nessuno lo guardi (#4394). Fonte unica: la
// usa lo script che lo prepara (scripts/release-librerie.mjs) e il server, che la incorpora al deploy e la rifà prima di
// fondere. Le ragioni: patterns/le-librerie-si-aggiornano-da-sole.md. Prove: tests/unit/librerie.test.mjs.

(function (global) {
  'use strict';

  // Una versione manomessa di solito si scopre in ore o pochi giorni: il danno evitato è codice ostile da tutti gli utenti.
  const GIORNI_ATTESA = 7;
  const FILE = Object.freeze(['package.json', 'package-lock.json']);
  const REGISTRO = 'https://registry.npmjs.org/';
  const SETTE_ZIP = 'filo-7-zip';
  const URL_SETTE_ZIP = /^https:\/\/raw\.githubusercontent\.com\/sathyaram1\/Filo\/([0-9a-f]{40})\/(filo-7-zip-(\d\d\.\d\d)-r\d+)\.tgz$/;
  const NOME = /^(@[a-z0-9~-][a-z0-9._~-]*\/)?[a-zA-Z0-9~-][a-zA-Z0-9._~-]*$/;
  const VERSIONE = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
  const IMPRONTA = /^sha512-[A-Za-z0-9+/]{86}==$/;
  const INTERVALLO = /^\^?\d+\.\d+\.\d+$/;
  const DIPENDENZE = ['dependencies', 'devDependencies', 'optionalDependencies', 'overrides'];

  const oggetto = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const uguali = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /** Ogni copia di una libreria nel lock. PURA. */
  function copie(lock) {
    return Object.entries(oggetto(oggetto(lock).packages)).filter(([percorso]) => percorso).map(([percorso, v]) => ({
      percorso,
      nome: String((v && v.name) || percorso.split('node_modules/').pop()),
      versione: String((v && v.version) || ''),
      resolved: String((v && v.resolved) || ''),
      integrity: String((v && v.integrity) || ''),
      script: !!(v && v.hasInstallScript),
      dentro: !!(v && (v.link || v.inBundle)),
    }));
  }

  /** L'indirizzo è quello di quella libreria a quella versione: un nome non può portare i byte di un'altra. PURA. */
  function indirizzoGiusto({ nome, versione, resolved }) {
    if (nome === SETTE_ZIP) return URL_SETTE_ZIP.test(resolved);
    return resolved === `${REGISTRO}${nome}/-/${nome.split('/').pop()}-${versione}.tgz`;
  }

  /**
   * Cosa cambia da un lock all'altro: `cambiate` [{ nome, versione, resolved, integrity, prima: [versioni] }], `nuove`
   * [nomi mai visti prima], `problemi` [testi: ciò che nessun aggiornamento onesto fa]. PURA.
   */
  function confronta(prima, dopo) {
    const note = new Map();
    for (const c of copie(prima)) note.set(c.nome, [...(note.get(c.nome) || []), c]);
    const cambiate = new Map();
    const nuove = new Set();
    const problemi = new Set();
    for (const c of copie(dopo)) {
      const di = `${c.nome} ${c.versione}`;
      const vecchie = note.get(c.nome) || [];
      const stessa = vecchie.find((v) => v.versione === c.versione);
      if (stessa) {
        if (stessa.resolved !== c.resolved || stessa.integrity !== c.integrity) problemi.add(`${di}: stessa versione, altri byte`);
        continue;
      }
      if (!NOME.test(c.nome) || !VERSIONE.test(c.versione) || c.dentro || !indirizzoGiusto(c)) problemi.add(`${di}: indirizzo inatteso`);
      if (!IMPRONTA.test(c.integrity)) problemi.add(`${di}: senza impronta sha512`);
      if (!vecchie.length) nuove.add(c.nome);
      else if (c.script && !vecchie.some((v) => v.script)) problemi.add(`${di}: adesso ha uno script di installazione`);
      cambiate.set(`${c.nome}@${c.versione}`, { nome: c.nome, versione: c.versione, resolved: c.resolved, integrity: c.integrity, prima: [...new Set(vecchie.map((v) => v.versione))] });
    }
    return { cambiate: [...cambiate.values()], nuove: [...nuove], problemi: [...problemi] };
  }

  /** In package.json cambiano solo i numeri di versione di librerie che c'erano già. → testi di ciò che non va. PURA. */
  function soloVersioni(prima, dopo) {
    const a = { ...oggetto(prima), version: '' };
    const b = { ...oggetto(dopo), version: '' };
    const no = [];
    for (const campo of DIPENDENZE) {
      const vecchi = oggetto(a[campo]);
      const nuovi = oggetto(b[campo]);
      for (const k of new Set([...Object.keys(vecchi), ...Object.keys(nuovi)])) {
        if (uguali(vecchi[k], nuovi[k])) continue;
        const v = nuovi[k];
        const deroga = campo === 'overrides' && /^(@[^/@\s]+\/)?[^/@\s]+@[\w .<>=~^|*-]+$/.test(k);
        const buono = typeof v === 'string' && (INTERVALLO.test(v) || (k === SETTE_ZIP && URL_SETTE_ZIP.test(v)));
        if (!buono || (!(k in vecchi) && !deroga)) no.push(`${campo}: ${k}`);
      }
      delete a[campo];
      delete b[campo];
    }
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!uguali(a[k], b[k])) no.push(k);
    return no;
  }

  /** Pubblicata da almeno sette giorni. Una data che non si legge è troppo giovane. PURA. */
  function matura(quando, adesso) {
    const t = Date.parse(quando);
    return Number.isFinite(t) && t <= Number(adesso) - GIORNI_ATTESA * 86400000;
  }

  /**
   * Il giudizio intero. `fatti(nome, versione)` → { quando, integrity, vulnerabile } dal registro pubblico, per le
   * versioni nuove e per quelle che sostituiscono. → { ok: true, cambiate } o { ok: false, motivo, dettaglio }. PURA.
   */
  function giudica({ primaPkg, dopoPkg, primaLock, dopoLock, fatti, adesso }) {
    const no = (motivo, dettaglio) => ({ ok: false, motivo, dettaglio });
    const { cambiate, nuove, problemi } = confronta(primaLock, dopoLock);
    const fuori = [...soloVersioni(primaPkg, dopoPkg).map((x) => `package.json cambia ${x}`), ...problemi];
    if (fuori.length) return no('fuori_regola', fuori.join('; '));
    if (nuove.length) return no('libreria_nuova', nuove.join(', '));
    if (!cambiate.length) return no('niente', '');
    for (const c of cambiate) {
      const di = `${c.nome} ${c.versione}`;
      const f = fatti(c.nome, c.versione) || {};
      if (f.integrity !== c.integrity) return no('fuori_regola', `${di}: l'impronta non è quella del registro`);
      const primaRotta = c.prima.some((v) => (fatti(c.nome, v) || {}).vulnerabile === true);
      if (f.vulnerabile !== false && !primaRotta) return no('vulnerabile', di);
      const corregge = primaRotta && f.vulnerabile === false;
      if (!corregge && !matura(f.quando, adesso)) return no('troppo_giovane', di);
    }
    return { ok: true, cambiate };
  }

  global.SN_LIBRERIE = { GIORNI_ATTESA, FILE, REGISTRO, SETTE_ZIP, URL_SETTE_ZIP, NOME, VERSIONE, copie, confronta, soloVersioni, matura, giudica };
})(typeof globalThis !== 'undefined' ? globalThis : self);
