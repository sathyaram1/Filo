// La salute del computer, la parte che vuole l'amministratore (#4269), senza disco né rete: quali aggiornamenti, driver e
// programmi entrano nel piano, in che ordine, per quanto al massimo, e cosa si crede di ciò che torna.
// Regole: patterns/i-poteri-di-amministratore-hanno-un-elenco-chiuso.md. Prove: tests/unit/saluteSistema.test.mjs.

(function (global) {
  'use strict';

  const S = () => global.SN_SALUTE;
  const GB = 1024 ** 3;
  const GIORNO = 24 * 60 * 60 * 1000;

  const TIPI = Object.freeze({
    windows: { titolo: 'Aggiornamenti di Windows', sorte: '' },
    driver: { titolo: 'Driver', sorte: 'dopo si può tornare a quello di prima' },
    programma: { titolo: 'Programmi', sorte: 'una volta tolti si riscaricano' },
    bios: { titolo: 'BIOS', sorte: 'non si torna indietro' },
  });
  const GRUPPI = Object.freeze(Object.keys(TIPI));
  const DEL_SISTEMA = new Set(GRUPPI);
  // Lo spazio sblocca Windows, e Windows porta ciò che i driver nuovi si aspettano di trovare.
  const ORDINE = ['installatore', 'zip', 'cache', 'temporaneo', 'avvio', 'windows', 'driver', 'programma', 'bios'];

  // Ogni passo ha un tempo massimo: oltre, si salta (#4269: un giro si era fermato per sempre su un'app sola).
  const MINUTI = Object.freeze({
    ripristino: { stima: 2, max: 8 }, windows: { stima: 8, max: 90 }, driver: { stima: 4, max: 30 }, nvidia: { stima: 8, max: 45 },
    programma: { stima: 1, max: 8 }, mano: { stima: 3, max: 15 }, bios: { stima: 10, max: 30 }, avvio: { max: 2 }, file: { max: 30 }, indietro: { stima: 2, max: 10 },
  });
  const AL_MINUTO = 300 * 1024 ** 2; // uno scaricamento a 5 MB al secondo
  const voceTempi = (v) => MINUTI[v.fonte === 'nvidia' ? 'nvidia' : v.come === 'mano' ? 'mano' : v.tipo] || MINUTI.file;
  // Il peso scritto da Windows Update a volte è di decine di GB più del vero: oltre questo è come non averlo.
  const PESO_CREDIBILE = 20 * GB;
  const pesoVero = (v) => ((v.scarica || 0) > PESO_CREDIBILE ? 0 : v.scarica || 0);
  const stima = (v) => (DEL_SISTEMA.has(v.tipo) ? voceTempi(v).stima + pesoVero(v) / AL_MINUTO : 0);
  // Verificare uno zip vuol dire rileggerlo: il tetto cresce col peso.
  const massimo = (v) => (voceTempi(v).max + (DEL_SISTEMA.has(v.tipo) || v.tipo === 'avvio' ? 0 : (v.peso || 0) / GB)) * 60 * 1000;

  // Chi è dell'utente lo toglie Filo da sé, e non coi poteri: il suo disinstallatore sta dove chiunque può scrivere.
  const MIEI = new Set(['HKCU', 'NEGOZIO']);
  const serveAdmin = (v) => DEL_SISTEMA.has(v.tipo) && !(v.tipo === 'programma' && MIEI.has(v.ramo));

  // ── Versioni ────────────────────────────────────────────────────────────────
  function numeri(t) {
    const s = String(t == null ? '' : t);
    // Un BIOS Lenovo scrive «N2JET90W (1.68 )», uno HP «R70 Ver. 01.13.00».
    const m = /\(\s*(\d+(?:\.\d+)+)\s*\)/.exec(s) || /\bver\.\s*(\d+(?:\.\d+)+)\s*$/i.exec(s) || /^\s*[vV]?\s*(\d+(?:\.\d+)+)\s*$/.exec(s);
    if (!m) return null;
    const n = m[1].split('.').map(Number);
    while (n.length > 1 && n[n.length - 1] === 0) n.pop();
    return n;
  }
  /** -1, 0, 1, o null quando le due scritture non si possono confrontare. */
  function confronta(a, b) {
    const x = numeri(a);
    const y = numeri(b);
    if (!x || !y) return null;
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const d = (x[i] || 0) - (y[i] || 0);
      if (d) return Math.sign(d);
    }
    return 0;
  }
  const data = (v) => (v && Number(v.data) > 0 ? Number(v.data) : null);
  const marca = (t) => { const p = String(t == null ? '' : t).toLowerCase(); return (MARCHE.find(([re]) => re.test(p)) || [null, p.trim()])[1]; };
  /**
   * «nuova» è più recente di «adesso»? true, false, o null quando non si può dire: null vale un no. `severo`, per il BIOS:
   * la data da sola non basta, perché Windows Update a volte ne propone uno vecchio pubblicato dopo.
   */
  function piuNuovo(adesso, nuova, { severo = false } = {}) {
    if (!adesso || !nuova) return null;
    const stessa = severo || marca(adesso.fornitore) === marca(nuova.fornitore);
    const v = stessa ? confronta(nuova.versione, adesso.versione) : null;
    const [da, db] = [data(adesso), data(nuova)];
    const d = da && db ? Math.sign(Math.round((db - da) / GIORNO)) : null;
    if (severo) return v === null ? null : v > 0 && d !== -1;
    if (v === null && d === null) return null;
    return v !== -1 && d !== -1 && (v === 1 || d === 1);
  }
  // Il driver 32.0.15.6636 è il 566.36: NVIDIA sul suo sito scrive le ultime cinque cifre.
  function versioneNvidia(t) {
    const c = String(t || '').replace(/\D/g, '');
    return /^\d+\.\d+\.\d+\.\d+$/.test(String(t || '').trim()) && c.length >= 5 ? `${Number(c.slice(-5, -2))}.${c.slice(-2)}` : '';
  }

  // ── Da dove può arrivare ────────────────────────────────────────────────────
  // Un produttore che non sta qui non si scarica. Il copione con i poteri porta questo stesso elenco (poteriScript.js).
  const FONTI = Object.freeze({
    nvidia: { nome: 'dal sito NVIDIA', firmatario: 'NVIDIA Corporation', dominio: 'download.nvidia.com', argomenti: '-s -noreboot' },
  });
  function indirizzoBuono(url, fonte) {
    const f = Object.hasOwn(FONTI, String(fonte)) ? FONTI[fonte] : null;
    let u;
    try { u = new URL(String(url)); } catch (_) { return false; }
    return !!f && u.protocol === 'https:' && !u.username && !u.port && u.hostname.endsWith(`.${f.dominio}`) && /\.exe$/i.test(u.pathname);
  }
  // La firma deve essere valida E del produttore: una firma valida di qualcun altro non dice niente.
  const firmaValida = (firma, fonte) => !!firma && firma.stato === 'Valid' && Object.hasOwn(FONTI, String(fonte)) && firma.firmatario === FONTI[fonte].firmatario;

  // ── I driver ────────────────────────────────────────────────────────────────
  // I nomi li compone Filo: quelli di Windows Update li scrive chi pubblica il driver, e finirebbero nel filo.
  const MARCHE = [[/nvidia/, 'NVIDIA'], [/advanced micro|\bamd\b|radeon/, 'AMD'], [/intel/, 'Intel'], [/realtek/, 'Realtek'], [/qualcomm/, 'Qualcomm'], [/mediatek/, 'MediaTek'], [/synaptics/, 'Synaptics'], [/logitech/, 'Logitech'], [/\bdell\b/, 'Dell'], [/\bhp\b|hewlett/, 'HP'], [/lenovo/, 'Lenovo'], [/asus/, 'ASUS'], [/microsoft/, 'Microsoft']];
  const CLASSI = [
    [/display|video/i, 'della scheda video', 'muove le immagini, anche nei giochi'], [/^net|network/i, 'della rete', 'fa andare il Wi-Fi e il cavo di rete'],
    [/media|sound|audio/i, 'dell\'audio', 'fa andare casse, cuffie e microfono'], [/bluetooth/i, 'del Bluetooth', 'fa andare cuffie, mouse e tastiere senza filo'],
    [/print/i, 'della stampante', 'fa parlare il computer con la stampante'], [/image|camera/i, 'della fotocamera', 'fa andare la fotocamera'],
    [/hdc|scsi|disk|storage/i, 'del disco', 'fa leggere e scrivere il disco'], [/firmware/i, '', ''],
  ];
  const classe = (t) => CLASSI.find(([re]) => re.test(String(t || ''))) || [null, 'di un componente', 'fa parlare Windows con un pezzo del computer'];
  const NOTE = new Set(MARCHE.map((m) => m[1]));
  function nomeDriver(d) {
    const m = marca(`${d.fornitore || ''} ${d.modello || ''}`);
    return `Driver ${classe(d.classe)[1]}${NOTE.has(m) && m !== 'Microsoft' ? ` ${m}` : ''}`;
  }
  const scritta = (v) => (v ? [v.versione, data(v) ? `del ${new Date(data(v)).getFullYear()}` : ''].filter(Boolean).join(' ') : '') || '–';
  const daA = (adesso, nuova) => `da ${scritta(adesso)} a ${scritta(nuova)}`;
  const eVideo = (v) => v.tipo === 'driver' && /display|video/i.test(v.classe || '');
  const diNvidia = (v) => eVideo(v) && v.nome.endsWith('NVIDIA');
  // Lo stesso driver ha una scrittura in Windows Update e una sul sito NVIDIA: per confrontarli se ne usa una.
  const versioneDi = (v) => (diNvidia(v) && versioneNvidia(v.nuova.versione)) || v.nuova.versione;
  const stessoPezzo = (a, b) => { const [x, y] = [a, b].map((t) => String(t || '').toLowerCase()); return !!x && !!y && (x.startsWith(y) || y.startsWith(x)); };
  /** Ciò da cui l'utente è tornato indietro: di quel pezzo Filo ripropone da sé solo una versione più nuova. */
  const tornato = (v) => ({ hw: v.hw || '', versione: versioneDi(v) });
  const giaTornato = (v, tornati) => v.tipo === 'driver' && tornati.some((t) => {
    if (!stessoPezzo(t.hw, v.hw)) return false;
    const c = confronta(versioneDi(v), t.versione);
    return c === null ? versioneDi(v) === t.versione : c <= 0;
  });
  // Per chi decide se vale la pena: senza età un driver di due anni sembra uno di ieri. Parole e date di Filo.
  const etaDriver = (passi) => passi.filter((v) => v.tipo === 'driver').map((v) => {
    const mesi = data(v.adesso) ? Math.floor((Date.now() - data(v.adesso)) / (30.4 * GIORNO)) : null;
    return `- ${v.nome}: ${daA(v.adesso && diNvidia(v) ? { ...v.adesso, versione: versioneNvidia(v.adesso.versione) || v.adesso.versione } : v.adesso, { ...v.nuova, versione: versioneDi(v) })}; quello di adesso ha ${mesi === null ? 'un\'età che non si sa' : mesi === 1 ? 'un mese' : `${mesi} mesi`}`;
  });

  /** Dalle offerte lette alle voci: ciò che non è di sicuro più nuovo non entra. → { windows, driver, bios } */
  function aggiornamenti(o) {
    const windows = (o.windows || []).filter((w) => w.uid && !w.aggiornamento && !w.chiede).map((w) => ({
      id: w.id, tipo: 'windows', uid: w.uid, rev: w.rev, scarica: w.bytes || 0,
      nome: w.kb ? `Aggiornamento KB${String(w.kb).replace(/\D/g, '')}` : 'Aggiornamento di Windows', dettaglio: 'Da Windows Update. Correzioni e sicurezza.',
    }));
    const buoni = [];
    let bios = null;
    for (const d of o.driver || []) {
      if (!d.uid) continue;
      const nuova = { versione: d.versione, data: d.data, fornitore: d.fornitore };
      if (/firmware/i.test(d.classe || '')) {
        if (d.sistema !== true) continue;
        // Il BIOS di adesso è quello che il BIOS dichiara: chi l'ha aggiornato col programma del produttore ha ancora il
        // pacchetto di prima. Quello generico di Microsoft («10.0…») non è una versione di BIOS.
        const adesso = o.bios;
        const supera = (v) => piuNuovo(v, nuova, { severo: true }) === true;
        const pacchetto = d.adesso && numeri(d.adesso.versione) && marca(d.adesso.fornitore) !== 'Microsoft' ? d.adesso : null;
        if (supera(adesso) && (!pacchetto || supera(pacchetto)) && (!bios || confronta(nuova.versione, bios.nuova.versione) === 1)) {
          bios = { id: d.id, tipo: 'bios', uid: d.uid, rev: d.rev, nome: 'BIOS', prima: adesso.versione, adesso, nuova, scarica: d.bytes || 0, dettaglio: `Da Windows Update, ${daA(adesso, nuova)}.` };
        }
        continue;
      }
      if (piuNuovo(d.adesso, nuova) !== true) continue;
      buoni.push({ id: d.id, tipo: 'driver', fonte: 'windows', uid: d.uid, rev: d.rev, classe: d.classe, hw: d.hw, nome: nomeDriver(d), adesso: d.adesso, nuova, scarica: d.bytes || 0, dettaglio: `${maiuscola(classe(d.classe)[2])}. Da Windows Update, ${daA(d.adesso, nuova)}.` });
    }
    const n = o.nvidia;
    if (n && indirizzoBuono(n.url, 'nvidia') && confronta(n.versione, versioneNvidia(n.adesso && n.adesso.versione)) === 1) {
      // Su un portatile vale quello che il suo produttore ha dato a Windows Update.
      if (!(n.portatile && buoni.some(diNvidia))) {
        for (let i = buoni.length - 1; i >= 0; i--) if (diNvidia(buoni[i])) buoni.splice(i, 1);
        const adesso = { versione: versioneNvidia(n.adesso.versione), data: n.adesso.data };
        buoni.push({ id: n.id, tipo: 'driver', fonte: 'nvidia', url: n.url, versione: n.versione, classe: 'Display', hw: n.hw, nome: 'Driver della scheda video NVIDIA', adesso: { ...n.adesso }, nuova: { versione: n.versione, data: n.data }, scarica: n.bytes || 0, incerto: true, dettaglio: `Muove le immagini, anche nei giochi. ${maiuscola(FONTI.nvidia.nome)}, ${daA(adesso, { versione: n.versione, data: n.data })}.` });
      }
    }
    return { windows, driver: buoni, bios };
  }
  const maiuscola = (t) => t.charAt(0).toUpperCase() + t.slice(1);

  // ── I programmi ─────────────────────────────────────────────────────────────
  // Quelli che arrivano con la pubblicità o dentro altri installatori. Il modello ne può riconoscere altri; se sono mai
  // stati usati, se tengono dati e come si tolgono lo stabilisce sempre il codice. `true`: è un antivirus.
  const AGGRESSIVI = [
    [/^opera\b|^opera gx/, 'un browser che arriva spesso dentro altri installatori'],
    [/toolbar|\bbarra (?:degli strumenti|di ricerca)|babylon|conduit|search protect|web companion|browser assistant/, 'una barra o un aiutante che cambia la ricerca'],
    [/wave ?browser|onelaunch|shift browser|clear ?browser|epic ?search/, 'un browser che si installa con la pubblicità'],
    [/^driver ?(?:booster|easy|update|support|tonic)|slimdrivers/, 'un programma che promette driver e vende un abbonamento'],
    [/advanced systemcare|pc ?(?:cleaner|optimizer|accelerate|speedup)|systweak|reimage|restoro|regclean|iobit|mycleanpc/, 'un «pulitore» che vende un abbonamento'],
    [/segurazo|santivirus|\brav (?:endpoint|antivirus)|reasonlabs|total ?av\b|scanguard|pc ?protect\b/, 'un antivirus che si installa con altri programmi', true],
    [/mcafee|norton|avast|\bavg\b|avira|360 total security|webadvisor|trend ?micro|bullguard/, 'un antivirus di prova', true],
    [/wildtangent|booking ?com|candy ?crush|dropbox promotion/, 'pubblicità messa da chi ha venduto il computer'],
  ];
  // Gli altri antivirus. Con quelli qui sopra è l'elenco intero: chi ne ha bisogno chiede `eAntivirus`.
  const ALTRI_ANTIVIRUS = /anti ?virus|anti ?malware|kaspersky|bitdefender|\beset\b|malwarebytes|sophos|\bpanda\b|webroot|f secure|\bwithsecure\b|g data|k7 (?:total|internet|ultimate)|quick heal|comodo|zonealarm|ad ?aware|bkav|dr web|vipre|emsisoft|secureage|crowdstrike|sentinelone/;
  const GENERICHE = new Set(['antivirus', 'anti', 'virus', 'malware', 'security', 'internet', 'total', 'free', 'premium', 'protection', 'plus', 'the', 'and', 'for', 'windows', 'endpoint', 'pro', 'home', 'suite', 'software', 'center', 'safe', 'smart']);
  const nomePiatto = (p) => S().piatto(p.nome);
  const noto = (p) => { const t = nomePiatto(p); return AGGRESSIVI.find(([re]) => re.test(t)) || null; };
  /** `dichiarati`: gli antivirus che Windows stesso elenca, per quelli che nessun elenco conosce. */
  const eAntivirus = (p, dichiarati = []) => {
    const t = `${nomePiatto(p)} ${S().piatto(p.editore)}`;
    return AGGRESSIVI.some(([re, , av]) => av && re.test(t)) || ALTRI_ANTIVIRUS.test(t) || dichiarati.some((x) => S().piatto(x.nome).split(' ').some((w) => w.length > 2 && !GENERICHE.has(w) && ` ${t} `.includes(` ${w} `)));
  };
  // Un programma che protegge o serve al computer resta, anche se il modello lo chiama pubblicità.
  // Lo stesso vale per i pezzi di Windows che stanno nello Store.
  const diWindows = (p) => delNegozio(p) && /^microsoft/i.test(p.editore || '');
  const candidato = (p, dalModello) => !!p.nome && p.chiave && (noto(p) ? true : dalModello.includes(p.id) && !diWindows(p) && !S().protetto({ nome: p.nome, editore: p.editore }));

  const ultimo = (t) => String(t || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop().toLowerCase();
  /**
   * L'uso scritto da Windows per questo account. → ts, 0 senza data, null mai. Il collegamento può chiamarsi in un altro
   * modo («Browser Opera») e al posto del percorso può esserci l'identificativo dell'app: basta la prima parola del nome.
   * Chi somiglia per caso diventa una domanda; il contrario toglierebbe un programma usato.
   */
  function usatoIl(p, uso) {
    const exe = ultimo((/([^"]+?\.exe)/i.exec(p.icona || '') || [])[1]);
    const suo = exe && !/^(?:unins|uninst|setup|install|msiexec)/.test(exe) ? exe : '';
    const dir = ultimo(p.dove);
    const nome = nomePiatto(p);
    const prima = nome.split(' ')[0];
    const pacchetto = delNegozio(p) && p.chiave ? `${p.chiave.toLowerCase()}!` : '';
    let t = null;
    for (const u of uso) {
      const { q, piatta, fine, lnk } = usoLetto(u);
      const suoNome = prima.length > 2 && (piatta.includes(` ${prima} `) || (prima.length > 3 && !q.includes('\\') && q.includes(prima)));
      if (suoNome || (pacchetto && q.startsWith(pacchetto)) || (suo && fine === suo) || (dir.length > 2 && q.includes(`\\${dir}\\`)) || (lnk.length > 2 && (nome.includes(lnk) || lnk.includes(nome)))) t = Math.max(t || 0, Number(u.quando) || 0);
    }
    return t;
  }
  // Centinaia di programmi per centinaia di righe: ogni riga si normalizza una volta sola.
  const usiLetti = new WeakMap();
  function usoLetto(u) {
    if (!usiLetti.has(u)) {
      const q = String(u.nome || '').toLowerCase();
      usiLetti.set(u, { q, piatta: ` ${S().piatto(q)} `, fine: ultimo(q), lnk: q.endsWith('.lnk') ? S().piatto(ultimo(q).slice(0, -4)) : '' });
    }
    return usiLetti.get(u);
  }
  /** 'mai' solo se si è letto l'uso di chiunque può averlo aperto: nel dubbio «non si sa». */
  function uso(p, { uso: letto = [], altri = null, predefinito = '' } = {}) {
    const t = usatoIl(p, letto);
    if (t) return { stato: 'usato', quando: t };
    const soloMio = MIEI.has(p.ramo) || altri === 0;
    const apre = predefinito && S().piatto(predefinito).includes(nomePiatto(p).split(' ')[0]);
    return { stato: t === null && letto.length && soloMio && !apre && (p.dove || p.icona || delNegozio(p)) ? 'mai' : 'ignoto', quando: null };
  }

  // ── Il Microsoft Store ──────────────────────────────────────────────────────
  // I suoi programmi non stanno nel registro: la lettura ne dà il pacchetto, e il nome solo se Windows lo mostra in Start.
  const delNegozio = (p) => p.ramo === 'NEGOZIO';
  const nomeDalPacchetto = (t) => String(t || '').split('.').pop().replace(/(?<!\bM)([a-z])(?=[A-Z0-9])|([A-Z])(?=[A-Z][a-z])/g, '$1$2 ').trim();
  /** Una lettura coi programmi dello Store al loro posto: fra gli installati, e con un id nell'elenco per il modello. */
  function conNegozio(l) {
    const suoi = [];
    const programmi = (l.programmi || []).map((p) => {
      if (p.id) return p;
      const v = {
        id: `s-${(p.pacchetto || p.nome).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(-56)}`, nome: p.titolo || nomeDalPacchetto(p.nome), ramo: 'NEGOZIO', chiave: p.pacchetto || '',
        editore: String(p.nome).split('.')[0], dove: '', icona: '', togli: '', quieto: '',
      };
      suoi.push(v);
      return { ...p, id: v.id, nome: v.nome, ultimoUso: usatoIl(v, l.uso || []) || p.ultimoUso || null };
    });
    return { ...l, programmi, installati: [...(l.installati || []), ...suoi] };
  }

  // La chiave del registro che il copione coi poteri accetta. Chi non ci passa non entra nel piano: lì fermerebbe il giro.
  const chiaveBuona = (t) => /^[^\\"`$\u0000-\u001f]{1,255}$/.test(String(t));
  const pacchettoBuono = (t) => /^[A-Za-z0-9.-]{3,50}_[a-z0-9]{13}$/.test(String(t));
  function come(p) {
    if (delNegozio(p)) return pacchettoBuono(p.chiave) ? 'negozio' : '';
    if (!chiaveBuona(p.chiave)) return '';
    const exe = ultimo((/^\s*"([^"]+)"/.exec(p.togli || '') || /^\s*(.+?\.exe)/i.exec(p.togli || '') || [])[1]);
    if (p.msi && /^\{[0-9A-F-]{36}\}$/i.test(p.chiave)) return 'msi';
    if (p.quieto) return 'quieto';
    if (/_is1$/i.test(p.chiave) || /^unins\d{3}\.exe$/.test(exe)) return 'inno';
    if (/^(?:opera|launcher)\.exe$/.test(exe) && /^opera/.test(nomePiatto(p))) return 'opera';
    return p.nsis ? 'nsis' : p.togli ? 'mano' : '';
  }
  /**
   * `programmi`: i candidati, già coi loro `dati` e `nsis`. `nominati`: gli id che l'utente ha chiesto per nome, che non
   * passano da «mai usato». `decisi`: gli id già chiesti, o già tolti e rimessi. → { togliere, chiedere, lasciati }
   */
  function smistaProgrammi(programmi, ctx, { nominati = [], decisi = [] } = {}) {
    const out = { togliere: [], chiedere: [], lasciati: [] };
    const av = ctx.antivirus || {};
    for (const p of programmi) {
      const u = uso(p, ctx);
      const c = come(p);
      const antivirus = eAntivirus(p, av.altri);
      const chi = (noto(p) || [null, ''])[1];
      const v = {
        id: p.id, tipo: 'programma', nome: p.nome, chiave: p.chiave, ramo: p.ramo, dove: p.dove || '', togli: p.togli || '', quieto: p.quieto || '', come: c, antivirus,
        uso: u.stato, ultimoUso: u.quando, incerto: !['msi', 'quieto', 'negozio'].includes(c),
        motivo: [chi, u.stato === 'mai' ? 'mai aperto' : u.quando ? `usato il ${S().data(u.quando)}` : 'non si sa se l\'hai usato', p.dati ? 'tiene dati tuoi' : '', c === 'mano' ? 'si toglie dalla sua finestra' : ''].filter(Boolean).join(', '), dati: p.dati === true, chiesto: nominati.includes(p.id),
        dettaglio: chi ? `${maiuscola(chi)}.` : '',
      };
      const lascia = (motivo) => out.lasciati.push({ id: v.id, tipo: 'programma', nome: v.nome, peso: null, motivo });
      if (p.dati && !nominati.includes(p.id)) lascia('ci sono dati tuoi');
      else if (!c) lascia('non dice come si toglie');
      else if (antivirus && av.possibile === false) lascia('quello di Windows non può prendere il suo posto');
      else if (nominati.includes(p.id)) out.togliere.push(v);
      // Un antivirus non si apre mai: «mai aperto» non vuol dire «mai servito», se è lui quello acceso.
      else if (u.stato !== 'mai' || c === 'mano' || decisi.includes(p.id) || (antivirus && !(av.difesa === true && !acceso(p, av)))) out.chiedere.push(v);
      else out.togliere.push(v);
    }
    return out;
  }
  const acceso = (p, av) => (av.altri || []).some((x) => x.attivo !== false && S().piatto(x.nome).split(' ').some((w) => w.length > 2 && nomePiatto(p).includes(w)));

  /**
   * Dalle offerte e dai candidati (coi loro `dati` e `nsis`) a ciò che può entrare nel piano. `scelte`: gli interruttori
   * delle Preferenze. `decisi`, `tornati`: ciò che l'utente ha già deciso. → { passi, chiedere, lasciati, bios, nonAdmin }
   */
  function prepara({ offerte, programmi = [], uso: letto = [], nominati = [], scelte = {}, decisi = [], tornati = [] }) {
    const o = offerte || {};
    const a = aggiornamenti(o);
    const p = smistaProgrammi(programmi, { uso: letto, altri: o.altri == null ? null : o.altri, predefinito: o.predefinito, antivirus: o.antivirus }, { nominati, decisi });
    const driver = a.driver.filter((v) => !giaTornato(v, tornati));
    const tutti = [...(scelte.windows === false ? [] : a.windows), ...(scelte.driver === false ? [] : driver), ...p.togliere];
    const nonAdmin = o.admin === false;
    const puo = (v) => !nonAdmin || !serveAdmin(v);
    const altrui = [...tutti, ...p.chiedere].filter((v) => !puo(v));
    return {
      passi: tutti.filter(puo), chiedere: p.chiedere.filter(puo), nonAdmin: altrui.length > 0,
      lasciati: [...p.lasciati, ...altrui.map((v) => ({ id: v.id, tipo: v.tipo, nome: v.nome, classe: v.classe, peso: null, motivo: SOLO_ADMIN }))],
      bios: scelte.bios === false || nonAdmin || !a.bios ? null : { ...a.bios, letto: o.quando || 0 },
    };
  }
  const SOLO_ADMIN = 'serve un amministratore';
  // Quando da fare resta solo ciò che questo account non può: dirlo «in ordine» sarebbe falso.
  function senzaPoteri(l) {
    if (!l.nonAdmin) return '';
    const f = frasi((l.lasciati || []).filter((v) => v.motivo === SOLO_ADMIN));
    const metti = elenco([f.WINDOWS, f.DRIVER].filter(Boolean));
    const cosa = [metti && `da installare ${metti}`, f.PROGRAMMI && `da togliere ${f.PROGRAMMI}`].filter(Boolean);
    return `${cosa.length ? `Ci sarebbe ${cosa.join(' e ')}, ma il` : 'Il'} tuo account non è amministratore: lo può fare solo chi lo è.`;
  }

  // ── Il piano ────────────────────────────────────────────────────────────────
  // Chi si disinstalla con un pezzo di un altro va prima di lui; dentro un gruppo i passi incerti per ultimi.
  const dentro = (a, b) => b.dove && b.dove.length > 3 && a.togli && a.togli.toLowerCase().replace(/"/g, '').startsWith(`${b.dove.toLowerCase().replace(/[\\/]+$/, '')}\\`);
  function ordina(voci) {
    const posto = new Map(voci.map((v, i) => [v, i]));
    const out = [...voci].sort((a, b) => ORDINE.indexOf(a.tipo) - ORDINE.indexOf(b.tipo) || (DEL_SISTEMA.has(a.tipo) ? Number(!!a.incerto) - Number(!!b.incerto) : 0) || posto.get(a) - posto.get(b));
    for (const v of voci.filter((x) => x.tipo === 'programma')) {
      const prima = out.findIndex((x) => x !== v && x.tipo === 'programma' && dentro(v, x));
      const mio = out.indexOf(v);
      if (prima >= 0 && prima < mio) { out.splice(mio, 1); out.splice(prima, 0, v); }
    }
    return out;
  }
  // In quanti minuti: con dentro il punto di ripristino, che si crea una volta sola.
  const minuti = (voci) => { const v = voci.filter((x) => DEL_SISTEMA.has(x.tipo)); return v.length ? v.reduce((t, x) => t + stima(x), v.some(serveAdmin) ? MINUTI.ripristino.stima : 0) : 0; };
  function entro(voci, quanti) {
    const ci = [];
    for (const v of ordina(voci)) if (!DEL_SISTEMA.has(v.tipo) || minuti([...ci, v]) <= quanti) ci.push(v);
    return ci;
  }
  const SPAZIO_WINDOWS = 10 * GB;
  const spazioManca = (v, liberi) => Math.max(0, Math.max(SPAZIO_WINDOWS, 2 * pesoVero(v)) - liberi);

  // ── Ciò che si crede di quel che torna ──────────────────────────────────────
  // «Ha finito» lo dice lo stato riletto, non il codice d'uscita né la finestra che si chiude.
  function esito(v, r) {
    if (!r || r.ok === false) return { ok: false, causa: (r && r.causa) || 'poteri' };
    if (r.gia) return { ok: true };
    if (v.tipo === 'driver') {
      const cambiata = r.ora && r.ora.versione && r.ora.versione !== (v.adesso && v.adesso.versione);
      return cambiata || r.riavvio ? { ok: true, riavvio: !!r.riavvio, ora: r.ora || null } : { ok: false, causa: 'uguale' };
    }
    if (r.letto !== true && !r.riavvio) return { ok: false, causa: 'uguale' };
    // Molti antivirus finiscono di andarsene al riavvio, e quello di Windows parte solo allora.
    return v.antivirus ? { ok: true, riavvio: !!r.riavvio || r.difesa !== true, difesa: r.difesa === true } : { ok: true, riavvio: !!r.riavvio };
  }
  const scoperto = (v) => !!v.antivirus && v.difesa === false && !v.tornata;
  // Ciò che un altro tentativo può cambiare: qui il resoconto offre di riprovare.
  const SI_RIPROVA = new Set(['rifiutato', 'poteri', 'ripristino', 'spazio', 'tempo', 'occupato', 'scarica', 'corrente', 'installa', 'rete', 'aperto', 'in_uso']);
  const CAUSE = {
    rifiutato: 'hai detto no al permesso di Windows', poteri: 'Windows non mi ha dato il permesso', ripristino: 'Windows non è riuscito a creare il punto di ripristino',
    spazio: 'manca spazio', firma: 'la firma non è quella del produttore', vecchio: 'era più vecchio di quello che hai', tempo: 'ci metteva troppo e sono andato avanti',
    occupato: 'un altro programma si stava ancora installando', uguale: 'il computer dice che non è cambiato niente', sparito: 'Windows non lo propone più', mano: 'vuole qualcuno davanti',
    scarica: 'non sono riuscito a scaricarlo', difesa: 'quello di Windows non può prendere il suo posto', bitlocker: 'non riesco a sospendere la cifratura del disco', corrente: 'serve la corrente collegata', cambiato: 'nel frattempo è cambiato', installa: 'Windows l\'ha rifiutato', rete: 'non c\'era rete',
  };

  // ── Le frasi ────────────────────────────────────────────────────────────────
  const conta = (voci, tipo) => voci.filter((v) => v.tipo === tipo).length;
  const frasi = (voci) => {
    const [w, d, p] = ['windows', 'driver', 'programma'].map((t) => conta(voci, t));
    const video = voci.find(eVideo);
    const chiesti = voci.filter((v) => v.tipo === 'programma').every((v) => v.chiesto);
    return {
      WINDOWS: w ? (w === 1 ? 'un aggiornamento di Windows' : `${w} aggiornamenti di Windows`) : '',
      DRIVER: !d ? '' : d === 1 ? voci.find((v) => v.tipo === 'driver').nome.replace(/^Driver/, 'il driver') : video ? `${d} driver, anche quello della scheda video` : `${d} driver`,
      PROGRAMMI: p && chiesti ? (p === 1 ? 'il programma che hai chiesto' : `i ${p} programmi che hai chiesto`) : p ? (p === 1 ? 'un programma che arriva con la pubblicità' : `${p} programmi che arrivano con la pubblicità`) : '',
    };
  };
  const elenco = (x) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} e ${x[x.length - 1]}`);
  function cosaFa(voci) {
    const f = frasi(voci);
    return [elenco([f.WINDOWS, f.DRIVER].filter(Boolean)).replace(/^./, (c) => `installo ${c}`), f.PROGRAMMI && `tolgo ${f.PROGRAMMI}`].filter(Boolean);
  }
  // Chi dà il sì a un programma chiesto in chat deve vedere quale. Solo a schermo: quel nome l'ha scritto altri, e nel
  // messaggio salvato arriverebbe al modello come parola di Filo.
  function coiNomi(testo, voci) {
    const suoi = voci.filter((v) => v.tipo === 'programma');
    if (!suoi.length || !suoi.every((v) => v.chiesto)) return testo;
    return String(testo).replace(frasi(voci).PROGRAMMI, () => elenco(suoi.map((v) => `«${String(v.nome).replace(/[\p{C}\s*_`~<>{}|[\]\\]+/gu, ' ').trim()}»`)));
  }
  // Il perché, quando non è lo spazio né ciò che parte da solo.
  function motivo(voci, l) {
    const mesi = voci.some((v) => v.tipo === 'windows') ? S().mesiSenzaAggiornamenti(l) : 0;
    if (mesi >= 2) return `Windows non si aggiorna da ${mesi} mesi.`;
    const video = voci.find((v) => eVideo(v) && data(v.adesso));
    const anni = video ? Math.floor((Date.now() - data(video.adesso)) / (365 * GIORNO)) : 0;
    return anni ? `La scheda video ha un driver di ${anni === 1 ? 'un anno' : `${anni} anni`} fa.` : '';
  }
  // Chi ha chiesto una cosa sola e non c'è niente da fare. `offerte` null: su questo sistema Filo non li guarda.
  function niente(gruppo, offerte, { nonAdmin = false } = {}) {
    if (!offerte) return 'Su questo computer aggiornamenti e driver li gestisce il sistema.';
    if (nonAdmin) return 'Il tuo account non è amministratore: questo lo può fare solo chi lo è.';
    if ((gruppo === 'windows' && !offerte.windows) || ((gruppo === 'driver' || gruppo === 'bios') && !offerte.driver)) return 'Windows Update non mi ha risposto: riprova fra poco.';
    return { windows: 'Windows è aggiornato.', driver: 'Non trovo driver più nuovi di quelli che hai: ho guardato in Windows Update e, per una scheda NVIDIA, sul suo sito.', bios: 'Non trovo un BIOS più nuovo di quello che hai: lo cerco in Windows Update, dove non tutti i produttori lo mettono.', programma: 'Non trovo programmi di quelli che arrivano con la pubblicità.' }[gruppo] || '';
  }
  // Chi si toglie solo dalla sua finestra aspetta dei clic: chi non lo sa la lascia lì finché scade il tempo.
  function finestre(voci) {
    const sue = voci.filter((v) => v.come === 'mano').length;
    return [
      voci.some((v) => v.come === 'opera') && 'Opera mostra una sua finestra mentre se ne va.',
      sue && `${sue === voci.filter((v) => v.tipo === 'programma').length ? (sue === 1 ? 'Si toglie dalla sua finestra' : 'Si tolgono dalle loro finestre') : 'Qualcuno si toglie dalla sua finestra'}: quando si apre, segui i passi fino in fondo.`,
    ].filter(Boolean);
  }
  // Ciò che l'utente deve sapere prima del sì: il permesso, il riavvio, e cosa il suo account non può fare.
  function avvisi(piano, l) {
    const suoi = piano.voci.filter((v) => DEL_SISTEMA.has(v.tipo));
    const out = [];
    if (suoi.some(serveAdmin)) out.push(`Windows ti chiederà il permesso una volta, per «Windows PowerShell»${suoi.some((v) => v.tipo === 'windows' || v.tipo === 'driver') ? ', e alla fine può servire un riavvio: non lo faccio mentre usi il computer' : ''}.`);
    out.push(...finestre(suoi));
    if (suoi.some((v) => v.dati)) out.push('Attenzione: dentro ci sono dati tuoi, e possono andarsene con lui.');
    if (l.nonAdmin) out.push('Il tuo account non è amministratore: il resto, aggiornamenti e programmi installati per tutti, lo può fare solo chi lo è.');
    return out;
  }
  // La riga mentre lavora: l'avviso sullo schermo arriva prima che diventi nero.
  function faccio(v) {
    if (v.tipo === 'windows') return `installo ${v.nome.replace(/^Aggiornamento/, 'l\'aggiornamento')}`;
    if (v.tipo === 'bios') return 'preparo il BIOS nuovo. Non spegnere il computer';
    if (v.tipo === 'driver') return `aggiorno ${v.nome.replace(/^Driver/, 'il driver')}${eVideo(v) ? '. Lo schermo può diventare nero qualche secondo' : ''}`;
    return `tolgo ${v.nome}${v.come === 'mano' ? '. Si apre la sua finestra: segui i passi fino in fondo' : ''}`;
  }
  // Dove si torna indietro: solo se il driver di prima è un pacchetto suo, che Windows tiene ancora. Di uno completato dal
  // riavvio il pacchetto nuovo non si sa (`ora` null): lo legge chi torna indietro.
  const tornaDriver = (v) => v.tipo === 'driver' && !v.tornata && !v.riavvio && !!(v.adesso && v.adesso.inf) && (!v.ora || (/^oem\d+\.inf$/i.test(v.ora.inf || '') && v.adesso.inf.toLowerCase() !== v.ora.inf.toLowerCase()));
  const ESITI = {
    programma: { tolto: 'già tolto', rimesso: 'rimesso', lasciato: 'non riuscito', ora: 'lo sto togliendo' },
    altri: { tolto: 'installato', rimesso: 'tornato quello di prima', lasciato: 'non riuscito', ora: 'ci sto lavorando' },
  };
  // Le parole di una riga: a cosa serve e le versioni stanno nell'hover, da dove viene si legge subito.
  const riga = (v) => ({
    esito: v.esito ? (ESITI[v.tipo] || ESITI.altri)[v.esito] : '', spiega: [v.tipo === 'programma' ? v.nome : '', v.dettaglio].filter(Boolean).join('. '),
    motivo: v.motivo || (v.tipo === 'programma' ? '' : v.fonte === 'nvidia' ? FONTI.nvidia.nome : 'da Windows Update'),
  });
  const lasciatoPer = (causa) => CAUSE[causa] || CAUSE.uguale;

  function resoconto({ fatte, saltate, mancaSpazio = 0, pezzi = null }) {
    const ok = fatte.filter((v) => DEL_SISTEMA.has(v.tipo));
    const no = saltate.filter((v) => DEL_SISTEMA.has(v.tipo));
    const out = [];
    const f = frasi(ok.filter((v) => !v.riavvio));
    const messi = elenco([f.WINDOWS, f.DRIVER].filter(Boolean));
    if (messi) out.push(`Ho installato ${messi}.`);
    if (f.PROGRAMMI) out.push(`Ho tolto ${f.PROGRAMMI}.`);
    const dopo = frasi(ok.filter((v) => v.riavvio));
    const resta = elenco(Object.values(dopo).filter(Boolean));
    if (resta) out.push(`Si completa col prossimo riavvio: ${resta}.`);
    for (const c of [...new Set(no.map((v) => v.causa))]) {
      const q = no.filter((v) => v.causa === c);
      const g = frasi(q);
      const cosa = elenco([g.WINDOWS, g.DRIVER, g.PROGRAMMI].filter(Boolean));
      if (cosa) out.push(`Non fatto: ${cosa}, perché ${c === 'spazio' && mancaSpazio ? `mancano ancora ${S().peso(mancaSpazio)} di spazio` : CAUSE[c] || CAUSE.uguale}.`);
    }
    if (ok.length && pezzi && pezzi.disco === 'HDD') out.push('Se resta lento, a frenarlo è il disco: è di quelli che girano, e un SSD lo cambierebbe.');
    else if (ok.length && pezzi && pezzi.memoria > 0 && pezzi.memoria < 5 * GB) out.push('Se resta lento, a frenarlo è la memoria: è poca per i programmi di oggi.');
    return out;
  }
  // In cima a tutto: senza antivirus non è un dettaglio.
  function senzaDifesa(fatte) {
    const v = fatte.filter(scoperto);
    if (!v.length) return '';
    return `Attenzione: ho tolto l'antivirus e quello di Windows non risulta acceso. ${v.some((x) => x.riavvio) ? 'Riavvia il computer: di solito si accende lì. Se resta spento, aprilo' : 'Aprilo'} da Sicurezza di Windows, «Protezione da virus e minacce», e accendilo.`;
  }

  // ── Il BIOS ─────────────────────────────────────────────────────────────────
  const BATTERIA_MIN = 50;
  /** Cosa manca per poterlo fare adesso: '' se si può. Senza una risposta dal computer non si procede. */
  function mancaPerIlBios(alimentazione) {
    if (!alimentazione) return 'Non riesco a leggere se la corrente è collegata: così non lo aggiorno.';
    if (alimentazione.batteria === false) return '';
    if (!alimentazione.collegata) return 'Collega il caricatore.';
    return alimentazione.livello >= BATTERIA_MIN ? '' : `Aspetta che la batteria sia almeno al ${BATTERIA_MIN}%: adesso è al ${alimentazione.livello ?? '–'}%.`;
  }
  const testoBios = (b) => `C'è una versione più nuova del *BIOS*, il programma che accende il computer: ${daA(b.adesso, b.nuova)}. Dura circa dieci minuti: il computer si riavvia e non va spento finché non torna il desktop. Windows ti chiederà il permesso, e indietro non si torna.`;
  function resocontoBios({ fatte, saltate }) {
    const b = fatte[0];
    const causa = (saltate[0] || {}).causa;
    if (!b && causa === 'cambiato') return 'Il BIOS di adesso non è più quello che avevi quando te l\'ho proposto: non l\'ho toccato.';
    if (!b) return `Il BIOS è rimasto com'era: ${lasciatoPer(causa)}.`;
    return b.riavvio ? 'Il BIOS nuovo è pronto e si installa al riavvio. Non spegnere il computer finché non torna il desktop.' : `Il BIOS è aggiornato, ${daA(b.adesso, b.nuova)}.`;
  }
  const SPIEGA_BIOS = 'Il BIOS è il primo programma che parte quando accendi il computer: riconosce i pezzi e avvia Windows. Aggiornarlo corregge difetti e buchi di sicurezza. Se la corrente manca a metà, il computer può non accendersi più: per questo lo decidi tu, a parte.';

  const testoProgrammi = (voci, poi = []) => [`${voci.length === 1 ? 'C\'è un programma' : `Ci sono ${voci.length} programmi`} di quelli che di solito arrivano con la pubblicità, ma ${voci.length === 1 ? 'non sono sicuro che non ti serva' : 'non sono sicuro che non ti servano'}. Scegli cosa togliere, il resto rimane.`, voci.some(serveAdmin) && 'Windows ti chiederà il permesso.', ...finestre(voci), ...poi].filter(Boolean).join(' ');
  // Una ricerca di aggiornamenti può durare minuti: chi ha chiesto del computer in generale non la aspetta.
  const RICERCA = {
    cerco: 'Gli aggiornamenti di Windows e i driver li sto ancora cercando: se ne trovo che contano te lo scrivo.',
    muto: 'Windows Update non mi ha risposto: di aggiornamenti e driver per ora non so dirti.',
  };

  // Cosa vale un messaggio senza che l'utente abbia chiesto: un driver minore da solo no.
  function valeLaPena(l) {
    const p = l.passi || [];
    const vecchio = (v) => data(v.adesso) && data(v.nuova) && data(v.nuova) - data(v.adesso) > 180 * GIORNO;
    return p.some((v) => v.tipo === 'programma' || (eVideo(v) && vecchio(v))) || (p.some((v) => v.tipo === 'windows') && (S().mesiSenzaAggiornamenti(l) >= 2 || S().fermiPerSpazio(l)));
  }

  global.SN_SALUTE_SISTEMA = {
    TIPI, GRUPPI, DEL_SISTEMA, ORDINE, MINUTI, FONTI, CAUSE, BATTERIA_MIN, SPIEGA_BIOS, SPAZIO_WINDOWS,
    stima, massimo, serveAdmin, confronta, piuNuovo, versioneNvidia, indirizzoBuono, firmaValida, aggiornamenti, eVideo,
    tornato, etaDriver, senzaPoteri, chiaveBuona, pacchettoBuono, conNegozio, usatoIl, scoperto, SI_RIPROVA, RICERCA, noto, candidato, eAntivirus, uso, come, smistaProgrammi, ordina, minuti, entro, spazioManca, esito, frasi, cosaFa, coiNomi, avvisi, resoconto, senzaDifesa,
    mancaPerIlBios, testoBios, testoProgrammi, valeLaPena, prepara, faccio, tornaDriver, riga, lasciatoPer, resocontoBios, motivo, niente,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_SALUTE_SISTEMA;
})(typeof globalThis !== 'undefined' ? globalThis : self);
