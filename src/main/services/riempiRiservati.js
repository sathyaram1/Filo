// Un codice letto arriva al modello come «[dato riservato]» (#1589): quando l'utente chiede di copiarlo, salvarlo, cercarlo
// o aprirne il link (D-24), il valore vero lo rimette il computer qui, e il modello continua a non vederlo.
// Prove: tests/unit/riempiRiservati.test.mjs, tests/uscite-dopo-un-codice.spec.mjs.

const { randomUUID } = require('node:crypto');
const SegretiLetti = require('./segretiLetti');
const { qualeDato } = require('./qualeDato');

const apreUnLink = (tipo) => !!globalThis.SN_LINK_DEL_MITTENTE?.APRONO.has(tipo);
// Dove il dato resta su questo computer. Un appunto e una ricerca nei documenti non passano da una shell.
const CAMPI = {
  ESEGUI_COMANDO: ['comando', 'command', 'cmd'],
  CERCA_DOCUMENTI: ['cosa', 'query', 'testo', 'q'],
  SALVA_APPUNTO: ['text', 'testo'],
};
// Gli esiti che possono ridare al modello il dato appena messo. Di un documento trovato restano nome e percorso: servono
// al bottone che lo apre.
const RIDANNO = new Set(['ESEGUI_COMANDO', 'LEGGI_DOCUMENTO', 'LEGGI_FILE', 'CERCA_DOCUMENTI']);
const RESTANO = { CERCA_DOCUMENTI: new Set(['nome', 'percorso', 'cartella']) };
// Le regole del pavimento coi nomi della porta delle uscite (urlExfil.js).
const REGOLE = { password: 'password', chiave: 'chiave', token: 'chiave', iban: 'iban', carta: 'carta' };
const NOMI = {
  codice: 'il codice', password: 'la password', chiave: 'la chiave', segreto: 'la chiave', token: 'il token', iban: 'l\'IBAN',
  carta: 'il numero della carta', cvv: 'il codice di sicurezza della carta',
};
const NOMI_TANTI = {
  codice: 'codici', password: 'password', chiave: 'chiavi', segreto: 'chiavi', token: 'token', iban: 'IBAN',
  carta: 'numeri di carta', cvv: 'codici di sicurezza di carte',
};
const MAX_CONFERME = 400;
const MAX_MESSI = 500;
// In un indirizzo il modello può scriverlo codificato. Dopo i due punti, le parole che dicono quale dato è.
const POSTO = /(?:\[|%5B)dato(?: |%20|\+)riservato(?:(?::|%3A)([^\][\n]{0,200}?))?(?:\]|%5D)/gi;
const haPosto = (s) => typeof s === 'string' && s.search(POSTO) >= 0;

const NON_SO = {
  niente: 'nelle cose lette adesso non trovo il dato da mettere al posto di [dato riservato]: rileggi la pagina o il documento e riprova',
  troppi: 'in quello che hai letto per ultimo ci sono più dati riservati: rifai la stessa azione dicendo quale, con le parole che gli '
    + 'stanno accanto nel testo, così: [dato riservato: codice di verifica]. Se sono uguali, col suo posto nel testo, [dato riservato: '
    + 'secondo] o [dato riservato: ultimo], o tutti insieme, [dato riservato: tutti]',
  quale: 'da quelle parole non capisco quale dei dati riservati: usa quelle che nel testo letto stanno accanto a quello giusto e non agli '
    + 'altri, così: [dato riservato: codice di verifica], o il suo posto nel testo, così: [dato riservato: secondo], [dato riservato: '
    + 'ultimo], [dato riservato: tutti]. Se non bastano, di\' all\'utente di copiarlo a mano da lì',
  comando: 'al posto di [dato riservato] Filo mette il valore solo in un comando semplice che resta su questo computer: copiarlo negli '
    + 'appunti, scriverlo in un file di testo della cartella personale che non si sincronizza, cercarlo fra i file. Scrivilo fra '
    + 'virgolette semplici, da solo nel comando',
  link: 'nessun collegamento dei messaggi letti è uguale a questo, o ce n\'è più d\'uno: copialo tale e quale, con [dato riservato] al suo posto',
  appunto: 'nell\'appunto scrivi accanto cos\'è, così: «codice di verifica: [dato riservato]»',
};

// I testi che il modello ha avuto davanti, dal più recente.
async function letture({ contesto, pagina, parole }) {
  const out = [];
  const p = typeof pagina === 'function' ? await pagina() : null;
  if (p && p.testo) out.push({ testo: p.testo, fonte: globalThis.SN_URL_EXFIL.fonteDallaPagina(p.host) });
  const azioni = Array.isArray(contesto) ? contesto : [];
  for (let i = azioni.length - 1; i >= 0; i--) out.push(...globalThis.SN_URL_EXFIL.contestoDaAzioni([azioni[i]]).esterni.slice().reverse());
  if (typeof parole === 'string' && parole.trim()) out.push({ testo: parole, fonte: 'dal tuo messaggio' });
  return out;
}

// Alla conferma le letture del compito non viaggiano: vale quello che il riquadro aveva davanti. Due richieste uguali possono
// aspettare insieme con dati diversi, quindi ognuna porta il suo numero (`_riempito`). L'Aiuto di una pagina non lo rimanda,
// ma il suo riquadro si apre subito: per lui vale l'ultima uguale.
const confermati = new Map();
// I valori messi in un'azione: se un esito dopo li riporta nudi, il modello non li deve leggere lì.
const messi = new Set();
function tieni(insieme, k, max, v) {
  insieme.delete(k);
  if (insieme instanceof Map) insieme.set(k, v); else insieme.add(k);
  while (insieme.size > max) insieme.delete(insieme.keys().next().value);
}

function delLink(url, testi) {
  const P = globalThis.SN_PAVIMENTO;
  for (const x of testi) {
    if (!/https?:\/\//i.test(x.testo)) continue;
    const trovati = P.trova(x.testo);
    if (!trovati.length) continue;
    const valori = trovati.map((t) => String(t.valore));
    const vero = globalThis.SN_LINK_DEL_MITTENTE.riempito(url.trim(), x.testo, valori, P.SEGNAPOSTO);
    if (vero) return { testo: vero, dati: [], fonte: x.fonte, nelLink: valori.filter((v) => vero.includes(v)) };
  }
  return { errore: NON_SO.link };
}

// Le parole senza i segni che nel comando la shell leggerebbe.
function parolePulite(p) {
  let s = String(p || '');
  try { s = decodeURIComponent(s.replace(/\+/g, ' ')); } catch (_) {}
  return s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Torna `{ testo, dati: [{ valore, regola, fonte }], fonte }` o `{ errore }`.
async function valoriPer(tipo, scritto, opzioni, { perimetro, pagina }, numero = '') {
  const P = globalThis.SN_PAVIMENTO;
  const link = apreUnLink(tipo);
  const chiesti = new Map();
  const normale = scritto.replace(POSTO, (_, p) => {
    const parole = link ? '' : parolePulite(p);
    const posto = parole ? `[dato riservato: ${parole}]` : P.SEGNAPOSTO;
    chiesti.set(posto, parole);
    return posto;
  });
  const chiave = `${tipo}\n${normale}`;
  const suo = numero ? `${numero}\n${chiave}` : chiave;
  if (opzioni.confirmed === true && confermati.has(suo)) return confermati.get(suo);
  const testi = await letture({ contesto: opzioni.contesto, pagina, parole: opzioni.parole });
  let esito = link ? delLink(normale, testi) : { testo: normale, dati: [] };
  if (!link) {
    for (const [posto, parole] of chiesti) {
      const { dati, errore } = qualeDato(testi, parole);
      if (errore) return { errore: NON_SO[errore] };
      const comando = tipo === 'ESEGUI_COMANDO' ? await perimetro() : null;
      // Più d'uno vanno uno per riga, dove una riga nuova ci può stare.
      const valore = dati.map((d) => d.valore).join(tipo === 'CERCA_DOCUMENTI' || (comando && comando.shell === 'cmd') ? ' ' : '\n');
      const testo = comando ? globalThis.SN_COMANDI_LOCALI.riempito(esito.testo, posto, valore, comando) : esito.testo.split(posto).join(valore);
      if (!testo) return { errore: NON_SO.comando };
      esito = { testo, dati: [...esito.dati, ...dati] };
    }
    // Un appunto torna davanti al modello nei riassunti, anche dopo un riavvio: lì il dato lo nasconde solo il suo nome accanto.
    if (tipo === 'SALVA_APPUNTO' && esito.dati.some((d) => P.oscura(esito.testo).includes(d.valore))) return { errore: NON_SO.appunto };
    esito.fonte = [...new Set(esito.dati.map((d) => d.fonte))].join(' e ');
  }
  if (esito.errore) return esito;
  esito.numero = randomUUID();
  for (const k of [chiave, `${esito.numero}\n${chiave}`]) tieni(confermati, k, MAX_CONFERME, esito);
  return esito;
}

// Lo stesso valore, ovunque l'esito lo ripeta, torna segnaposto. `link`: gli indirizzi riempiti, che tornano com'erano
// scritti. In un indirizzo il valore può venire dopo un segno codificato («%3D482913»).
function togli(v, valori, restano = null, link = [], n = 0) {
  if (typeof v === 'string') {
    let t = v;
    for (const [pieno, scritto] of link) if (t.includes(pieno)) t = t.split(pieno).join(scritto);
    for (const x of valori) {
      if (!t.includes(x)) continue;
      const e = x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      t = t.replace(new RegExp(`(?:(?<![\\p{L}\\p{N}])|(?<=%[0-9a-fA-F]{2}))${e}(?![\\p{L}\\p{N}])`, 'gu'), () => globalThis.SN_PAVIMENTO.SEGNAPOSTO);
    }
    return t;
  }
  if (n > 12 || !v || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((y) => togli(y, valori, restano, link, n + 1));
  const o = Object.getPrototypeOf(v);
  if (o !== Object.prototype && o !== null) return v;
  return Object.fromEntries(Object.entries(v).map(([k, y]) => [k, restano && restano.has(k) ? y : togli(y, valori, restano, link, n + 1)]));
}
const dalPiuLungo = (valori) => [...new Set(valori)].sort((a, b) => b.length - a.length);
const togliMessi = (v, tipo) => (messi.size ? togli(v, dalPiuLungo(messi), RESTANO[tipo]) : v);

// I link che Filo ha riempito: indirizzo vero → { scritto, valori }. Del link usato parlano anche le schede aperte, le pagine
// salvate e le cose successe, quindi il segnaposto torna all'uscita verso ogni modello (modelGate.js, filtro).
const aperti = new Map();
function perIlModello(v) {
  if (!aperti.size) return v;
  return togli(v, dalPiuLungo([...aperti.values()].flatMap((x) => x.valori)), null, [...aperti].map(([pieno, x]) => [pieno, x.scritto]));
}
// Dell'esito di un link restano il testo della pagina e l'indirizzo: li usano il computer, per la regola di chi l'ha
// mandato, e la fonte che si clicca. La porta delle uscite nomina il dato a pezzi e in minuscolo.
const RESTANO_DEL_LINK = new Set(['testo', 'testoIntero', 'url']);
const pezziDi = (valore) => [valore, ...valore.split(/[^\p{L}\p{N}]+/u).filter((p) => p.length >= 4)].flatMap((p) => [p, p.toLowerCase()]);

function ricorda(dati) {
  for (const d of dati) {
    tieni(messi, d.valore, MAX_MESSI);
    // Da qui il valore è in un file o negli appunti: la porta delle uscite deve conoscerlo anche se non l'aveva riconosciuto.
    SegretiLetti.aggiungi({ valore: d.valore, regola: REGOLE[d.regola] || 'codice' }, d.fonte);
  }
}

// Esegue `fai(azione, opzioni)` coi dati rimessi. L'azione che resta in chat, nel filo e davanti al modello tiene il segnaposto.
async function esegui(action, opzioni, fai, deps = {}) {
  const tipo = String((action && action.type) || '').toUpperCase();
  const link = apreUnLink(tipo);
  const campo = (link ? ['url'] : CAMPI[tipo] || []).find((c) => haPosto(action[c]));
  if (!campo || !globalThis.SN_PAVIMENTO) {
    const res = await fai(action, opzioni);
    return res && res.output && RIDANNO.has(tipo) ? { ...res, output: togliMessi(res.output, tipo) } : res;
  }
  const r = await valoriPer(tipo, action[campo], opzioni || {}, deps, typeof action._riempito === 'string' ? action._riempito : '');
  if (r.errore) return { executed: false, kept: true, rejected: true, error: r.errore, output: { error: r.errore } };
  action._riempito = r.numero;
  ricorda(r.dati);
  if (link) tieni(aperti, r.testo, MAX_MESSI, { scritto: action[campo], valori: r.nelLink });
  const indietro = link ? (v, restano) => togli(v, dalPiuLungo(r.nelLink.flatMap(pezziDi)), restano, [[r.testo, action[campo]]]) : (v) => togliMessi(v, tipo);
  const piena = { ...action, [campo]: r.testo };
  const res = await fai(piena, opzioni);
  // Quello che il main annota sull'azione (freni, perimetro) vale anche per quella che resta, e la sua voce in chat lo dice.
  for (const k of Object.keys(piena)) if (k.startsWith('_')) action[k] = indietro(piena[k]);
  if (!res || typeof res !== 'object') return res;
  const tolto = link ? { ...indietro({ ...res, output: null }), ...('output' in res ? { output: indietro(res.output, RESTANO_DEL_LINK) } : {}) } : indietro(res);
  // Il riquadro mostra il segnaposto: chi dice sì deve sapere quale dato ci va.
  const fonte = `\n\nAl posto di ${globalThis.SN_PAVIMENTO.SEGNAPOSTO} ${cosaVa(r.dati)} ${r.fonte}.`;
  const pulito = {
    ...tolto,
    ...(tolto.describe ? { describe: tolto.describe + fonte } : {}),
    ...(Array.isArray(tolto.parti) ? { parti: [...tolto.parti, fonte] } : {}),
  };
  return !link && pulito.output && !pulito.output.blocked ? { ...pulito, output: { ...pulito.output, riempitoDa: r.fonte } } : pulito;
}

function cosaVa(dati) {
  const quanti = new Map();
  for (const d of dati) { const r = NOMI[d.regola] ? d.regola : 'codice'; quanti.set(r, (quanti.get(r) || 0) + 1); }
  const quali = [...quanti].map(([r, n]) => (n === 1 ? NOMI[r] : `${n} ${NOMI_TANTI[r]}`)).join(' e ');
  return dati.length > 1 ? `vanno i dati veri (${quali}), letti` : `va il dato vero${quali ? ` (${quali})` : ''}, letto`;
}

// La ricerca nei documenti chiesta dall'Aiuto di una pagina, che non passa dalle azioni della chat: le parole col dato vero,
// o '' se nella pagina non si trova.
async function cercaCol(cosa, pagina) {
  const r = await valoriPer('CERCA_DOCUMENTI', cosa, {}, { pagina });
  if (r.errore) return '';
  ricorda(r.dati);
  return r.testo;
}

module.exports = { esegui, haPosto, cercaCol, togliMessi, perIlModello };
