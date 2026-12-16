// Motore di decisione: dai segnali calcola UN verdetto con livello e messaggio.
// Livelli: safe nessun avviso, sospetto banner chiudibile, pericoloso blocca la pagina.
// «Pericoloso» poggia solo su segnali non nascondibili; l'LLM alza a sospetto, mai oltre.

'use strict';

const { normalize } = require('./normalize');
const { isWhitelisted, hostedPlatform, pagePath } = require('./whitelist');
const { localSignals } = require('./signals');
const { legitBrandOf, dominioUfficiale } = require('./brands');
const { esente } = require('./piuVisitati');
const { escaDi } = require('./imitazioni');

const ESE = globalThis.SN_ESEGUIBILI || (require('../../../shared/eseguibili.js'), globalThis.SN_ESEGUIBILI);

const YOUNG_DOMAIN_DAYS = 30;     // sotto: dominio "giovane" → rinforzo sospetto
const VERY_YOUNG_DOMAIN_DAYS = 7; // sotto: rinforzo forte (combinato → pericoloso)
const CERT_BAD = new Set(['expired', 'mismatch', 'self_signed', 'untrusted', 'absent', 'revoked']);

function agePhrase(days) {
  if (days == null) return '';
  if (days < 1) return 'oggi';
  if (days < 2) return 'ieri';
  if (days < 60) return `${Math.round(days)} giorni fa`;
  const months = Math.round(days / 30);
  if (months < 24) return `${months} mesi fa`;
  return `${Math.round(days / 365)} anni fa`;
}

function certText(status) {
  switch (status) {
    case 'expired': return 'il certificato è scaduto';
    case 'mismatch': return 'il certificato non corrisponde al dominio';
    case 'self_signed': return 'il certificato è autofirmato';
    case 'untrusted': return 'il certificato non è attendibile';
    case 'revoked': return 'il certificato è stato revocato';
    case 'absent': return 'la connessione non è cifrata';
    default: return 'il certificato presenta un problema';
  }
}

function gsbText(category) {
  switch (category) {
    case 'malware': return 'distribuzione di malware';
    case 'unwanted': return 'software indesiderato';
    case 'social_engineering':
    case 'phishing': return 'phishing (furto di credenziali)';
    default: return 'sito pericoloso';
  }
}

// Il nome lo sceglie chi serve il file: si mostra senza i caratteri che ne cambiano la lettura, e uno lunghissimo tiene
// l'inizio e la fine, dove sta l'estensione.
function nomeFile(n) {
  const v = ESE.nomeVisibile(n).trim();
  return v.length > 60 ? `${v.slice(0, 36)}…${v.slice(-20)}` : v;
}

// Il corpo dell'avviso è a pezzi: stringhe di Filo e { citazione } per il nome scelto da chi serve il file, che
// l'avviso disegna nel suo riquadro. Fra virgolette il nome le chiudeva da sé e continuava come parola di Filo (#592.25).
function frase(...pezzi) {
  const out = [];
  for (const p of pezzi.flat(Infinity)) {
    if (p == null || p === '') continue;
    if (typeof p === 'string' && typeof out[out.length - 1] === 'string') out[out.length - 1] += p;
    else out.push(p);
  }
  return out;
}
const nome = (n) => ({ citazione: nomeFile(n) });
// Il testo piatto, per chi legge l'avviso come testo (il confronto fra due verdetti, la segnalazione di un falso allarme).
const piatto = (parti) => parti.map((p) => (typeof p === 'string' ? p : `«${p.citazione}»`)).join('');
function conMaiuscola(parti) {
  const [primo, ...resto] = parti;
  return typeof primo === 'string' ? [primo.replace(/^./, (c) => c.toUpperCase()), ...resto] : parti;
}
function messaggio(title, parti) {
  const p = frase(parti);
  return { title, body: piatto(p), ...(p.some((x) => typeof x !== 'string') ? { parti: p } : {}) };
}

// I segnali che non dipendono da chi è il sito: `sola` apre l'avviso, `coda` si mette in fila ai fatti di un'impersonazione.
function fattiPagina({ dom, autoDl, doubleExt, insecureForm }) {
  const out = [];
  const travestito = (n) => [nome(n), ', che sembra un documento ma è un programma'];
  const stesso = !!(autoDl && doubleExt && doubleExt.where === 'download' && doubleExt.name === autoDl.name);
  if (autoDl) {
    const cosa = stesso ? travestito(autoDl.name) : ['un programma', autoDl.name ? [' ', nome(autoDl.name)] : []];
    out.push({
      titolo: 'Scaricamento partito da solo',
      sola: frase(`Questa pagina di ${dom} ha avviato da sola lo scaricamento di `, cosa, '.'),
      coda: frase('la pagina ha avviato da sola lo scaricamento di ', cosa),
    });
  }
  if (doubleExt && !stesso) {
    const t = travestito(doubleExt.name);
    out.push(doubleExt.where === 'url'
      ? { titolo: 'File travestito', sola: frase('Il link porta a ', nome(doubleExt.name), ': sembra un documento, ma è un programma che si avvia sul computer.'), coda: frase('il link porta a ', t) }
      : { titolo: 'Programma travestito da documento', sola: frase(`Questa pagina di ${dom} ti fa scaricare `, t, '.'), coda: frase('la pagina ti fa scaricare ', t) });
  }
  if (insecureForm) {
    out.push({
      titolo: 'Dati in chiaro',
      sola: [`I dati che scrivi qui viaggiano in chiaro: il modulo di ${dom} li manda a un indirizzo non cifrato.`],
      coda: ['i dati che scrivi qui viaggiano in chiaro'],
    });
  }
  return out;
}

// Costruisce il messaggio specifico dai segnali fidati. `lead` è il segnale
// guida; gli altri diventano frasi di rinforzo.
function buildMessage({ level, norm, gsb, imp, ageDays, cert, hasPassword, hasPayment, sandbox, hosted, autoDl, doubleExt, insecureForm }) {
  const dom = hosted ? (norm.hostUnicode || norm.host) : (norm.registrableUnicode || norm.registrable || norm.host);
  // 1) Blacklist: prevale su tutto.
  if (gsb && gsb.listed) {
    return {
      title: 'Sito segnalato come pericoloso',
      body: `Google Safe Browsing classifica ${dom} come ${gsbText(gsb.category)}.`,
    };
  }
  const young = ageDays != null && ageDays < YOUNG_DOMAIN_DAYS;
  const certBad = !!(cert && CERT_BAD.has(cert.status));
  const sandboxBad = !!(sandbox && sandbox.verdict === 'dangerous');
  const pagina = fattiPagina({ dom, autoDl, doubleExt, insecureForm });
  const facts = [];
  if (young) facts.push(`registrato ${agePhrase(ageDays)}`);
  if (certBad) facts.push(certText(cert.status));
  for (const p of pagina) facts.push(p.coda);
  if (hasPassword) facts.push('ti sta chiedendo la password');
  else if (hasPayment) facts.push('ti chiede i dati di pagamento');
  if (sandboxBad) facts.push('analizzato in isolamento, mostra comportamento ingannevole');
  const tail = facts.length ? frase(', ', joinIt(facts), '.') : ['.'];

  // 2) Impersonazione stretta (e typo su brand corto quando un altro segnale conferma).
  const somiglianzaSola = imp && imp.kind === 'weak_typo' && level !== 'pericoloso';
  if (imp && imp.kind !== 'broad_impersonation' && !somiglianzaSola) {
    return messaggio(`Attenzione: questo non è ${imp.brand.display}`, [`Questo non è ${imp.brand.display}. Il dominio è ${dom}`, tail]);
  }
  // 2bis) Solo somiglianza: accusare un sito vero di essere un falso sarebbe peggio del rischio (#728).
  if (somiglianzaSola) {
    return messaggio(`${imp.brand.display}? Controlla l'indirizzo`,
      [`${dom} assomiglia all'indirizzo di ${imp.brand.display}, ma non è un suo indirizzo ufficiale`, tail]);
  }
  // 3) Impersonazione larga.
  if (imp && imp.kind === 'broad_impersonation') {
    return messaggio(`${imp.brand.display}? Controlla l'indirizzo`,
      [`${dom} usa il nome "${imp.brand.display}" ma non è un indirizzo ufficiale di ${imp.brand.display}`, tail]);
  }
  // 4) Un file o un modulo della pagina: dice cosa sta succedendo, gli altri fatti seguono.
  if (pagina.length) {
    const [prima, ...poi] = pagina;
    const altri = [];
    if (young) altri.push(`il dominio è stato registrato ${agePhrase(ageDays)}`);
    if (certBad) altri.push(certText(cert.status));
    for (const p of poi) altri.push(p.coda);
    if (hasPassword) altri.push('la pagina ti chiede la password');
    else if (hasPayment) altri.push('la pagina ti chiede i dati di pagamento');
    if (sandboxBad) altri.push('aperta in isolamento, mostra un comportamento ingannevole');
    const seguito = altri.length ? [' ', conMaiuscola(joinIt(altri)), '.'] : [];
    return messaggio(prima.titolo, [prima.sola, seguito]);
  }
  // 5) Solo segnali non legati all'identità.
  if (certBad) {
    return { title: 'Connessione non sicura', body: `La connessione a ${dom} non è protetta: ${certText(cert.status)}.` };
  }
  if (young) {
    return { title: 'Dominio registrato da poco', body: `Il dominio ${dom} è stato registrato ${agePhrase(ageDays)}.` };
  }
  if (sandboxBad) {
    return { title: 'Comportamento sospetto', body: `Aperto in isolamento, ${dom} mostra un comportamento ingannevole.` };
  }
  return { title: 'Sito potenzialmente sospetto', body: `Fai attenzione su ${dom}.` };
}

// Elenco «a, b e c» di frasi o di pezzi: torna pezzi.
function joinIt(arr) {
  if (arr.length <= 1) return frase(arr);
  const out = [];
  arr.forEach((x, i) => { out.push(i === 0 ? '' : i === arr.length - 1 ? ' e ' : ', ', x); });
  return frase(out);
}

// Valutazione completa. `asyncData` opzionale: { gsb, ageDays, cert, ctAgeDays, sandbox, llm }. `ctx` opzionale: gli
// indizi della pagina e della scheda letti da localSignals (signals.js).
function evaluate(url, ctx = {}, asyncData = {}) {
  const norm = normalize(url);
  if (!norm || !norm.ok) {
    return { level: 'safe', reasons: ['unparsable'], norm: null, message: null, needsLlm: false };
  }
  // Schemi/URL non navigabili o host locali: nessun avviso.
  if (norm.single || norm.suffixOnly) {
    return { level: 'safe', reasons: ['local_host'], norm, message: null, needsLlm: false };
  }

  const { gsb, ageDays, cert, sandbox, llm } = asyncData;
  const page = pagePath(norm.host, url);
  const hosted = hostedPlatform(norm.host, page);
  // Conferma e chiusura di un avviso valgono per il sito; su una pagina ospitata solo per quella pagina.
  const scope = hosted ? norm.host + page : norm.registrable;
  const whitelisted = !hosted && isWhitelisted(norm.registrable);
  // links.js passa il percorso già composto coi parametri che nominano un file; una navigazione no.
  let urlPath = ctx.urlPath || '';
  if (!urlPath) try { urlPath = new URL(String(url)).pathname; } catch (_) {}
  const sigs = localSignals(norm, { ...ctx, urlPath, esca: escaDi(url) });
  const reasons = sigs.map((s) => s.kind).concat(hosted ? ['hosted_content'] : []);

  // Blacklist: prevale su tutto, anche sulla whitelist.
  if (gsb && gsb.listed) {
    const message = buildMessage({ level: 'pericoloso', norm, gsb, hosted });
    return { level: 'pericoloso', reasons: ['gsb_' + (gsb.category || 'listed')], norm, message, gsb, needsLlm: false, whitelisted, hosted, scope };
  }

  const strict = sigs.find((s) => s.kind === 'strict_impersonation') || null;
  const weakTypo = sigs.find((s) => s.kind === 'weak_typo') || null;
  const broad = sigs.find((s) => s.kind === 'broad_impersonation') || null;
  const imp = strict || weakTypo || broad;
  const hasPassword = !!ctx.hasPassword;
  const hasPayment = !!ctx.hasPayment;
  const certBad = cert && CERT_BAD.has(cert.status);
  const young = ageDays != null && ageDays < YOUNG_DOMAIN_DAYS;
  const veryYoung = ageDays != null && ageDays < VERY_YOUNG_DOMAIN_DAYS;
  const sandboxBad = sandbox && sandbox.verdict === 'dangerous';
  const sandboxSus = sandbox && sandbox.verdict === 'suspicious';
  const doubleExt = sigs.find((s) => s.kind === 'double_extension') || null;
  const autoDl = sigs.find((s) => s.kind === 'auto_download') || null;
  const insecureForm = sigs.some((s) => s.kind === 'insecure_form');
  const fileRisk = !!(doubleExt || autoDl);
  const sensitive = hasPassword || hasPayment;
  const fatti = { autoDl, doubleExt, insecureForm };
  const file = segnaliDeiFile(doubleExt, autoDl);
  // `diPagina`: l'avviso parla di cosa fa la pagina (un file, un modulo), non di chi è il sito; la fiducia nel sito (#967) non lo tace.

  // La whitelist certifica l'IDENTITÀ: niente impersonazione/LLM. Restano i controlli indipendenti dal contenuto:
  // certificato, file della pagina, modulo in chiaro.
  if (whitelisted) {
    const level = (fileRisk && certBad) ? 'pericoloso' : (certBad || fileRisk || insecureForm) ? 'sospetto' : 'safe';
    if (level === 'safe') return { level, reasons: ['whitelisted'], norm, message: null, needsLlm: false, whitelisted };
    const message = buildMessage({ level, norm, cert, hasPassword, hasPayment, ...fatti });
    return {
      level, reasons: reasons.concat(certBad ? ['cert_' + cert.status] : [], ['whitelisted']),
      norm, message, cert, needsLlm: false, whitelisted, scope, diPagina: fileRisk || insecureForm, file,
    };
  }

  // Pericoloso: la strict impersonation basta da sola, altrimenti servono rinforzi combinati.
  const strongCombo =
    (broad && (young || certBad)) ||
    // #728 — il typo su un brand corto blocca solo col secondo segnale.
    (weakTypo && (young || certBad || sensitive)) ||
    (sandboxBad) ||
    (imp && sensitive && certBad) ||
    (fileRisk && (young || certBad));
  if (strict || strongCombo) {
    const message = buildMessage({ level: 'pericoloso', norm, imp, ageDays: young ? ageDays : null, cert, hasPassword, hasPayment, sandbox, hosted, ...fatti });
    return {
      level: 'pericoloso',
      reasons: reasons.concat(young ? ['young_domain'] : [], certBad ? ['cert_' + cert.status] : [], sandboxBad ? ['sandbox_dangerous'] : []),
      norm, message, imp, ageDays, cert, needsLlm: false, whitelisted, hosted, scope, file,
    };
  }

  const llmSus = llm && llm.suspicious;
  const impSus = weakTypo || broad;
  const salti = troppiSalti(ctx) ? Math.floor(Number(ctx.salti)) : 0;
  const suspectTriggers = !!(impSus || young || certBad || (sigs.some((s) => s.kind === 'insecure_transport') && sensitive) || fileRisk || insecureForm || sandboxSus || llmSus || salti);
  if (suspectTriggers) {
    let message = buildMessage({ level: 'sospetto', norm, imp: impSus, ageDays: young ? ageDays : null, cert, hasPassword, hasPayment, sandbox, hosted, ...fatti });
    // Su una pagina ospitata il dominio è della piattaforma: nominarlo farebbe credere che la pagina sia sua.
    if (hosted && !impSus && !certBad && !fileRisk && !insecureForm) {
      message = {
        title: 'Pagina pubblicata da un utente',
        body: `Questa pagina è su ${hosted}, dove chiunque può pubblicare: non l'ha scritta chi gestisce ${norm.hostUnicode || norm.host}.`,
      };
    }
    if (salti && !impSus && !certBad && !fileRisk && !insecureForm) {
      message = {
        title: 'Arrivata dopo troppi salti',
        body: `Prima di arrivare qui la scheda ha cambiato pagina da sola ${salti} volte di fila, senza un tuo clic: è un trucco usato per nascondere dove porta un link.`,
      };
    }
    // LLM rinforza il testo se ha una motivazione fissa.
    if (llmSus && llm.reason && !impSus && !young && !certBad && !salti) {
      message = message.parti ? messaggio(message.title, [message.parti, ` ${llm.reason}`]) : { ...message, body: `${message.body} ${llm.reason}`.trim() };
    }
    return {
      level: 'sospetto',
      reasons: reasons.concat(young ? ['young_domain'] : [], certBad ? ['cert_' + cert.status] : [], llmSus ? ['llm'] : []),
      norm, message, imp: impSus, ageDays, cert, needsLlm: false, whitelisted, hosted, scope, diPagina: fileRisk || insecureForm, file,
      ...(salti ? { salti } : {}),
    };
  }

  // ── SAFE ──────────────────────────────────────────────────────────────
  // needsLlm: c'è un segnale non conclusivo che merita il giudizio LLM (mai su
  // siti puliti senza alcun indizio, mai whitelist). Qui scatta se c'è un
  // indizio debole isolato (es. http+nessun altro) e mancano i dati di rete.
  // Su una pagina ospitata l'età del dominio è quella della piattaforma: non dice niente su chi chiede la password.
  const weakHint = sigs.some((s) => s.kind === 'insecure_transport') || (ageDays == null && (broad || sensitive))
    || (hosted && sensitive);
  return { level: 'safe', reasons: reasons.length ? reasons : ['clean'], norm, message: null, needsLlm: !!weakHint && !whitelisted, whitelisted, hosted };
}

function checkSync(url, ctx = {}) {
  return evaluate(url, ctx, {});
}

// #1310 — Salti automatici di fila nella stessa scheda (`ctx.salti`, contati da tabSafebrowse.js): oltre la soglia la
// pagina d'arrivo è sospetta senza giudizio del modello. Larga di proposito: un accesso SSO rimbalza 3-5 volte.
const SALTI_SOSPETTI = 10;
const troppiSalti = (ctx) => Number(ctx && ctx.salti) > SALTI_SOSPETTI;

// I segnali di cui parla un avviso: chiuderlo li tace, uno nuovo dello stesso sito avvisa ancora (#1308). Il trasporto
// http e il campo password sono rinforzi che la pagina aperta aggiunge al verdetto del link (un «confermo» li copre già),
// e le voci di servizio non sono segnali. Età del dominio, certificato e giudizio AI arrivano anche dopo il clic su
// «Continua»: dicono di più sul sito, non un fatto nuovo della pagina, e non riaprono l'avviso chiuso (#1809 r1).
// Senza altro resta il sito (`SOLO_SITO`, non un motivo).
const NON_SEGNALI = new Set(['insecure_transport', 'sensitive_input', 'whitelisted', 'clean', 'link', 'unparsable', 'local_host',
  'young_domain', 'llm']);
const SOLO_SITO = 'sito';
// Un file travestito o partito da solo è un segnale col suo nome (#965.2): la conferma di un file non vale per un altro,
// e quella data al sito intero non copre un file travestito (`eTravestito`, tabSafebrowse.js giaChiuso). Chi chiede se
// un segnale è di un file lo chiede a `eDiFile`: l'elenco è questo solo.
const SEGNALI_DI_FILE = ['double_extension', 'auto_download'];
const SEGNALE_SALTI = 'salti';
const eTravestito = (s) => String(s).startsWith('double_extension:');
const eDiFile = (s) => SEGNALI_DI_FILE.some((k) => String(s).startsWith(k + ':'));
function segnaliDeiFile(doubleExt, autoDl) {
  const chiave = (n) => (typeof n === 'string' ? ESE.nomeVero(n).trim().toLowerCase() : '');
  const out = [];
  if (doubleExt) out.push(`double_extension:${chiave(doubleExt.name)}`);
  if (autoDl) out.push(`auto_download:${chiave(autoDl.name)}`);
  return out;
}
function segnaliDi(verdict) {
  const file = (verdict && Array.isArray(verdict.file)) ? verdict.file.filter((f) => typeof f === 'string') : [];
  const s = [...new Set(((verdict && verdict.reasons) || [])
    .filter((r) => typeof r === 'string' && !NON_SEGNALI.has(r) && !r.startsWith('cert_'))
    .flatMap((r) => {
      if (!SEGNALI_DI_FILE.includes(r)) return [r];
      const suoi = file.filter((f) => f.startsWith(r + ':'));
      return suoi.length ? suoi : [`${r}:`];
    }))];
  // I salti di fila (#1310) non sono un motivo del motore, che i contatori conoscono: l'avviso ne parla, e chiuderlo li tace.
  if (verdict && verdict.salti) s.push(SEGNALE_SALTI);
  return s.length ? s : [SOLO_SITO];
}

// Il marchio che l'indirizzo imita, dal solo indirizzo: è il giudizio dell'avviso all'apertura, e lo chiede
// anche il menu dei link (#725.8), così la stessa pagina non è sospetta per uno e pulita per l'altro.
function imitazione(url) {
  const v = evaluate(url);
  if (!v.imp) return null;
  const n = v.norm;
  const somiglia = v.imp.reason === 'typo' || v.imp.reason === 'confusable';
  const straniero = /[^\x00-\x7f]/.test(v.imp.sld || '');
  return {
    // Su una piattaforma il suffisso non è un Paese: аpplelogin.github.io imita apple.com, non apple.github.io.
    somiglia, straniero, grave: v.level === 'pericoloso', brand: v.imp.brand, reason: v.imp.reason,
    publicSuffix: n.ospitato ? '' : n.publicSuffix, dove: n.registrableUnicode || n.registrable,
  };
}

// Il sito che un pezzo d'indirizzo nomina (www.paypal.com prima della chiocciola, #725.8): il dominio, o l'indirizzo
// ufficiale intero che lo riconosce (amazon.com.be), col marchio; `vero` se è un sito che esiste davvero (un marchio o
// uno dei più visitati). Nulla se non nomina un sito.
function sitoNominato(url) {
  const n = normalize(url);
  if (!n || !n.ok || n.isIp || n.single || n.suffixOnly || !n.registrable) return null;
  const ufficiale = dominioUfficiale(n.registrable, n.host);
  const brand = ufficiale ? legitBrandOf(ufficiale) : null;
  return {
    registrable: n.registrable, dove: ufficiale || n.registrableUnicode || n.registrable, brand, vero: !!brand || esente(n),
  };
}

// https://www.paypal.com@altro.net si legge come il sito vero, ma porta a quello dopo la chiocciola: la sola regola per il
// tasto destro e il clic (#1816). Conta il nome con cui il pezzo comincia: una seconda chiocciola in codice
// (www.poste.it%40x.net@altro.net) non lo sposta. Torna il sito nominato (`sito`, `brand`) o il marchio che imita (`imp`).
function primaDellaChiocciola(url) {
  let u;
  try { u = new URL(String(url)); } catch (_) { return null; }
  if (!u.username && !u.password) return null;
  const arrivo = sitoNominato(u.href);
  const dove = arrivo ? arrivo.dove : u.hostname;
  for (const prima of [u.username, u.password]) {
    let testo = prima || '';
    try { testo = decodeURIComponent(testo); } catch (_) {}
    const nome = testo.replace(/^[a-z]+:\/\//i, '').match(/^[^@:/?#\\\s%]+/);
    if (!nome) continue;
    // Un nome senza punto (secure-paypal@altro.net) si giudica come il nome di un sito qualunque.
    const come = 'https://' + nome[0] + (nome[0].includes('.') ? '' : '.invalid');
    const nominato = sitoNominato(come);
    if (!nominato || (arrivo && arrivo.dove === nominato.dove)) continue;
    if (nominato.vero) return { sito: nominato.dove, brand: nominato.brand, dove, grave: true };
    const imp = imitazione(come);
    if (imp) return { imp, dove, grave: !!imp.grave || imp.straniero };
  }
  return null;
}

// Il verdetto del clic per un link col nome di un altro sito prima della «@», con le parole dell'avviso.
function verdettoChiocciola(url) {
  const c = primaDellaChiocciola(url);
  if (!c) return null;
  const chi = c.brand ? c.brand.display : c.imp ? c.imp.brand.display : c.sito;
  const nome = c.sito ? ` con ${c.sito}` : ` con un nome che ricorda ${chi}`;
  const body = `Il link comincia${nome}, ma porta ${/^a/i.test(c.dove) ? 'ad' : 'a'} ${c.dove}.`;
  const message = { title: c.grave ? `Attenzione: questo non è ${chi}` : `${chi}? Controlla l'indirizzo`, body };
  // I motivi sono quelli di un'imitazione: i contatori della sicurezza li conoscono già.
  return { level: c.grave ? 'pericoloso' : 'sospetto', reasons: [c.grave ? 'strict_impersonation' : 'broad_impersonation'], message, scope: c.dove };
}

module.exports = {
  evaluate, checkSync, imitazione, sitoNominato, primaDellaChiocciola, verdettoChiocciola, buildMessage, agePhrase, gsbText,
  segnaliDi, eTravestito, eDiFile,
  SEGNALI_DI_FILE, troppiSalti, SALTI_SOSPETTI, SOLO_SITO, YOUNG_DOMAIN_DAYS, VERY_YOUNG_DOMAIN_DAYS,
};
