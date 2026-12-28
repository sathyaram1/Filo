// Il foglio letto e contato fuori dalla pagina (#3495): ordinare o cercare in centomila righe non ferma mai lo
// scorrimento. La logica sta in src/shared/foglioLettura.js e foglioVista.js; qui passano solo domande e risposte.
'use strict';

importScripts(...['Zip', 'Formati', 'Xlsx', 'Ods', 'Xls', 'Testo', 'Lettura', 'Tipi', 'Totali', 'Vista'].map((n) => `filo://shared/foglio${n}.js`), 'filo://shared/novita.js');

let vista = null;

const FA = {
  async apri({ dati, nome }) {
    const libro = await SN_FOGLIO_LETTURA.leggi(dati, nome, (righe) => postMessage({ avanza: righe }));
    vista = SN_FOGLIO_VISTA.crea(libro);
    return { fogli: vista.elenco() };
  },
  vista: ({ i, stato }) => vista.vista(i, stato),
  finestra: ({ i, da, a, sopra }) => vista.finestra(i, da, a, sopra),
  conti: ({ i, k1, k2, j1, j2 }) => vista.conti(i, k1, k2, j1, j2),
  contiColonna: ({ i, c }) => vista.contiColonna(i, c),
  piuLungo: ({ i, c }) => vista.piuLungo(i, c),
  valori: ({ i, c }) => vista.valori(i, c),
  cerca: ({ frase, opzioni }) => vista.cerca(frase, opzioni),
  dove: ({ i, r, c }) => vista.dove(i, r, c),
  copia: ({ i, k1, k2, j1, j2, conTitoli }) => vista.copia(i, k1, k2, j1, j2, conTitoli),
};

onmessage = async ({ data: { n, op, dati } }) => {
  try {
    postMessage({ n, esito: await FA[op](dati || {}) });
  } catch (e) {
    postMessage({ n, errore: (e && e.motivo) || 'rovinato' });
  }
};
