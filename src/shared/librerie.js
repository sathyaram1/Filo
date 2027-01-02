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
  // Le parti di package.json che decidono cosa si installa.
  const DIPENDENZE = Object.freeze(['dependencies', 'devDependencies', 'optionalDependencies', 'overrides']);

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
   * [nomi mai visti prima], `problemi` [{ nome, testo }: ciò che nessun aggiornamento onesto fa]. PURA.
   */
  function confronta(prima, dopo) {
    const note = new Map();
    for (const c of copie(prima)) note.set(c.nome, [...(note.get(c.nome) || []), c]);
    const cambiate = new Map();
    const nuove = new Set();
    const problemi = [];
    for (const c of copie(dopo)) {
      const storta = (cosa) => problemi.push({ nome: c.nome, testo: `${c.nome} ${c.versione} ${cosa}` });
      const vecchie = note.get(c.nome) || [];
      const stessa = vecchie.find((v) => v.versione === c.versione);
      if (stessa) {
        if (stessa.resolved !== c.resolved || stessa.integrity !== c.integrity) storta('ha altri byte alla stessa versione');
        continue;
      }
      if (!NOME.test(c.nome) || !VERSIONE.test(c.versione) || c.dentro || !indirizzoGiusto(c)) storta('viene da un indirizzo inatteso');
      if (!IMPRONTA.test(c.integrity)) storta('non ha un\'impronta sha512');
      if (!vecchie.length) nuove.add(c.nome);
      else if (c.script && !vecchie.some((v) => v.script)) storta('ha uno script di installazione che prima non aveva');
      cambiate.set(`${c.nome}@${c.versione}`, { nome: c.nome, versione: c.versione, resolved: c.resolved, integrity: c.integrity, prima: [...new Set(vecchie.map((v) => v.versione))] });
    }
    return { cambiate: [...cambiate.values()], nuove: [...nuove], problemi };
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

  /** Il giorno in cui finisce l'attesa di una versione uscita `quando`, '' se la data non si legge. PURA. */
  function entraDal(quando) {
    const t = Date.parse(quando);
    return Number.isFinite(t) ? new Date(t + GIORNI_ATTESA * 86400000).toISOString().slice(0, 10) : '';
  }

  /**
   * Gli avvisi di sicurezza del registro su coppie [nome, versione]. `leggi(url, corpo?)` → JSON. Il registro risponde
   * solo con gli avvisi che toccano le versioni chieste, quindi se ne chiede una per nome alla volta.
   * → Map 'nome@versione' → [id GHSA], solo per chi ne ha.
   */
  async function avvisi(coppie, leggi, accettati = []) {
    const giri = [];
    for (const [nome, versione] of coppie) {
      let giro = giri.find((g) => !(nome in g) || g[nome][0] === versione);
      if (!giro) { giro = {}; giri.push(giro); }
      giro[nome] = [versione];
    }
    const trovati = new Map();
    for (const giro of giri) {
      const r = oggetto(await leggi(`${REGISTRO}-/npm/v1/security/advisories/bulk`, giro));
      for (const [nome, lista] of Object.entries(r)) {
        const id = (Array.isArray(lista) ? lista : []).map(idAvviso).filter((x) => !accettati.includes(x));
        if (id.length && giro[nome]) trovati.set(`${nome}@${giro[nome][0]}`, id);
      }
    }
    return trovati;
  }

  /** L'id pubblico di un avviso, dal suo indirizzo: il titolo lo scrive chiunque, e qui non si ripete. PURA. */
  function idAvviso(a) {
    const m = /GHSA(-[23456789cfghjmpqrvwx]{4}){3}$/.exec(String((a && a.url) || ''));
    return m ? m[0] : `npm-${Number(a && a.id) || 0}`;
  }

  /**
   * Le versioni indicate dagli avvisi, più quelle che correggono una di loro quando ha a sua volta un difetto.
   * `correggono(versione)` → ciò che gli avvisi su quella versione indicano.
   */
  async function inCatena(indicate, correggono) {
    const tutte = new Set(indicate);
    for (const v of tutte) for (const x of await correggono(v)) tutte.add(x);
    return [...tutte];
  }

  /**
   * Le versioni che gli avvisi `id` dichiarano corrette per `nome`. Solo quelle saltano l'attesa: «non è fra le colpite»
   * vale anche per ciò che pubblica chi si è impossessato di una libreria senza correzione.
   */
  async function corrette(nome, id, leggi, accettati = []) {
    const indicano = async (avvisati) => {
      const versioni = [];
      for (const x of avvisati.filter((y) => y.startsWith('GHSA-'))) {
        const a = oggetto(await leggi(`https://api.github.com/advisories/${x}`));
        for (const v of Array.isArray(a.vulnerabilities) ? a.vulnerabilities : []) {
          const p = oggetto(oggetto(v).package);
          if (p.ecosystem === 'npm' && p.name === nome && VERSIONE.test(v.first_patched_version)) versioni.push(v.first_patched_version);
        }
      }
      return versioni;
    };
    return inCatena(await indicano(id), async (v) => indicano((await avvisi([[nome, v]], leggi, accettati)).get(`${nome}@${v}`) || []));
  }

  /** La versione ufficiale di 7-Zip da quella del pacchetto: 26.6.0 → 26.06. PURA. */
  const ufficiale = (v) => String(v).split('.').slice(0, 2).map((n) => n.padStart(2, '0')).join('.');

  /** Le falle note di una versione ufficiale di 7-Zip nel registro dei CVE, e le versioni che le correggono. Muto vale «nessuna». */
  async function falleSetteZip(v, leggi, accettati) {
    let r = null;
    try { r = await leggi(`https://services.nvd.nist.gov/rest/json/cves/2.0?noRejected&virtualMatchString=cpe:2.3:a:7-zip:7-zip:${v}`); } catch (_) { /* vale l'attesa */ }
    const lista = (x) => (Array.isArray(x) ? x : []);
    const falle = lista(oggetto(r).vulnerabilities).map((x) => oggetto(oggetto(x).cve)).filter((c) => /^CVE-\d{4}-\d+$/.test(c.id) && !accettati.includes(c.id));
    const fini = falle.flatMap((c) => lista(c.configurations)).flatMap((c) => lista(oggetto(c).nodes)).flatMap((n) => lista(oggetto(n).cpeMatch))
      .filter((m) => /^cpe:2\.3:a:7-zip:7-zip:/.test(oggetto(m).criteria) && m.versionEndExcluding);
    return { avvisi: falle.map((c) => c.id), corrette: fini.map((m) => ufficiale(m.versionEndExcluding)) };
  }

  /** Quando è uscita una versione di 7-Zip, le sue falle note e le versioni che le correggono. */
  async function fattiSetteZip(versione, leggi, accettati = []) {
    const v = ufficiale(versione);
    const uscita = oggetto(await leggi(`https://api.github.com/repos/ip7z/7zip/releases/tags/${v}`));
    const f = await falleSetteZip(v, leggi, accettati);
    return {
      quando: uscita.published_at || '', vulnerabile: f.avvisi.length > 0, avvisi: f.avvisi,
      corrette: await inCatena(f.corrette, async (x) => (await falleSetteZip(x, leggi, accettati)).corrette),
    };
  }

  /**
   * Ciò che `giudica` deve sapere delle versioni nuove e di quelle che sostituiscono, chiesto ai registri pubblici.
   * `improntaSetteZip(c)` → l'impronta dei byte all'indirizzo di 7-Zip, di cui nessun registro risponde. `indicate`: per
   * nome, le versioni corrette già note a chi chiama.
   */
  async function raccogli(cambiate, leggi, { improntaSetteZip, accettati = [], indicate = {}, adesso } = {}) {
    // Nome e versione finiscono in un indirizzo: un lock storto non si chiede a nessuno.
    const storta = cambiate.find((c) => !NOME.test(c.nome) || !VERSIONE.test(c.versione));
    if (storta) throw new Error(`nome o versione non validi nel lock: ${storta.nome.slice(0, 80)}`);
    const note = new Map();
    const npm = cambiate.filter((c) => c.nome !== SETTE_ZIP);
    const male = await avvisi(npm.flatMap((c) => [c.versione, ...c.prima].map((v) => [c.nome, v])), leggi, accettati);
    const schede = new Map();
    for (const c of npm) {
      if (!schede.has(c.nome)) schede.set(c.nome, oggetto(await leggi(REGISTRO + c.nome.replace('/', '%2f'))));
      const s = schede.get(c.nome);
      // Chi ha già fatto i sette giorni non deve saltarli: GitHub, che dalle sessioni delle routine non risponde, non serve.
      const daCorreggere = matura(oggetto(s.time)[c.versione], adesso) ? [] : [...new Set(c.prima.flatMap((v) => male.get(`${c.nome}@${v}`) || []))];
      const buone = indicate[c.nome] || await corrette(c.nome, daCorreggere, leggi, accettati);
      for (const v of [c.versione, ...c.prima]) {
        note.set(`${c.nome}@${v}`, {
          quando: oggetto(s.time)[v] || '',
          integrity: String(oggetto(oggetto(oggetto(s.versions)[v]).dist).integrity || ''),
          vulnerabile: male.has(`${c.nome}@${v}`),
          corretta: buone.includes(v),
        });
      }
    }
    for (const c of cambiate.filter((x) => x.nome === SETTE_ZIP)) {
      for (const v of [c.versione, ...c.prima]) note.set(`${c.nome}@${v}`, await fattiSetteZip(v, leggi, accettati));
      const nuova = note.get(`${c.nome}@${c.versione}`);
      nuova.corretta = c.prima.some((v) => note.get(`${c.nome}@${v}`).corrette.includes(ufficiale(c.versione)));
      nuova.integrity = await improntaSetteZip(c);
    }
    return (nome, versione) => note.get(`${nome}@${versione}`) || null;
  }

  /**
   * Il giudizio intero. `fatti(nome, versione)` → { quando, integrity, vulnerabile, corretta }, da `raccogli`.
   * → { ok: true, cambiate } o { ok: false, motivo, dettaglio, nome? }. PURA.
   */
  function giudica({ primaPkg, dopoPkg, primaLock, dopoLock, fatti, adesso }) {
    const no = (motivo, dettaglio, nome) => ({ ok: false, motivo, dettaglio, ...(nome ? { nome } : {}) });
    const { cambiate, nuove, problemi } = confronta(primaLock, dopoLock);
    const fuori = soloVersioni(primaPkg, dopoPkg).map((x) => `package.json cambia ${x}`);
    if (fuori.length) return no('fuori_regola', fuori.join('; '));
    if (problemi.length) {
      const [{ nome }] = problemi;
      return no('fuori_regola', [...new Set(problemi.filter((p) => p.nome === nome).map((p) => p.testo))].join('; '), nome);
    }
    if (nuove.length) return no('libreria_nuova', nuove.join(', '));
    if (!cambiate.length) return no('niente', '');
    for (const c of cambiate) {
      const di = `${c.nome} ${c.versione}`;
      const f = fatti(c.nome, c.versione) || {};
      if (f.integrity !== c.integrity) return no('fuori_regola', `${di} non ha l'impronta che dice il registro`, c.nome);
      const primaRotta = c.prima.some((v) => (fatti(c.nome, v) || {}).vulnerabile === true);
      if (f.vulnerabile !== false && !primaRotta) return no('vulnerabile', `${di} ha un difetto di sicurezza noto`, c.nome);
      const corregge = primaRotta && f.vulnerabile === false && f.corretta === true;
      if (!corregge && !entraDal(f.quando)) return no('fuori_regola', `il registro non dice quando è uscita ${di}`, c.nome);
      if (!corregge && !matura(f.quando, adesso)) return no('troppo_giovane', `${di} è uscita da poco: può entrare dal ${entraDal(f.quando)}`, c.nome);
    }
    return { ok: true, cambiate };
  }

  global.SN_LIBRERIE = {
    GIORNI_ATTESA, FILE, DIPENDENZE, REGISTRO, SETTE_ZIP, URL_SETTE_ZIP, copie, confronta, soloVersioni, matura, entraDal,
    idAvviso, avvisi, corrette, ufficiale, fattiSetteZip, raccogli, giudica,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
