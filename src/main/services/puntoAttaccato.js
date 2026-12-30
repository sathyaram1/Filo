// «sono stnaco.no grazie» (#1690.1): di ogni «nome.parola» dice se è una frase con lo spazio dimenticato dopo il punto, o
// un indirizzo o un file. Sta nel main perché qui ci sono dizionario, siti più visitati e domini di primo livello; dove
// guardare lo decide la pagina (puntiStretti in correttoreRegole.js). Prove: tests/unit/puntoAttaccato.test.mjs.

'use strict';

require('../../shared/stessoSito.js');
require('../../content/correttoreRegole.js');
require('../../content/correttoreAutomatica.js');
const { piuVisitato } = require('./safebrowse/piuVisitati.js');
const DizionarioDiFilo = require('./dizionarioDiFilo.js');

const R = () => globalThis.SN_CORRETTORE;
const A = () => globalThis.SN_CORRETTORE_AUTO;
const S = () => globalThis.SN_STESSO_SITO;

const FORMA = /^([\p{L}\p{N}-]{1,64})\.(\p{Ll}{2,40})$/u;
// Le proposte costano una ventina di millisecondi a parola e la pagina aspetta: oltre, il testo è un elenco di indirizzi
// incollato e il resto lo giudica il modello.
const PROPOSTE_MAX = 25;
// Estensioni di file che il dizionario conosce come parole e che non sono domini.
const FILE = new Set('html avi lock java go doc dot log ts cs jar tar tiff raw db key pkg deb bat bin iso'.split(' '));
// «Preg.ma signora», «dott.ne»: un'abbreviazione con la fine attaccata, non due parole.
const ABBREVIAZIONI = new Set(('preg stim egr chiar amat obbl aff uff sig sigg dott avv ing amm segr ill rev ecc gent spett ' +
  'on col gen cap prof arch geom rag').split(' '));

async function nonIndirizzi(nomi, lingua, { D = DizionarioDiFilo, sito = piuVisitato } = {}) {
  if (!Array.isArray(nomi)) return null;
  const l = R().LINGUE.includes(lingua) ? lingua : 'it';
  const voci = nomi.map((nome) => {
    const m = FORMA.exec(String(nome ?? ''));
    if (!m) return null;
    const [, prima, dopo] = m;
    if (ABBREVIAZIONI.has(prima.toLowerCase()) || FILE.has(dopo) || sito(String(nome).toLowerCase())) return null;
    // Un dominio vero si legge come parola solo se è una di quelle che legano la frase: «casa», «info» e «blog» no.
    if (S().dominioDiPrimoLivello(dopo) && !R().grammaticale(dopo, l)) return null;
    return { prima, dopo };
  });
  const vive = voci.filter(Boolean);
  if (!vive.length) return nomi.map(() => false);
  const [dopo, prima] = await Promise.all([D.sbagliate(vive.map((v) => v.dopo), l), D.sbagliate(vive.map((v) => v.prima))]);
  if (!Array.isArray(dopo) || !Array.isArray(prima)) return null;
  let chieste = 0;
  const esiti = new Map(await Promise.all(vive.map(async (v, i) => {
    if (dopo[i] && !R().grammaticale(v.dopo, l)) return [v, false];
    // Una parola giusta o accentata non è il nome di un sito; di una sconosciuta serve la parola vera a un tasto: «krea»
    // e «linktr» sono nomi, «stnaco» è «stanco».
    if (!prima[i] || /[^\x00-\x7f]/.test(v.prima)) return [v, true];
    if (++chieste > PROPOSTE_MAX) return [v, false];
    return [v, !A().imparabile(v.prima, (await D.proposte(v.prima, l)) || [])];
  })));
  return voci.map((v) => (v ? esiti.get(v) : false));
}

module.exports = { nonIndirizzi, PROPOSTE_MAX };
