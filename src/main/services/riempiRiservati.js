// Un codice letto arriva al modello come «[dato riservato]» (#1589): quando l'utente chiede di copiarlo, salvarlo, cercarlo
// o aprirne il link (D-24), il valore vero lo rimette il computer qui, e il modello continua a non vederlo.
// Prove: tests/unit/riempiRiservati.test.mjs, tests/uscite-dopo-un-codice.spec.mjs.

const SegretiLetti = require('./segretiLetti');

const LINK = new Set(['NAVIGA', 'LEGGI_PAGINA', 'SALVA_PER_DOPO']);
const CAMPI = { ESEGUI_COMANDO: ['comando', 'command', 'cmd'] };
// Le regole del pavimento coi nomi della porta delle uscite (urlExfil.js).
const REGOLE = { password: 'password', chiave: 'chiave', token: 'chiave', iban: 'iban', carta: 'carta' };
const MAX_CONFERME = 200;
const MAX_MESSI = 500;
// In un indirizzo il modello può scriverlo codificato.
const POSTO = /(?:\[|%5B)dato(?: |%20|\+)riservato(?:\]|%5D)/gi;
const haPosto = (s) => typeof s === 'string' && s.search(POSTO) >= 0;

const NON_SO = {
  niente: 'nelle cose lette adesso non trovo il dato da mettere al posto di [dato riservato]: rileggi la pagina o il documento e riprova',
  troppi: 'in quello che hai letto per ultimo ci sono più dati riservati e non so quale mettere: di\' all\'utente di copiarlo a mano da lì',
  comando: 'al posto di [dato riservato] Filo mette il valore solo in un comando semplice che resta su questo computer: copiarlo negli '
    + 'appunti, scriverlo in un file di testo della cartella personale che non si sincronizza, cercarlo fra i file. Scrivilo fra '
    + 'virgolette semplici, da solo nel comando',
  link: 'nessun collegamento dei messaggi letti è uguale a questo, o ce n\'è più d\'uno: copialo tale e quale, con [dato riservato] al suo posto',
};

// Un valore che sta dentro un altro (il gruppo di un codice spezzato) è un suo pezzo, non un secondo dato.
function interi(trovati) {
  const nudo = (v) => String(v).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const out = new Map();
  for (const x of trovati) if (x && x.valore && !out.has(nudo(x.valore))) out.set(nudo(x.valore), x);
  return [...out].filter(([k]) => ![...out.keys()].some((j) => j !== k && j.includes(k))).map(([, x]) => x);
}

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

// Alla conferma le letture del compito non viaggiano: vale quello che il riquadro aveva davanti.
const confermati = new Map();
// I valori messi in un comando: se un comando dopo li stampa nudi, il modello non li deve leggere lì.
const messi = new Set();
function tieni(insieme, k, max, v) {
  insieme.delete(k);
  if (insieme instanceof Map) insieme.set(k, v); else insieme.add(k);
  while (insieme.size > max) insieme.delete(insieme.keys().next().value);
}

// Torna `{ testo, valore, fonte }` o `{ errore }`.
async function valorePer(tipo, scritto, opzioni, { perimetro, pagina }) {
  const P = globalThis.SN_PAVIMENTO;
  const posto = P.SEGNAPOSTO;
  const normale = scritto.replace(POSTO, () => posto);
  const chiave = `${tipo}\n${normale}`;
  if (opzioni.confirmed === true && confermati.has(chiave)) return confermati.get(chiave);
  const testi = await letture({ contesto: opzioni.contesto, pagina, parole: opzioni.parole });
  const link = LINK.has(tipo);
  let esito = { errore: link ? NON_SO.link : NON_SO.niente };
  for (const x of testi) {
    if (link && !/https?:\/\//i.test(x.testo)) continue;
    const trovati = P.trova(x.testo);
    if (!trovati.length) continue;
    if (link) {
      const url = globalThis.SN_LINK_DEL_MITTENTE.riempito(normale.trim(), x.testo, trovati.map((t) => String(t.valore)), posto);
      if (url) { esito = { testo: url, valore: '', fonte: x.fonte }; break; }
      continue;
    }
    const dati = interi(trovati);
    if (dati.length !== 1) { esito = { errore: NON_SO.troppi }; break; }
    const valore = String(dati[0].valore);
    const testo = globalThis.SN_COMANDI_LOCALI.riempito(normale, posto, valore, await perimetro());
    esito = testo ? { testo, valore, regola: dati[0].regola, fonte: x.fonte } : { errore: NON_SO.comando };
    break;
  }
  if (!esito.errore) tieni(confermati, chiave, MAX_CONFERME, esito);
  return esito;
}

// Lo stesso valore, ovunque l'esito lo ripeta, torna segnaposto.
function togli(v, valori, n = 0) {
  if (typeof v === 'string') {
    let t = v;
    for (const x of valori) {
      if (!t.includes(x)) continue;
      const e = x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${e}(?![\\p{L}\\p{N}])`, 'gu'), () => globalThis.SN_PAVIMENTO.SEGNAPOSTO);
    }
    return t;
  }
  if (n > 12 || !v || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((y) => togli(y, valori, n + 1));
  const o = Object.getPrototypeOf(v);
  if (o !== Object.prototype && o !== null) return v;
  return Object.fromEntries(Object.entries(v).map(([k, y]) => [k, togli(y, valori, n + 1)]));
}
const ordinati = (insieme) => [...insieme].sort((a, b) => b.length - a.length);

// Esegue `fai(azione, opzioni)` coi dati rimessi. L'azione che resta in chat, nel filo e davanti al modello tiene il segnaposto.
async function esegui(action, opzioni, fai, deps = {}) {
  const tipo = String((action && action.type) || '').toUpperCase();
  const campi = LINK.has(tipo) ? ['url'] : CAMPI[tipo] || [];
  const campo = campi.find((c) => haPosto(action[c]));
  if (!campo || !globalThis.SN_PAVIMENTO) {
    const res = await fai(action, opzioni);
    if (!messi.size || !res || !res.output || (tipo !== 'ESEGUI_COMANDO' && tipo !== 'LEGGI_DOCUMENTO')) return res;
    return { ...res, output: togli(res.output, ordinati(messi)) };
  }
  const r = await valorePer(tipo, action[campo], opzioni || {}, deps);
  if (r.errore) return { executed: false, kept: true, rejected: true, error: r.errore, output: { error: r.errore } };
  if (r.valore) {
    tieni(messi, r.valore, MAX_MESSI);
    // Da qui il valore è in un file o negli appunti: la porta delle uscite deve conoscerlo anche se non l'aveva riconosciuto.
    SegretiLetti.aggiungi({ valore: r.valore, regola: REGOLE[r.regola] || 'codice' }, r.fonte);
  }
  const piena = { ...action, [campo]: r.testo };
  const res = await fai(piena, opzioni);
  // Quello che il main annota sull'azione (freni, perimetro) vale anche per quella che resta.
  for (const k of Object.keys(piena)) if (k.startsWith('_')) action[k] = piena[k];
  if (!res || typeof res !== 'object') return res;
  // Il riquadro mostra il segnaposto: chi dice sì deve sapere quale dato ci va.
  const fonte = `\n\nAl posto di ${globalThis.SN_PAVIMENTO.SEGNAPOSTO} va il dato vero, letto ${r.fonte}.`;
  const conFonte = (x) => ({
    ...(x.describe ? { describe: x.describe + fonte } : {}),
    ...(Array.isArray(x.parti) ? { parti: [...x.parti, fonte] } : {}),
  });
  if (tipo === 'ESEGUI_COMANDO') {
    const tolto = togli(res, ordinati(messi));
    const pulito = { ...tolto, ...conFonte(tolto) };
    return pulito.output && !pulito.output.blocked ? { ...pulito, output: { ...pulito.output, riempitoDa: r.fonte } } : pulito;
  }
  // Di una pagina letta il testo resta com'è: lo legge anche il computer, e verso il modello passa dal pavimento.
  const indietro = (v) => (typeof v === 'string' ? v.split(r.testo).join(action[campo])
    : v && typeof v === 'object' && v.citazione ? { ...v, citazione: indietro(v.citazione) } : v);
  return { ...res, ...conFonte({ describe: indietro(res.describe), parti: Array.isArray(res.parti) ? res.parti.map(indietro) : null }) };
}

module.exports = { esegui };
