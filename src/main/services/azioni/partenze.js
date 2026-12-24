// «Metti X come partenza per tutti» (#3072): la partenza di un'impostazione, chiesta a parole dall'owner. Chi non è owner
// ha un no prima di qualunque domanda; la conferma arriva sempre (src/shared/actionLevels.js, PARTENZA_PER_TUTTI).
// La scrittura è la stessa della Gestione: services/partenze.js. Prove: tests/unit/partenzeChat.test.mjs.
'use strict';

const auth = require('../../auth/google-auth');
const Partenze = require('../partenze');

const no = (error, altro = {}) => ({ executed: false, kept: false, output: { error, rifiuto: true, ...altro } });

// `_partenze` lo scrive solo il main: [{ voce, valore?, nome, daDetto, aDetto }], senza `valore` si torna al codice.
async function prepara(action) {
  delete action._partenze;
  if (!auth.isAdmin()) return no('la partenza per tutti la cambia solo l\'owner di Filo', { perModello: 'Se la vuole solo per sé, usa impostazioni(imposta).' });
  const { SN_PREF: Pref, SN_PARTENZE: P, SN_ELENCO_IMPOSTAZIONI: E } = globalThis;
  const { chiave, valore } = action;
  const setter = Pref.setterDellaChiave(chiave);
  const percorsi = (setter && setter.scrive) || [];
  const chiusa = percorsi.find((p) => !E.aperta(p));
  if (chiusa) {
    const v = E.valida(chiusa, E.partenzaDelCodice(chiusa));
    return no(`la partenza di «${E.voce(chiusa) ? E.nome(chiusa) : chiave}» non si cambia da qui. ${v.perche}`, { perModello: 'Dillo all\'owner in una riga.' });
  }
  let nuovi;
  if (setter && Pref.chiedeLaPartenza(valore)) nuovi = percorsi.map((voce) => ({ voce }));
  else {
    const adesso = P.diPartenza();
    const built = Pref.buildPreferencePartial(chiave, valore, { attuali: adesso });
    if (!built || built.rifiuto) {
      const x = built || Pref.spiegaNonValida(chiave, valore);
      return no(x.rifiuto, x.perModello ? { perModello: x.perModello } : {});
    }
    const e = built.elenco ? Pref.applicaElenco(built.elenco, adesso) : null;
    if (e && e.invariato) return { executed: false, kept: false, output: { error: e.invariato, invariato: true } };
    const partial = e ? e.partial : built.partial;
    nuovi = P.nominate(partial).map((voce) => ({ voce, valore: P.leggi(partial, voce) }));
  }
  const vale = (n) => ('valore' in n ? n.valore : E.partenzaDelCodice(n.voce));
  const diversi = nuovi.filter((n) => JSON.stringify(vale(n)) !== JSON.stringify(P.valore(n.voce)));
  if (!diversi.length) return { executed: false, kept: false, output: { error: 'la partenza per tutti è già quella', invariato: true } };
  action._partenze = diversi.map((n) => ({
    ...n, nome: E.nome(n.voce), daDetto: E.leggibile(n.voce, P.valore(n.voce)), aDetto: E.leggibile(n.voce, vale(n)),
  }));
  return null;
}

async function azionePartenzaPerTutti(action) {
  const fatte = [];
  for (const { voce, valore, nome, aDetto } of action._partenze || []) {
    let r;
    try { r = await Partenze.cambia({ voce, valore }, await auth.getIdToken()); } catch (e) { r = { ok: false, error: e?.message || String(e) }; }
    if (!r.ok) return no(`${r.error}${fatte.length ? ` Già cambiate: ${fatte.join(', ')}.` : ''}`);
    fatte.push(`${nome} → ${aDetto}`);
  }
  return { executed: true, kept: true, output: { etichetta: fatte.join(', ') } };
}

module.exports = {
  PARTENZA_PER_TUTTI: azionePartenzaPerTutti,
  primaDellUscita: { PARTENZA_PER_TUTTI: prepara },
};
