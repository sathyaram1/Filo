// I messaggi dell'app «File» (#4486): posti, cartelle, ricerca, anteprime e operazioni sui file. Portano percorsi del
// computer: tutti solo da una pagina di Filo (soloFilo). Una parte di SN_MSG: la compone messages.js.

(function (global) {
  'use strict';
  const P = global.SN_MSG_PARTI || (global.SN_MSG_PARTI = {});

  // Una voce: { p: percorso, n: nome, c?: cartella, t: famiglia, d: data, s: peso, w?: solo nel cloud }.
  P.cartelle = {
    // {} → { ok, posti: [{ id, n, p }], dischi: [{ id, n, p, libero, totale, rimovibile }] }
    CARTELLE_POSTI: 'cartelle_posti',
    // { p, da? } → { ok, p, nome, su, g, totale, voci, posto, resto?: n } | { ok:false, motivo, frase, su }
    // `g`: il gettone con cui la pagina chiede i byte dei file di quella cartella a filo://file-anteprima/<g>/<nome>.
    CARTELLE_ELENCO: 'cartelle_elenco',
    // { p } | { p: null } → { ok }: la sola cartella che la pagina tiene d'occhio.
    CARTELLE_GUARDA: 'cartelle_guarda',
    // main → la pagina: { p } la cartella è cambiata; { posti: true } un disco è arrivato o se n'è andato.
    CARTELLE_CAMBIATA: 'cartelle_cambiata',
    // { parole, giro } → { ok, giro, voci: [{ …, cartella, dove, g, frase?, pagina? }], altri, cerco }
    CARTELLE_CERCA: 'cartelle_cerca',
    // { p } → { ok, tipo, … }: il contenuto per l'anteprima dei tipi che la pagina non legge da sé (testo, archivio).
    CARTELLE_LEGGI: 'cartelle_leggi',
    // { percorsi } → { ok, file, cartelle, peso, creato, percorso, parziale }
    CARTELLE_DETTAGLI: 'cartelle_dettagli',
    // { cosa: 'apri'|'fuori'|'esplora'|'scheda'|'condividi'|'indicizza'|'sfondo', p } → { ok, frase? }
    CARTELLE_APRI: 'cartelle_apri',
    // { percorsi } → { ok }: trascinamento vero, che esce anche da Filo.
    CARTELLE_TRASCINA: 'cartelle_trascina',
    // { cosa: 'copia'|'taglia', percorsi } → { ok }; { cosa: 'ce' } → { ok, ci }: c'è qualcosa da incollare;
    // { cosa: 'incolla' } → { ok }: l'incolla del sistema nella pagina.
    CARTELLE_APPUNTI: 'cartelle_appunti',
    // { cosa: 'sposta'|'copia'|'metti'|'crea'|'rinomina'|'cestino'|'perSempre'|'ruota'|'sostituisci', … } → { ok, frase, annulla?, … }
    CARTELLE_FAI: 'cartelle_fai',
    // main → la pagina: { id, fatti, totali, byte, pesoTotale } di una copia lunga. { id } → ferma quella copia.
    CARTELLE_AVANZA: 'cartelle_avanza',
    CARTELLE_FERMA: 'cartelle_ferma',
    // { p } → { ok, frase }: toglie in sicurezza una chiavetta.
    CARTELLE_ESPELLI: 'cartelle_espelli',
    // main → la home davanti: { p, scelti, colonna? }: apri File lì.
    CARTELLE_VAI: 'cartelle_vai',
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
