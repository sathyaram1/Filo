/**
 * Registro dei motori disponibili come avversari.
 *
 * La baseline è importata staticamente perché dipende da js/ai.js e quindi fa
 * parte del bundle. I motori generati dai modelli sono invece file autonomi
 * (il contratto vieta dipendenze esterne) serviti da public/engines/: si
 * caricano a runtime, così aggiungere un avversario non richiede una build.
 */

import baselineEngine from '../engines/_baseline/engine.js';

const BASELINE_ID = '_baseline/v000';
const REGISTRY_URL = 'arena/registry.json';

let registryPromise = null;
const engineCache = new Map([[BASELINE_ID, baselineEngine]]);

/** Registro vuoto ma valido, se il file non c'è ancora. */
function emptyRegistry() {
    return {
        updatedAt: null,
        anchor: { id: BASELINE_ID, rating: 1500 },
        engines: [],
        matches: [],
    };
}

export function loadRegistry({ force = false } = {}) {
    if (force) registryPromise = null;
    registryPromise ??= fetch(REGISTRY_URL, { cache: 'no-cache' })
        .then((res) => {
            if (!res.ok) throw new Error(`registro non disponibile (HTTP ${res.status})`);
            return res.json();
        })
        .catch((err) => {
            console.warn('[arena] registro non caricato:', err.message);
            return emptyRegistry();
        });
    return registryPromise;
}

// In Filo i moduli arrivano senza Vite: un motore è un file sotto engines/, e il registro non ne nomina altri.
const MOTORE = /^engines\/[\w-]+\/v\d+\/engine\.js$/;
const ENGINE_LOADERS = new Proxy({}, {
    get: (_, chiave) => {
        const modulo = String(chiave).replace(/^\.\.\//, '');
        return MOTORE.test(modulo) ? () => import(new URL(`../${modulo}`, import.meta.url).href) : undefined;
    },
});

/** Carica il modulo di un motore, con cache. */
export async function loadEngine(entry) {
    if (engineCache.has(entry.id)) return engineCache.get(entry.id);

    const loader = ENGINE_LOADERS[`../${entry.module}`];
    if (!loader) throw new Error(`motore ${entry.id} non presente nella build`);
    const module = await loader();
    const engine = module.default;
    if (!engine || typeof engine.chooseMove !== 'function' || typeof engine.choosePlacement !== 'function')
        throw new Error(`il motore ${entry.id} non rispetta il contratto`);

    engineCache.set(entry.id, engine);
    return engine;
}

/**
 * Carica un motore dal suo id ('opus/v018', '_baseline/v000'), senza passare
 * dal registro: serve a riprendere una partita salvata o a giocare la rivincita.
 */
export async function loadEngineById(id) {
    if (typeof id !== 'string' || !/^[\w-]+\/v\d+$/.test(id))
        throw new Error(`id del motore non valido: ${id}`);
    if (engineCache.has(id)) return engineCache.get(id);
    return loadEngine({ id, module: `engines/${id}/engine.js` });
}

/** Chiave (sessionStorage) del motore per la rivincita: la scrive ui.js, la legge main.js. */
export const REMATCH_ENGINE_KEY = 'artropodiScacchistici_rematch_engine';

/**
 * Motori sfidabili, dal più debole al più forte. I checkpoint intermedi
 * (listed: false) esistono solo per la curva di crescita: qui si mostrano
 * l'ultima versione di ogni modello e i riferimenti.
 */
export function byStrength(registry) {
    return [...(registry.engines ?? [])]
        .filter((e) => e.listed !== false && e.module)
        .sort((a, b) => (a.elo ?? 0) - (b.elo ?? 0));
}

/** Raggruppa le versioni per modello, in ordine di episodio: la curva di crescita. */
export function curvesByModel(registry) {
    const curves = new Map();
    for (const e of registry.engines ?? []) {
        if (!curves.has(e.model)) curves.set(e.model, []);
        curves.get(e.model).push(e);
    }
    for (const list of curves.values()) list.sort((a, b) => (a.episode ?? 0) - (b.episode ?? 0));
    return curves;
}

/** Etichetta di difficoltà a partire dall'ELO, per la pagina di sfida. */
export function difficultyLabel(elo) {
    if (elo < 1200) return 'Principiante';
    if (elo < 1400) return 'Facile';
    if (elo < 1600) return 'Media';
    if (elo < 1800) return 'Difficile';
    return 'Estrema';
}

export { BASELINE_ID };
