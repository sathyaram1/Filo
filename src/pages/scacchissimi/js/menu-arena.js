/**
 * Le due pagine dell'arena:
 *  - "Sfida le AI"  : scegli un motore come avversario, ordinato per forza
 *  - "Benchmark"    : classifica ELO e curve di crescita per modello
 */

import { WHITE } from './constants.js';
import { engineFamilies, familiesLabel } from './families.js';
import {
    loadRegistry, loadEngine, byStrength, curvesByModel, difficultyLabel,
} from './engine-registry.js';

const show = (id) => { const el = document.getElementById(id); if (el) el.style.display = 'flex'; };
const hide = (id) => { const el = document.getElementById(id); if (el) el.style.display = 'none'; };

// Ogni apertura (e ogni "Indietro") invalida le richieste ancora in volo:
// un registro o un motore che arriva tardi non deve riempire due volte la
// lista, né far partire una partita da una pagina che è già stata chiusa.
const requests = { list: 0, engine: 0, results: 0 };

function backToMain(menuId) {
    requests.list++;
    requests.engine++;
    requests.results++;
    hide(menuId);
    show('main-menu');
}

const isShown = (id) => {
    const el = document.getElementById(id);
    return !!el && el.style.display !== 'none';
};

// ── Pagina 1: sfida le AI ────────────────────────────────────────────────────

async function renderChallengeList() {
    const grid = document.getElementById('arena-menu__grid');
    const status = document.getElementById('arena-menu__status');
    if (!grid) return;

    const request = ++requests.list;
    requests.engine++;
    grid.replaceChildren();
    status.textContent = 'Caricamento avversari…';

    const registry = await loadRegistry({ force: true });
    if (request !== requests.list) return; // nel frattempo la pagina è stata chiusa o riaperta
    const engines = byStrength(registry);

    grid.replaceChildren();
    if (engines.length === 0) {
        status.textContent = "Nessun avversario registrato. Fai girare l'arena per popolare il registro.";
        return;
    }
    status.textContent = `${engines.length} avversari disponibili — ordinati dal più debole al più forte.`;

    for (const entry of engines) {
        const button = document.createElement('button');
        button.className = 'arena-menu__option';
        button.innerHTML = `
            <span class="arena-menu__name">${entry.modelLabel ?? entry.model}</span>
            <span class="arena-menu__version">v${entry.version} · ${entry.name ?? ''}</span>
            <span class="arena-menu__elo">${entry.elo ?? '—'} ELO</span>
            <span class="arena-menu__difficulty">${difficultyLabel(entry.elo ?? 0)}</span>
            <span class="arena-menu__families">fazioni: ${familiesLabel(engineFamilies({ id: entry.id }))}</span>
        `;
        button.addEventListener('click', () => startEngineGame(entry, button));
        grid.appendChild(button);
    }
}

async function startEngineGame(entry, button) {
    const status = document.getElementById('arena-menu__status');
    const request = ++requests.engine;
    button.disabled = true;
    status.textContent = `Caricamento di ${entry.id}…`;

    let engine;
    try {
        engine = await loadEngine(entry);
    } catch (err) {
        if (request === requests.engine) status.textContent = `Impossibile caricare ${entry.id}: ${err.message}`;
        button.disabled = false;
        return;
    }
    button.disabled = false;
    // Indietro (o un altro avversario scelto) mentre il motore arrivava
    if (request !== requests.engine || !isShown('arena-menu')) return;

    hide('arena-menu');
    const isMobile = window.innerWidth <= 768;
    document.querySelector('.mobile-layout').style.display = isMobile ? 'flex' : 'none';
    document.querySelector('.container').style.display = isMobile ? 'none' : 'block';
    document.getElementById('back-to-menu-btn').style.display = 'inline-block';

    const started = await window.startGame('AI', null, WHITE, null, null, engine);
    if (started === false) {
        // l'errore l'ha già mostrato startGame: si torna alla scelta dell'avversario
        window.showHomeAfterFailedStart?.();
        hide('main-menu');
        show('arena-menu');
        status.textContent = `Impossibile avviare la partita contro ${entry.id}.`;
    }
}

// ── Pagina 2: risultati del benchmark ────────────────────────────────────────

const PALETTE = ['#4c9be8', '#e8834c', '#5fbf7f', '#c471d6', '#e0c04a', '#d95f6f'];

async function renderResults() {
    const request = ++requests.results;
    const registry = await loadRegistry({ force: true });
    if (request !== requests.results || !isShown('results-menu')) return;
    renderLeaderboard(registry);
    renderCurves(registry);

    const meta = document.getElementById('results-menu__meta');
    if (meta) {
        meta.textContent = registry.updatedAt
            ? `Ultimo aggiornamento: ${new Date(registry.updatedAt).toLocaleString('it-IT')}`
            : 'Il registro non è ancora stato popolato da una sessione di arena.';
    }
}

function renderLeaderboard(registry) {
    const body = document.getElementById('results-leaderboard');
    if (!body) return;

    const engines = [...(registry.engines ?? [])]
        .filter((e) => e.listed !== false)
        .sort((a, b) => (b.elo ?? 0) - (a.elo ?? 0));
    if (engines.length === 0) {
        body.innerHTML = '<tr><td colspan="5">Nessun motore registrato.</td></tr>';
        return;
    }

    body.innerHTML = engines.map((e, i) => `
        <tr${e.model === '_baseline' ? ' class="results-table__anchor"' : ''}>
            <td>${i + 1}</td>
            <td>${e.modelLabel ?? e.model}</td>
            <td>v${e.version}</td>
            <td><strong>${e.elo ?? '—'}</strong></td>
            <td>${e.cumulative?.costUsd ? `$${e.cumulative.costUsd.toFixed(2)}` : '—'}</td>
        </tr>
    `).join('');
}

/**
 * Curve di crescita: ELO in funzione dell'asse scelto.
 * Si registrano tutti gli assi (episodi, token, costo, ore) e si sceglie al
 * momento del disegno: "chi migliora per episodio" e "chi migliora per dollaro"
 * sono due classifiche diverse, entrambe legittime.
 */
function renderCurves(registry) {
    const host = document.getElementById('results-chart');
    if (!host) return;

    const axis = document.getElementById('results-axis')?.value ?? 'episode';
    const curves = curvesByModel(registry);
    // La baseline è un'ancora fissa, non una curva di crescita.
    curves.delete('_baseline');

    const series = [...curves.entries()]
        .map(([model, versions]) => ({
            model,
            label: versions[0]?.modelLabel ?? model,
            points: versions.map((v) => ({ x: axisValue(v, axis), y: v.elo ?? 0 })),
        }))
        .filter((s) => s.points.length > 0);

    if (series.length === 0) {
        host.innerHTML = '<p class="results-menu__empty">Nessuna curva ancora disponibile: serve almeno un modello con una versione promossa.</p>';
        return;
    }

    host.innerHTML = buildChart(series, axisLabel(axis));
}

function axisValue(entry, axis) {
    const c = entry.cumulative ?? {};
    if (axis === 'tokens') return (c.tokensIn ?? 0) + (c.tokensOut ?? 0);
    if (axis === 'cost') return c.costUsd ?? 0;
    if (axis === 'hours') return c.agentHours ?? 0;
    return entry.episode ?? 0;
}

function axisLabel(axis) {
    return {
        episode: 'episodi',
        tokens: 'token cumulativi',
        cost: 'costo cumulativo (listino, $)',
        hours: "ore dall'inizio del giorno di gara",
    }[axis] ?? 'episodi';
}

/** Grafico a linee in SVG inline: nessuna libreria, nessuna richiesta esterna. */
function buildChart(series, xLabel) {
    const W = 720, H = 340, PAD = { top: 20, right: 20, bottom: 46, left: 56 };
    const all = series.flatMap((s) => s.points);
    const maxX = Math.max(1, ...all.map((p) => p.x));
    const minY = Math.min(1400, ...all.map((p) => p.y));
    const maxY = Math.max(1600, ...all.map((p) => p.y));

    const sx = (x) => PAD.left + (x / maxX) * (W - PAD.left - PAD.right);
    const sy = (y) => H - PAD.bottom - ((y - minY) / (maxY - minY || 1)) * (H - PAD.top - PAD.bottom);

    const yTicks = 5;
    const gridLines = Array.from({ length: yTicks + 1 }, (_, i) => {
        const value = minY + ((maxY - minY) * i) / yTicks;
        const y = sy(value);
        return `<line x1="${PAD.left}" y1="${y}" x2="${W - PAD.right}" y2="${y}" class="chart__grid"/>
                <text x="${PAD.left - 8}" y="${y + 4}" class="chart__tick" text-anchor="end">${Math.round(value)}</text>`;
    }).join('');

    const paths = series.map((s, i) => {
        const colour = PALETTE[i % PALETTE.length];
        // A gradini: l'ELO resta quello dell'ultimo checkpoint finche' non
        // arriva il successivo, cosi' ogni salto si vede come uno scalino.
        const d = s.points.map((p, j) => {
            const X = sx(p.x).toFixed(1);
            const Y = sy(p.y).toFixed(1);
            if (j === 0) return `M${X},${Y}`;
            const prevY = sy(s.points[j - 1].y).toFixed(1);
            return `L${X},${prevY} L${X},${Y}`;
        }).join(' ');
        const dots = s.points.map((p) => `<circle cx="${sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="3.5" fill="${colour}"/>`).join('');
        return `<path d="${d}" fill="none" stroke="${colour}" stroke-width="2.5" stroke-linejoin="round"/>${dots}`;
    }).join('');

    // Riferimento visivo: la baseline, ancorata a 1500.
    const anchorY = sy(1500);
    const anchorLine = anchorY > PAD.top && anchorY < H - PAD.bottom
        ? `<line x1="${PAD.left}" y1="${anchorY}" x2="${W - PAD.right}" y2="${anchorY}" class="chart__anchor"/>
           <text x="${W - PAD.right}" y="${anchorY - 6}" class="chart__tick" text-anchor="end">baseline 1500</text>`
        : '';

    const legend = series.map((s, i) => `
        <span class="chart__legend-item">
            <span class="chart__swatch" style="background:${PALETTE[i % PALETTE.length]}"></span>${s.label}
        </span>`).join('');

    return `
        <svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Curve di crescita ELO per modello">
            ${gridLines}
            ${anchorLine}
            <line x1="${PAD.left}" y1="${H - PAD.bottom}" x2="${W - PAD.right}" y2="${H - PAD.bottom}" class="chart__axis"/>
            <line x1="${PAD.left}" y1="${PAD.top}" x2="${PAD.left}" y2="${H - PAD.bottom}" class="chart__axis"/>
            ${paths}
            <text x="${(W + PAD.left) / 2}" y="${H - 10}" class="chart__label" text-anchor="middle">${xLabel}</text>
        </svg>
        <div class="chart__legend">${legend}</div>`;
}

// ── Wiring ───────────────────────────────────────────────────────────────────

export function initializeArenaMenus() {
    document.getElementById('arena-back-btn')?.addEventListener('click', () => backToMain('arena-menu'));
    document.getElementById('results-back-btn')?.addEventListener('click', () => backToMain('results-menu'));
    document.getElementById('results-axis')?.addEventListener('change', () => renderResults());

    document.getElementById('arena-challenge-btn')?.addEventListener('click', () => {
        hide('main-menu');
        show('arena-menu');
        renderChallengeList();
    });

    document.getElementById('results-btn')?.addEventListener('click', () => {
        hide('main-menu');
        show('results-menu');
        renderResults();
    });
}
