// Il nome sensato dato da solo a uno scaricamento arrivato con un nome che non dice niente (#950), e «Riprova» quando il
// disco lo rifiuta (#1266). L'elenco degli scaricamenti e gli avvisi sono di downloads.js, che li passa a `crea`.

const path = require('node:path');
const fs = require('node:fs');
const { shortName } = require('./nomiScaricamento');

// Un file appena sceso può essere tenuto un attimo dall'antivirus: «occupato» si ritenta prima di arrendersi.
const RITENTA_OCCUPATO_MS = [1500, 3000];
const RIFIUTI_DEL_DISCO = new Set(['in_uso', 'permesso', 'non_riuscito']);

// #1274.1 — un file nato su una pagina delicata o della rete di casa non va al modello dei nomi senza una richiesta per
// lui: conta la pagina della scheda, quella che l'ha aperta e il primo indirizzo, non solo quello del file; un'immagine anche dalla sua impronta,
// che uno screenshot fatto lì si porta dietro (immaginiDelicate.js). Nel dubbio resta fuori.
async function restaFuoriDalModello(rec, percorso, tipo) {
  const D = globalThis.SN_DELICATE;
  if (!D) return true;
  try {
    if (await D.versoIlModello([rec._pagina, rec._apertaDa, rec._primo, rec.url])) return true;
    if (tipo !== 'immagine') return false;
    return await require('./immaginiDelicate').perFilo().restaFuori(await fs.promises.readFile(percorso), await D.filtroSicuro());
  } catch (_) { return true; }
}

function crea({ records, recordIn, scopeOf, shellToast }) {
  // Riacceso l'interruttore, l'avviso «senza modello» torna a dirsi (senzaNome).
  let avvisatoSenzaNome = false;

  // #950 — solo i nomi che non dicono niente («scan_00231.pdf»): un nome scelto da qualcuno resta. L'incognito
  // no: lì il contenuto di un file non parte verso un modello senza che l'utente lo chieda.
  // #1357.2 — un nome che non arriva si dice sempre, con la strada per darlo a mano: il silenzio sembra la funzione spenta.
  async function nominaDaSolo(rec) {
    const NF = globalThis.SN_NOMI_FILE;
    if (!NF || scopeOf(rec) || rec.exe || !rec.savePath) return;
    if (!NF.tipoDi(rec.filename) || !NF.nomeSenzaSenso(rec.filename)) return;
    const letto = rec.savePath;
    // Una scelta, non un guasto: il file tiene il suo nome, senza avviso.
    if (await restaFuoriDalModello(rec, letto, NF.tipoDi(rec.filename))) return;
    const Nomi = require('./nomiFile');
    // Un nome dato dall'utente mentre il modello leggeva vince sempre su quello automatico.
    const superata = () => !records.has(rec.id) || rec.state !== 'completed' || rec.savePath !== letto;
    const p = await Nomi.proponi(letto);
    if (superata()) return;
    if (!p.ok) { senzaNome(rec, p); return; }
    // Il modello ha risposto: il prossimo «senza modello» torna a dirsi.
    avvisatoSenzaNome = false;
    const { ext } = NF.scomponi(path.basename(letto));
    if (!p.soloData && NF.nomeSenzaSenso(`${p.proposta}${ext}`)) { senzaNome(rec, { errore: 'nessun_nome', frase: 'Dal contenuto non si capisce cosa sia: scrivi tu il nome' }); return; }
    await daiIlNome(rec, p.proposta, superata);
  }

  // Il nome letto resta col file finché il disco non lo accetta: «Riprova» (#1266) non richiama il modello.
  async function daiIlNome(rec, proposta, superata) {
    const Nomi = require('./nomiFile');
    const letto = rec.savePath;
    let r = await Nomi.rinomina(letto, proposta, { daSola: 'automazione' });
    for (const attesa of RITENTA_OCCUPATO_MS) {
      if (r.ok || r.errore !== 'in_uso') break;
      await new Promise((ok) => setTimeout(ok, attesa));
      if (superata()) return r;
      r = await Nomi.rinomina(letto, proposta, { daSola: 'automazione' });
    }
    if (!r.ok) {
      if (!superata()) {
        if (RIFIUTI_DEL_DISCO.has(r.errore)) rec._nomePronto = { proposta, percorso: letto };
        senzaNome(rec, r);
      }
      return r;
    }
    delete rec._nomePronto;
    if (r.invariato) return r;
    require('./contatoriFinestra').misura('rinominato');
    shellToast(`Nome dato: ${shortName(r.nome)}`, {
      durationSec: 10,
      tipo: 'download_nome_dato',
      indirizzo: rec.url,
      actions: [
        { label: 'Annulla', verbo: 'undo', rimettiNomeDownloadId: rec.id },
        { label: 'Apri file', openDownloadId: rec.id },
      ],
    }, '');
    return r;
  }

  // Senza modello l'avviso arriva una volta per serie di fallimenti: ogni scaricamento ripeterebbe la stessa frase.
  function senzaNome(rec, esito) {
    if (esito.errore === 'modello') {
      if (avvisatoSenzaNome) return;
      avvisatoSenzaNome = true;
    }
    // Una frase che nomina Crediti o Opzioni porta il tasto per andarci, in evidenza (#1344.2).
    let pagina = null;
    try { pagina = esito.rimedio ? globalThis.SN_CHAT_ERRORS.rimedioPagina(esito.rimedio) : null; } catch (_) {}
    // Il disco che rifiuta (il file aperto in un lettore) si risolve quando l'utente torna: l'avviso lo aspetta.
    const riprova = !!rec._nomePronto && RIFIUTI_DEL_DISCO.has(esito.errore);
    shellToast(`Nessun nome dato a ${shortName(rec.filename)}. ${esito.frase || 'Rinomina non riuscita'}`, {
      durationSec: riprova ? 0 : (pagina ? 15 : 10),
      tipo: 'download_senza_nome',
      indirizzo: rec.url,
      actions: [
        ...(pagina ? [{ label: pagina.label, apriFilo: pagina.url }] : []),
        ...(riprova ? [{ label: 'Riprova', verbo: 'reload', riprovaNomeDownloadId: rec.id }] : []),
        { label: 'Dai un nome', rinominaDownloadId: rec.id },
      ],
    }, '');
  }

  // «Riprova» dell'avviso: col nome già letto se c'è, se no rilegge il file. L'esito lo dice l'avviso che ne nasce.
  async function riprovaNome(id, scope = '') {
    const rec = recordIn(id, scope);
    if (!rec || rec.state !== 'completed' || !rec.savePath) return { ok: false, frase: 'Questo scaricamento non è più nell’elenco' };
    const pronto = rec._nomePronto;
    // Un nome dato a mano dopo l'avviso vince: «Riprova» non lo sovrascrive.
    if (pronto && pronto.percorso !== rec.savePath) {
      shellToast(`${shortName(rec.filename)} ha già un nome nuovo`, { durationSec: 6, tipo: 'download_senza_nome', indirizzo: rec.url }, '');
      return { ok: false };
    }
    if (!pronto) { await nominaDaSolo(rec); return { ok: true }; }
    const letto = rec.savePath;
    const superata = () => !records.has(rec.id) || rec.state !== 'completed' || rec.savePath !== letto;
    const r = await daiIlNome(rec, pronto.proposta, superata);
    return { ok: !!(r && r.ok) };
  }

  return { nominaDaSolo, riprovaNome, riacceso: () => { avvisatoSenzaNome = false; } };
}

module.exports = { crea };
