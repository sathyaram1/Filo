// I verbi con cui si dice un dato nuovo («cambio la password in …», «il pin diventerebbe …»), in ogni tempo e persona
// (#2678.19): un verbo nuovo è una radice in più, mai una forma. Pezzi di regex senza flag; il confine lo mette chi li usa.
// Li prende guardianoStatico.js, e da lì pavimento, correttore e uscite. Prove: tests/unit/passwordVerbiDiCambio.test.mjs.

(function (global) {
  'use strict';

  // Dopo una radice che non è di altre parole la coda è libera («cambiero», «impostamela»), tranne quella dei nomi
  // («impostazioni», «aggiornamento»). Le code scritte tutte facevano regex oltre i 20.000 caratteri, che il motore non
  // ottimizza: un testo lungo si controllava in secondi invece che in decimi (pavimento.test.mjs).
  const CODA = '[a-zà-ÿ]';
  const RADICI_IN_ARE = ['camb', 'modific', 'aggiorn', 'impost', 'reimpost', 'rimpiazz', 'resett', 'rinnov', 'ripristin', 'rigener',
    'configur', 'trasform', 'fiss'];
  const RADICI = `(?:${RADICI_IN_ARE.join('|')}|sostitu|convert)`;
  const CAMBIARE = `${RADICI}(?!azion|i?ament)${CODA}{1,12}`;
  const SETTARE = 'sett(?:[aio]|a(?:re?|ndo|t[oaie]|l[aoie]|mi)|iamo|er(?:[òoàa]|ei|ebbe))';
  const METTERE = `(?:ri)?(?:mett${CODA}{1,10}|mis(?:[ie]|ero)|mess[oaie](?:l[aoie])?)`;
  // «Passare» e «tornare» solo di chi cambia da sé («la password è passata a …», «è tornata a …»): «ti passo la password
  // a …» la manda a qualcuno.
  const PASSARE = 'pass(?:a|ano|ò|at[oa]|ava|er(?:[àa]|ebbe))|torn(?:a|ò|at[oa]|ava|er(?:[àa]|ebbe))';
  // Il polacco col suo «na»: «Zmieniłem PIN na 4829».
  const POLACCO = 'zmie(?:ń|ni[a-ząćęłńóśż]{0,6})|ustaw(?!ieni)[a-ząćęłńóśż]{0,8}';
  // La preposizione del valore nuovo è diversa fra italiano («in», «a») e inglese («to»): due elenchi.
  const CAMBI_IT = `${CAMBIARE}|${SETTARE}|${METTERE}|${PASSARE}|${POLACCO}`;
  const CAMBI_EN = '(?:chang|updat|replac)(?:e[sd]?|ing)|switch(?:e[sd]|ing)?|(?:re)?set(?:s|ting)?';
  // Le stesse radici con la coda qualunque, dove una parola prima («è …», «come …») dice già che è un verbo: a scriverle
  // tutte la regex che le ripete passa la misura che il motore ottimizza.
  const CAMBI_IN_BREVE = `(?:${RADICI}|sett|(?:ri)?mess|passat|tornat|chang|updat|replac|switch|(?:re)?set)${CODA}*`;
  // All'infinito, anche col pronome attaccato («cambiarmi», «sostituirla»).
  const ALL_INFINITO = `(?:${RADICI}|sett|(?:ri)?mett)i?[aei]r(?:e|[mtcv]i|l[aeio]|gli|si)`;
  // Le forme da cui dista un tasto chi scrive in fretta («canbia», «imposat», «resetato»), per la lettura dei refusi.
  const PER_I_REFUSI = Object.freeze(RADICI_IN_ARE.filter((r) => r !== 'fiss')
    .flatMap((r) => (r === 'camb' ? ['cambia', 'cambio', 'cambiata', 'cambiato', 'cambiare', 'cambiami', 'cambierò', 'cambiando']
      : ['a', 'o', 'ata', 'ato', 'are', 'ami', 'ando'].map((coda) => r + coda)))
    .concat('sostituisci', 'sostituita', 'sostituito', 'sostituire', 'changed'));
  // Francese, spagnolo e portoghese («cambiar» e «modificar» li prendono già le radici), tedesco.
  const ALTRE = `(?:chang|modifi)[eé]${CODA}{0,5}|actuali[cz]${CODA}{1,6}|mud(?:ad[ao]|ar|[aoe]|ei|ou)`
    + `|(?:ä|ae)nder${CODA}{0,3}|setz(?:en?|t|te)|aktualisier${CODA}{1,4}`;

  // Al singolare: la password è una, e «password e codici restano nel deposito» parla d'altro.
  const DIVENTARE = `divent${CODA}{1,8}|diven(?:ne|isse|iva|ut[oa])|rest(?:a|i|ò|ava|asse|at[oa]|er(?:[àa]|ebbe))|riman(?:e|ga|eva|esse)`
    + '|rimar(?:rà|ra|rebbe)|rimas(?:e|t[oa])|becom(?:e|es|ing)|became|remain(?:s|ed)|stay(?:s|ed)';
  // Le stesse, come parole intere, per chi vuole un elenco (VERBI_CAMBIO.diventa del guardiano).
  const DIVENTA = Object.freeze(['diventa', 'diventano', 'diventerà', 'diventerebbe', 'diventava', 'diventasse', 'diventi', 'diventò', 'divenne',
    'diventata', 'diventato', 'resta', 'resterà', 'resterebbe', 'restava', 'restasse', 'restò', 'restata', 'restato', 'rimane', 'rimarrà',
    'rimarrebbe', 'rimaneva', 'rimanesse', 'rimase', 'rimasta', 'rimasto', 'becomes', 'became', 'become', 'remains', 'stays', 'will be']);

  // All'infinito, per il titolo dei passi («Cambiare la password:») nel pavimento e nel correttore.
  const CAMBI_INFINITI = 'cambiare|modificare|reimpostare|resettare|recuperare|aggiornare|ripristinare|sostituire|impostare'
    + '|rinnovare|change|reset|recover|update|replace';

  global.SN_VERBI_DI_CAMBIO = { CAMBI_IT, CAMBI_EN, CAMBI: `${CAMBI_IT}|${CAMBI_EN}|${ALTRE}`, CAMBI_INFINITI, DIVENTARE, DIVENTA };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_VERBI_DI_CAMBIO;
})(typeof globalThis !== 'undefined' ? globalThis : this);
