// Il nome di una scheda come lo vede il modello in TAB APERTE: il titolo, e di una pagina delicata solo il sito (#1004).
// Chi manda a un modello o al registro delle azioni il titolo di una scheda lo chiede qui. Prove: audioComandi.test.mjs.
'use strict';

// Una funzione (scheda → nome) con le impostazioni di adesso: chi ne nomina molte la chiede una volta.
async function nomeDellaScheda() {
  let delicata = () => null;
  try { if (globalThis.SN_DELICATE) delicata = await globalThis.SN_DELICATE.filtro(); } catch (_) {}
  return (t) => {
    let sito = '';
    try { sito = new URL(t.url || '').hostname.replace(/^www\./, ''); } catch (_) {}
    if (delicata(t.url || '')) return `${sito || 'sito'} (pagina delicata)`;
    return String(t.title || '').replace(/\s+/g, ' ').trim().slice(0, 80) || sito || 'scheda senza titolo';
  };
}

module.exports = { nomeDellaScheda };
