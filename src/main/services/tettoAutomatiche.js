// Tetto per scheda sulle chiamate al modello che partono da sole da una pagina (#1070): la difesa che resta se un
// sito trova un modo di farle partire senza l'utente. Si conta qui, perché un limite contro l'abuso di una pagina non
// si conta dentro quella pagina. Il tasto destro (`suRichiesta`) non si ferma mai. Regola: patterns/una-chiamata-che-spende-parte-da-un-gesto-vero.md.

const FINESTRA_MS = 60 * 1000;
// Dimensionati sul caso peggiore di chi usa Filo davvero, col doppio di margine: una selezione al secondo per un
// minuto intero; chi scrive a 100 parole al minuto, con un controllo per parola e quelli dopo ogni pausa; chi scorre
// un elenco fermandosi ogni due secondi, con un giudizio dei link a ogni fermata (#1985); chi apre venti sezioni di una
// pagina tradotta, due richieste l'una, più una lunga da venti (#3463); chi apre dalla stessa pagina una scheda ogni
// quattro secondi, ognuna di un sito mai giudicato (#3254).
const GRUPPI = Object.freeze({
  explain: 'spiegazioni',
  spellcheck_semantic: 'correttore',
  spellcheck_context: 'correttore',
  prefetch_link_judge: 'precarico',
  translate_page: 'traduzione',
  page_tab_judge: 'schede',
});
const TETTI = Object.freeze({ spiegazioni: 120, correttore: 300, precarico: 60, traduzione: 120, schede: 30 });
// La pagina intera la chiede l'utente: conta solo la sezione aperta, che si traduce da sola e lo dichiara (`daSola`).
const SOLO_DICHIARATE = new Set(['traduzione']);

// Il tetto toccato si dice nella scheda e si conta qui, per ogni gruppo: due copie avevano già smesso di coincidere (#1985).
function avvisoDelTetto(wc, fermo, frase) {
  const M = globalThis.SN_MSG && globalThis.SN_MSG.MSG;
  try { require('./impostazioniPerOrigine').spingiAllaScheda(wc, { type: M.SHOW_TOAST, text: frase, duration: 9000, tipo: 'tetto_automatiche' }, { inVista: true }); } catch (_) {}
  try { globalThis.SN_CONTATORI_MAIN?.erroreVisto('avviso:tetto_automatiche'); } catch (_) {}
  try { require('./contatoriSicurezza').misura('tetto', `automatiche_${fermo.gruppo}`); } catch (_) {}
}

function crea({ ora = () => Date.now(), avvisa = avvisoDelTetto } = {}) {
  const perScheda = new Map(); // id del webContents → { gruppo: [istanti] }
  const avvisate = new Set();  // `${id}|${gruppo}` già avvisate in questa pausa

  // Torna null se la chiamata passa (e la conta), altrimenti { gruppo, tetto, primo }: `primo` vale una volta per pausa.
  function passa(msg, wc) {
    const gruppo = msg && GRUPPI[msg.action];
    if (!gruppo || msg.suRichiesta === true || !wc || typeof wc.id !== 'number') return null;
    if (SOLO_DICHIARATE.has(gruppo) && msg.daSola !== true) return null;
    let conti = perScheda.get(wc.id);
    if (!conti) {
      conti = {};
      perScheda.set(wc.id, conti);
      try { wc.once('destroyed', () => { perScheda.delete(wc.id); for (const g of Object.values(GRUPPI)) avvisate.delete(`${wc.id}|${g}`); }); } catch (_) {}
    }
    const adesso = ora();
    const istanti = (conti[gruppo] || []).filter((t) => adesso - t < FINESTRA_MS);
    conti[gruppo] = istanti;
    const chiave = `${wc.id}|${gruppo}`;
    if (istanti.length >= TETTI[gruppo]) {
      const primo = !avvisate.has(chiave);
      avvisate.add(chiave);
      return { gruppo, tetto: TETTI[gruppo], primo };
    }
    avvisate.delete(chiave);
    istanti.push(adesso);
    return null;
  }

  // Come `passa`, e in più avvisa una volta per pausa: torna null o la risposta di rifiuto da dare a chi chiedeva.
  function ferma(msg, wc) {
    const fermo = passa(msg, wc);
    if (!fermo) return null;
    const I18n = globalThis.SN_I18N;
    const frase = I18n ? I18n.t(`toast_tetto_${fermo.gruppo}`, fermo.tetto) : `${fermo.gruppo}: ${fermo.tetto}`;
    if (fermo.primo) avvisa(wc, fermo, frase);
    return { ok: false, code: 'TROPPE_AUTOMATICHE', error: frase };
  }

  return { passa, ferma };
}

module.exports = { crea, FINESTRA_MS, GRUPPI, TETTI };
