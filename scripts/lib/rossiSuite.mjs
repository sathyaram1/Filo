// I rossi della suite completa per il lavoro settimanale (#2501): quale prova è rossa adesso, da quale corsa, e quali
// sono instabili. Logica pura sulle righe del registro che scrive scripts/suite-verdict.mjs. Prove: tests/unit/rossiSuite.test.mjs.

import { SEGNO_REGISTRO, dellaSuite } from '../suite-verdict.mjs';

/** Le righe di una corsa che non arriva in fondo: dicono la corsa, non una prova. */
const RIGA_DI_CORSA = /^parte \d+ di \d+ della suite senza esito|^la suite ha passato il suo tetto di tempo/;

/** Il file di prova di una riga del registro (`tests/x.spec.mjs › caso`); '' per una riga che non è di un caso. PURA. */
export function fileDellaProva(prova) {
  return (String(prova || '').match(/^(tests\/\S+\.spec\.mjs)(?: › |$)/) || [])[1] || '';
}

/**
 * La corsa ha girato tutto il file della prova: una completa sempre, una incompleta solo se il suo registro nomina i file
 * non raggiunti e questo non c'è (#3411). Delle incomplete di prima, che non li nominano, non si sa. PURA.
 */
export function haRaggiunto(registro, prova) {
  if (registro.completo) return true;
  const file = fileDellaProva(prova);
  return !!file && !!registro.nonRaggiunti && !registro.nonRaggiunti.has(file);
}

/** La prova ha girato nella corsa e non è rossa. PURA. */
const verdeIn = (registro, prova) => !registro.rossi.has(prova) && haRaggiunto(registro, prova);

/** La prova, rossa nella corsa `c`, è verde in un'altra sullo stesso commit: è instabile, non rossa. PURA. */
const verdeAltrove = (corse, c, prova) => corse.some((d) => d !== c && d.sha === c.sha && verdeIn(d.registro, prova));

/**
 * Il registro di una corsa letto dal suo log, o null se il log non ne ha (corsa di prima, o verdetto mai partito);
 * `commit` è il commit provato, se il registro lo scrive; `nonRaggiunti` i file che una corsa incompleta non ha girato
 * per intero, se li nomina. PURA.
 */
export function leggiRegistro(log) {
  let esito = '';
  let commit = '';
  const nonRaggiunti = new Set();
  const rossi = new Set();
  const instabili = new Set();
  for (const riga of String(log || '').split(/\r?\n/)) {
    const i = riga.indexOf(SEGNO_REGISTRO);
    if (i < 0) continue;
    const resto = riga.slice(i + SEGNO_REGISTRO.length).trim();
    const tab = resto.indexOf('\t');
    if (tab < 0) continue;
    const tipo = resto.slice(0, tab).trim();
    const valore = resto.slice(tab + 1).trim();
    if (!valore) continue;
    if (tipo === 'esito') esito = valore;
    else if (tipo === 'commit' && /^[0-9a-f]{40}$/.test(valore)) commit = valore;
    else if (tipo === 'rosso') rossi.add(valore);
    else if (tipo === 'instabile') instabili.add(valore);
    else if (tipo === 'non-raggiunto') nonRaggiunti.add(valore);
  }
  if (!esito) return leggiRiassuntoVecchio(log);
  return { completo: esito === 'completo', rossi, instabili, ...(commit ? { commit } : {}), ...(nonRaggiunti.size ? { nonRaggiunti } : {}) };
}

// Le corse di prima del registro hanno solo il riassunto a schermo («Rossi NUOVI: n», poi «  ✗ <prova>»): senza
// questo la prima settimana partirebbe vuota. Le instabili lì non hanno il nome.
function leggiRiassuntoVecchio(log) {
  const righe = String(log || '').split(/\r?\n/).map((r) => r.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, ''));
  if (!righe.some((r) => r.startsWith('Casi: '))) return null;
  const rossi = new Set();
  let completo = true;
  let dentro = false;
  for (const r of righe) {
    if (r.startsWith('Rossi NUOVI:')) { dentro = true; continue; }
    if (dentro && !r.startsWith('  ✗ ')) dentro = false;
    if (!dentro) continue;
    const prova = r.slice(4).trim();
    if (RIGA_DI_CORSA.test(prova)) completo = false;
    if (!/\(strascico di /.test(prova)) rossi.add(prova);
  }
  return { completo, rossi, instabili: new Set() };
}

/**
 * Dalle corse in ordine (la più vecchia per prima, ognuna `{ sha, url, quando, registro }`): ogni prova rossa adesso,
 * con la prima corsa rossa della sua serie (la fusione che l'ha rotta) e l'ultima corsa verde prima di lei; a parte le
 * instabili, rosse e verdi sullo stesso commit o verdi dopo un tentativo, che non contano come rosse. Rossa adesso è
 * rossa nell'ultima corsa che l'ha raggiunta: una corsa incompleta non fa verde una prova che non ha girato, e quella
 * rimasta fuori dall'ultima corsa porta `daRicontrollare`. PURA.
 */
export function rossiDaCorse(corse) {
  const lette = (Array.isArray(corse) ? corse : []).filter((c) => c && c.registro);
  const instabili = new Map();
  const segnaInstabile = (k, c) => {
    const x = instabili.get(k) || { prova: k, corse: [] };
    if (!x.corse.some((y) => y.sha === c.sha)) x.corse.push({ sha: c.sha, url: c.url || '' });
    instabili.set(k, x);
  };
  const perSha = new Map();
  for (const c of lette) {
    for (const k of c.registro.instabili) segnaInstabile(k, c);
    if (!perSha.has(c.sha)) perSha.set(c.sha, []);
    perSha.get(c.sha).push(c);
  }
  // Rossa in una corsa e verde in un'altra sullo stesso commit: instabile.
  for (const stesse of perSha.values()) {
    if (stesse.length < 2) continue;
    for (const c of stesse) {
      for (const k of c.registro.rossi) {
        if (verdeAltrove(stesse, c, k)) segnaInstabile(k, c);
      }
    }
  }
  const ultima = lette[lette.length - 1];
  const rossi = [];
  if (ultima) {
    let base = lette.length - 1;
    while (base > 0 && !lette[base].registro.completo) base -= 1;
    // Per ogni prova, l'ultima corsa da `base` in poi in cui è rossa; le righe di corsa valgono solo per l'ultima.
    const dove = new Map();
    for (let i = base; i < lette.length; i += 1) {
      for (const k of lette[i].registro.rossi) {
        if (i === lette.length - 1 || !RIGA_DI_CORSA.test(k)) dove.set(k, i);
      }
    }
    for (const [k, j] of dove) {
      const ora = lette[j];
      if (lette.some((c, i) => i > j && verdeIn(c.registro, k))) continue;
      if (verdeAltrove(lette, ora, k)) continue;
      let prima = ora;
      let verde = null;
      for (let i = j - 1; i >= 0; i -= 1) {
        const c = lette[i];
        if (c.registro.rossi.has(k)) prima = c;
        else if (verdeIn(c.registro, k)) { verde = c; break; }
      }
      rossi.push({
        prova: k,
        rottaDa: { sha: prima.sha, url: prima.url || '', quando: prima.quando || '' },
        ultimaVerde: verde ? { sha: verde.sha, url: verde.url || '', quando: verde.quando || '' } : null,
        instabile: instabili.has(k),
        ...(j < lette.length - 1 ? { daRicontrollare: true } : {}),
      });
    }
  }
  return {
    ultima: ultima ? { sha: ultima.sha, url: ultima.url || '', completa: ultima.registro.completo,
      ...(ultima.registro.nonRaggiunti ? { nonRaggiunti: [...ultima.registro.nonRaggiunti] } : {}) } : null,
    rossi,
    instabili: [...instabili.values()].filter((x) => !rossi.some((r) => r.prova === x.prova)),
    lette: lette.length,
    senzaRegistro: (Array.isArray(corse) ? corse : []).length - lette.length,
  };
}

/** L'elenco per chi lavora, intero: niente tagli, l'elenco è quello che il lavoro settimanale deve chiudere. PURA. */
export function testoElenco(r, { fusioni = () => [] } = {}) {
  const breve = (s) => String(s || '').slice(0, 10);
  const righe = [];
  if (!r.ultima) {
    righe.push(`Nessuna corsa della suite con il registro fra quelle lette (${r.senzaRegistro} senza): l'elenco non si fa da qui.`);
    return righe.join('\n');
  }
  righe.push(`Ultima corsa letta: ${breve(r.ultima.sha)}${r.ultima.completa ? '' : ' (incompleta: una parte non è arrivata in fondo)'} ${r.ultima.url}`.trim());
  righe.push(`Corse lette: ${r.lette}; senza registro: ${r.senzaRegistro}.`, '');
  righe.push(`Prove rosse adesso: ${r.rossi.length}`);
  for (const x of r.rossi) {
    const nota = [x.instabile ? 'anche instabile in altre corse' : '', x.daRicontrollare ? 'da ricontrollare: l\'ultima corsa, incompleta, non l\'ha data rossa' : '']
      .filter(Boolean).join('; ');
    righe.push(`- ${x.prova}${nota ? ` (${nota})` : ''}`);
    righe.push(`  rossa dalla corsa su ${breve(x.rottaDa.sha)} ${x.rottaDa.url}`.trimEnd());
    if (x.ultimaVerde) {
      const elenco = fusioni(x.ultimaVerde.sha, x.rottaDa.sha);
      righe.push(`  ultima verde su ${breve(x.ultimaVerde.sha)}; fusioni entrate fra le due (una l'ha rotta): ${elenco.length || '?'}`);
      for (const f of elenco) righe.push(`    ${f}`);
    } else {
      righe.push('  nessuna corsa verde prima, fra quelle lette: rossa da prima della finestra');
    }
  }
  righe.push('', `Prove instabili (verdi e rosse sullo stesso commit, non contano come rosse): ${r.instabili.length}`);
  for (const x of r.instabili) righe.push(`- ${x.prova}: in ${x.corse.length} ${x.corse.length === 1 ? 'corsa' : 'corse'}`);
  const fuori = r.ultima.nonRaggiunti || [];
  if (fuori.length) righe.push('', `File che l'ultima corsa non ha raggiunto, o solo in parte: ${fuori.length}`, ...fuori.map((f) => `- ${f}`));
  return righe.join('\n');
}

/** Quante corse verdi di seguito, nate dopo la segnalazione, dicono che il rosso non c'è più: una sola può essere fortuna. */
export const VERDI_CHE_BASTANO = 2;

const piano = (s) => String(s || '').toLowerCase().replace(/[’‘]/g, '\'').replace(/\s+/g, ' ').trim();
const LETTERA = /[\p{L}\p{N}]/u;
/** `breve` sta all'inizio di `lungo`, a parola intera: «porta 8» non è «porta 80». PURA. */
const comincia = (lungo, breve) => lungo.startsWith(breve) && !LETTERA.test(lungo.charAt(breve.length));

/** Il testo scrive per intero il titolo, a parola intera. PURA. */
function contiene(testo, titolo) {
  for (let i = testo.indexOf(titolo); i >= 0; i = testo.indexOf(titolo, i + 1)) {
    if (!LETTERA.test(testo.charAt(i - 1)) && comincia(testo.slice(i), titolo)) return true;
  }
  return false;
}

/**
 * Chi, fra i titoli dei casi, una segnalazione nomina: `(titolo) => bool`, sul titolo scritto per intero o su un pezzo fra
 * virgolette («porta 8») con cui il titolo comincia. Meno di 4 caratteri nominerebbero mezza suite. PURA.
 */
export function casiNominati(testo) {
  const t = piano(testo);
  const pezzi = [...t.matchAll(/«([^«»]+)»|"([^"]+)"|“([^“”]+)”|`([^`]+)`/g)].map((m) => piano(m[1] || m[2] || m[3] || m[4])).filter((p) => p.length >= 4);
  return (titolo) => {
    const x = piano(titolo);
    return x.length >= 4 && (contiene(t, x) || pezzi.some((p) => comincia(x, p)));
  };
}

/**
 * Una segnalazione «rosso su main» davanti alle corse della suite (#3411), per i `file` di prova che segue:
 * `{ suite: 'rossa', corsa, casi }` se in uno è rosso qualcosa nell'ultima corsa che l'ha raggiunto; `{ suite: 'verde' }`
 * se ognuno è verde nelle ultime corse che l'hanno raggiunto, nate dopo la segnalazione; null se la suite non basta a
 * dirlo (mai raggiunte, unit, del server, tolte, rosse note, instabili), e allora decide chi legge. Se il `testo` nomina
 * dei casi del file (fra i rossi delle corse o i `titoli(file)` di main) contano solo quelli. `corse` in ordine come per
 * rossiDaCorse, ognuna con `id`; `noti` i file coi rossi noti del contenitore, che il registro non dà rossi. PURA.
 */
export function casoDelRosso({ file, natoIl, corse, testo = '', titoli = () => [], esiste = () => true, noti = [] }) {
  const files = Array.isArray(file) ? file : [];
  const tutte = (Array.isArray(corse) ? corse : []).filter((c) => c && c.registro);
  const lette = tutte.filter((c) => !c.chiesta);
  const guardabile = (f) => dellaSuite(f) && !noti.includes(f) && esiste(f);
  const nominato = casiNominati(testo);
  const eNominata = (k) => k.split(' › ').slice(1).some(nominato);
  const perFile = files.filter(guardabile).map((f) => {
    const di = (chiavi) => [...chiavi].filter((k) => fileDellaProva(k) === f);
    const neNomina = lette.some((c) => di(c.registro.rossi).some(eNominata)) || titoli(f).some(nominato);
    const segue = (chiavi) => di(chiavi).filter((k) => !neNomina || eNominata(k));
    const sue = lette.filter((c) => segue(c.registro.rossi).length || haRaggiunto(c.registro, f));
    const rosse = sue.map((c) => segue(c.registro.rossi).filter((k) => !verdeAltrove(tutte, c, k)));
    const instabile = sue.some((c, i) => segue(c.registro.instabili).length || rosse[i].length < segue(c.registro.rossi).length);
    return { sue, rosse, instabile, ultima: sue[sue.length - 1], adesso: rosse[rosse.length - 1] || [] };
  });
  const rossi = perFile.filter((x) => x.adesso.length);
  if (rossi.length) {
    const corsa = rossi.map((x) => x.ultima).reduce((a, b) => (lette.indexOf(b) > lette.indexOf(a) ? b : a)).id;
    return { suite: 'rossa', corsa, casi: rossi.flatMap((x) => x.adesso) };
  }
  if (!files.length || perFile.length !== files.length) return null;
  const nato = Date.parse(natoIl);
  const verde = ({ sue, rosse, instabile }) => {
    const r = rosse.map((x) => x.length > 0);
    const verdi = sue.slice(r.lastIndexOf(true) + 1).filter((c) => Date.parse(c.quando) > nato);
    // Rossa a due riprese, o verde solo dopo un tentativo: va e viene, e qualche verde di fila non la chiude.
    const riprese = r.filter((x, i) => x && !r[i - 1]).length;
    return verdi.length >= VERDI_CHE_BASTANO && riprese < 2 && !instabile;
  };
  return perFile.every(verde) ? { suite: 'verde' } : null;
}
