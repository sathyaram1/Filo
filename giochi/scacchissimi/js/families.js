/* =========================================================================
 *  families.js  –  Le fazioni (famiglie di pezzi)
 *
 *  I pezzi sono di tre fazioni: insetti, classici e robot. A inizio partita
 *  ogni giocatore ne sceglie al massimo due (FAMILY_LIMIT) e compra solo pezzi
 *  di quelle, re compreso. La scelta si vede: sta nello stato della partita.
 *
 *  Le fazioni fra cui si può scegliere dipendono dall'avversario: contro una
 *  persona tutte e tre; contro il computer solo quelle che il computer conosce
 *  (l'AI interna e gli LLM conoscono insetti e classici; per i motori
 *  dell'arena vedi engineFamilies più sotto).
 *
 *  Durante la partita nessun pezzo ne genera uno di un'altra fazione (le
 *  evoluzioni, gli Zompini, gli Sgusci, i robot evocati restano nella fazione di
 *  chi li crea): basta far rispettare la regola nel piazzamento.
 * ======================================================================= */

export const FAMILIES = ['insects', 'classic', 'robots'];
export const FAMILY_LIMIT = 2;

export const FAMILY_INFO = {
    insects: { name: 'Insetti', king: 'SGUSCIOPENDRA', sample: ['FORBICISSIMA', 'CERVOCERONTE'] },
    classic: { name: 'Classici', king: 'RE', sample: ['CAVALLO', 'TORRE'] },
    robots: { name: 'Robot', king: 'CROWN', sample: ['BEAM', 'JET'] },
};

const TYPES = {
    insects: ['SGUSCIO', 'CERVOCERONTE', 'CERVOROLLANTE', 'ONISCOGLIO', 'ONISCONTRO', 'FORBICISSIMA',
        'NECROMANTIDE', 'ZOMPINO', 'CICACIARA', 'TERMITICI', 'TERMICIDIALI', 'REGINA_TERRORMITE', 'SGUSCIOPENDRA'],
    classic: ['PEDONE', 'TORRE', 'CAVALLO', 'ALFIERE', 'REGINA', 'RE'],
    robots: ['CROWN', 'SPARK', 'BEAM', 'JET', 'BEACON', 'SLIDE', 'DRIFT', 'BLAST', 'LEAP', 'SEED', 'WARD',
        'KICK', 'LANCE', 'SEND', 'COURIER'],
};
const FAMILY_OF = Object.fromEntries(Object.entries(TYPES).flatMap(([family, types]) => types.map(t => [t, family])));

/** La fazione di un tipo di pezzo ('insects' | 'classic' | 'robots'), o null. */
export function familyOf(type) {
    return FAMILY_OF[type] || null;
}

// Quello che conoscono l'AI interna (ai.js) e gli LLM (il loro prompt descrive
// solo insetti e classici). È anche l'insieme su cui l'arena misura gli ELO.
export const COMPUTER_FAMILIES = ['insects', 'classic'];

// Fazioni che i motori dell'arena conoscono davvero: un motore può
// dichiararle con `families` nel suo export (arena/contract.md); altrimenti
// vale questa tabella per modello, e per i motori non elencati
// COMPUTER_FAMILIES, l'insieme su cui sono stati misurati tutti. La lista
// dell'arena (menu-arena.js) legge solo la tabella: un motore che dichiara le
// sue fazioni va aggiunto anche qui.
const ENGINE_FAMILIES = {
    random: FAMILIES,      // usa solo l'API del gioco: va bene con tutto
    greedy: FAMILIES,
    haiku: ['insects'],    // conosce solo i costi degli insetti
};

/** Le fazioni che un motore dell'arena conosce. */
export function engineFamilies(engine) {
    const declared = cleanFamilies(engine?.families);
    if (declared && declared.length) return declared;
    const model = typeof engine?.id === 'string' ? engine.id.split('/')[0] : '';
    return [...(ENGINE_FAMILIES[model] || COMPUTER_FAMILIES)];
}

/** Elenco pulito: solo fazioni note, senza doppioni, nell'ordine di FAMILIES. */
export function cleanFamilies(list) {
    if (!Array.isArray(list))
        return null;
    const set = new Set(list.filter(f => FAMILIES.includes(f)));
    return FAMILIES.filter(f => set.has(f));
}

/** Una scelta valida: da 1 a FAMILY_LIMIT fazioni, tutte fra quelle permesse. */
export function isValidChoice(list, allowed = FAMILIES) {
    if (!Array.isArray(list) || list.length < 1 || list.length > FAMILY_LIMIT)
        return false;
    if (new Set(list).size !== list.length)
        return false;
    return list.every(f => FAMILIES.includes(f) && allowed.includes(f));
}

/**
 * La scelta del computer, fra le fazioni che conosce: se sono al massimo due,
 * tutte; altrimenti le prime due nell'ordine di FAMILIES.
 */
export function computerChoice(known = COMPUTER_FAMILIES) {
    const list = cleanFamilies(known) || [];
    return list.slice(0, FAMILY_LIMIT);
}

/** "Insetti e Classici" */
export function familiesLabel(list) {
    const names = (list || []).map(f => FAMILY_INFO[f]?.name).filter(Boolean);
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : (names[0] || '');
}
