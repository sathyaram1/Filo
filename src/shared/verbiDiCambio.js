// I verbi con cui si dice un dato nuovo («cambio la password in …», «il pin diventerebbe …»), in ogni tempo e persona
// (#2678.19): un verbo nuovo è una radice in più, mai una forma. Pezzi di regex senza flag; il confine lo mette chi li usa.
// Li prende guardianoStatico.js, e da lì pavimento, correttore e uscite. Prove: tests/unit/passwordVerbiDiCambio.test.mjs.

(function (global) {
  'use strict';

  // Le desinenze, anche senza l'accento finale («cambiero»), e il pronome attaccato («cambiala», «impostamela»).
  const FUTURO = '(?:[òoàa]|ai|emo|ete|anno|ei|esti|ebbe|emmo|este|ebbero)';
  const IMPERFETTO = '(?:[oia]|amo|ate|ano)';
  const CONGIUNTIVO = 'ss(?:[ie]|imo|ero)';
  const PRONOME = '(?:(?:me|te|ce|ve|glie|se)?(?:l[oaie]|ne)|[mtcvs]i|gli)?';
  const ARE = `(?:h?i|h?i?(?:[oò]|no|a(?:mo|no|v${IMPERFETTO}|i|sti|mmo|ste|rono|${CONGIUNTIVO}|re?|ndo|t[oaie]|te)?|er${FUTURO}))`;
  const IRE = `(?:i(?:sc(?:[oiea]|ono|ano)|amo|te|v${IMPERFETTO}|i|sti|mmo|ste|rono|${CONGIUNTIVO}|re?|r${FUTURO}|t[oaie])?|ì|endo)`;
  const verbi = (radici, desinenze) => `(?:${radici.join('|')})${desinenze}`;

  const IN_ARE = ['camb', 'modific', 'aggiorn', 'impost', 'reimpost', 'rimpiazz', 'sett', 'resett', 'rinnov', 'ripristin', 'rigener'];
  const METTERE = `mett(?:[oiea]|iamo|ete|ono|ano|ev${IMPERFETTO}|est[ei]|emmo|e${CONGIUNTIVO}|ere?|er${FUTURO}|endo)|mis(?:[ie]|ero)|mess[oaie]`;
  // «Passare» solo di chi cambia da sé («la password è passata a …»): «ti passo la password a …» la manda a qualcuno.
  const PASSARE = `pass(?:a|ano|ò|arono|at[oa]|ava|avano|er(?:[àa]|anno|ebbe|ebbero))`;
  // Il polacco col suo «na»: «Zmieniłem PIN na 4829».
  const POLACCO = '(?:zmieni|ustawi)(?:łem|łam|ł|ła|łeś|łaś|ony|on[aey]|ć|ę|a|am|asz|my|cie|ą|liśmy|łyśmy|li|ły)|zmień(?:cie|my)?|ustaw(?:cie|my)?';
  // La preposizione del valore nuovo è diversa fra italiano («in», «a») e inglese («to»): due elenchi.
  const CAMBI_IT = `(?:${verbi(IN_ARE, ARE)}|${verbi(['sostitu'], IRE)}|${METTERE})${PRONOME}|${PASSARE}|${POLACCO}`;
  const CAMBI_EN = '(?:chang|updat|replac)(?:e[sd]?|ing)|(?:re)?set(?:s|ting)?';
  const ALTRE = [
    '(?:re)?chang(?:é|ée|ez|eons?|er|es|ent|eait|era[isz]?|eant)|(?:re)?modifi(?:é|ée|e[rsz]?|ons|ent|era[isz]?)', // francese
    '(?:cambi|modific|actuali[cz]|modifiqu|mud|alter)(?:ad[ao]|ar(?:l[ao])?|[oaeéó]|as|amos|an|am|aré|arei|ando|é|ou|ei)', // spagnolo e portoghese
    '(?:änder|aender|setz|aktualisier|wechsel)(?:e|n|t|st|en|te|ten)|wechsle', // tedesco
  ].join('|');

  const DIVENTARE = `divent${ARE}|rest(?:a|i|ò|ano|ino|ava|avano|arono|asse|assero|at[oa]|er(?:[àa]|anno|ebbe|ebbero))|diven(?:ne|nero|isse|issero|iva|ivano|ut[oa])|riman(?:e|gono|ga|gano|eva|evano|esse|essero)|rimar(?:rà|ra|ranno|rebbe|rebbero)|rimas(?:e|ero|t[oa])`
    + '|becom(?:e|es|ing)|became|remain(?:s|ed)?|stay(?:s|ed)';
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
