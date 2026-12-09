/* =========================================================================
 *  sound.js  –  Suoni della partita
 *
 *  Tutti sintetizzati al momento con la Web Audio API: niente file audio.
 *  Due tavolozze, una per tema: matita e carta sul Quaderno, gesso e
 *  ardesia sulla Lavagna. Ogni suono varia un poco a ogni riproduzione,
 *  così cento mosse di fila non suonano come una macchinetta.
 *
 *  Uso:  play('move')   eventi: select move capture erase place ability
 *                              error check turn victory defeat
 *  L'audio nasce al primo gesto dell'utente (regola del browser).
 * ======================================================================= */

import { isChalk } from './ink.js';

let ctx = null;
let out = null;
let noiseBuffer = null;
let volume = 0.5;
let enabled = true;
const lastPlayed = new Map();

const rnd = (a, b) => a + Math.random() * (b - a);
const curve = v => 1.5 * v * v; // il cursore è lineare, l'orecchio no
const midi = n => 440 * Math.pow(2, (n - 69) / 12);

function getCtx() {
    if (ctx) {
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        return ctx;
    }
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    ctx = new AC();
    // compressore dolce in uscita: suoni sovrapposti non gracchiano
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.15;
    out = ctx.createGain();
    out.gain.value = curve(volume);
    out.connect(comp);
    comp.connect(ctx.destination);
    noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.5), ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return ctx;
}

// ── Mattoncini ───────────────────────────────────────────────────────────

function env(param, t, peak, attack, decay) {
    param.setValueAtTime(0.0001, t);
    param.linearRampToValueAtTime(peak, t + attack);
    param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

/** Rumore filtrato. o: { dur, gain, type, freq, freqEnd, q, attack, curve } */
function noise(t, o) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.freq, t);
    if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, t + o.dur);
    f.Q.value = o.q ?? 1;
    const g = ctx.createGain();
    g.gain.value = 0;
    if (o.curve) g.gain.setValueCurveAtTime(Float32Array.from(o.curve, v => v * o.gain), t, o.dur);
    else env(g.gain, t, o.gain, o.attack ?? 0.002, o.dur);
    src.connect(f); f.connect(g); g.connect(out);
    src.start(t, Math.random() * Math.max(0, noiseBuffer.duration - o.dur - 0.1), o.dur + 0.06);
}

/** Oscillatore. o: { freq, freqEnd, glide, type, dur, gain, attack, lp } */
function tone(t, o) {
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.freq, t);
    if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, t + (o.glide ?? o.dur));
    const g = ctx.createGain();
    g.gain.value = 0;
    const attack = o.attack ?? 0.003;
    env(g.gain, t, o.gain, attack, o.dur);
    let node = osc;
    if (o.lp) {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = o.lp;
        osc.connect(f);
        node = f;
    }
    node.connect(g); g.connect(out);
    osc.start(t);
    osc.stop(t + attack + o.dur + 0.05);
}

/** Inviluppo granuloso (a gobba) per grafite, gesso e gomma. */
function grain(n, rough, skew = 0.5) {
    const c = new Float32Array(Math.max(4, n));
    for (let i = 0; i < c.length; i++) {
        const x = i / (c.length - 1);
        const hump = x < skew ? x / skew : (1 - x) / (1 - skew);
        c[i] = Math.pow(hump, 0.6) * (1 - rough + rough * Math.random());
    }
    c[0] = 0; c[c.length - 1] = 0;
    return c;
}

// ── Quaderno: matita e carta ─────────────────────────────────────────────

function pencilTap(t, p, v) {
    noise(t, { type: 'highpass', freq: 2600 * p, q: 0.7, dur: 0.012, gain: 0.22 * v, attack: 0.0008 });
    tone(t, { freq: 230 * p, freqEnd: 150 * p, dur: 0.045, gain: 0.2 * v, attack: 0.001 });
}
function scratch(t, dur, freq, gain) {
    const n = Math.round(dur * 520);
    noise(t, { freq, freqEnd: freq * 1.25, q: 1.3, dur, gain, curve: grain(n, 0.75, 0.35) });
    noise(t, { freq: freq * 0.3, q: 0.8, dur, gain: gain * 0.35, curve: grain(n, 0.6, 0.35) });
}
function crumple(t, count, span, gain) {
    for (let i = 0; i < count; i++) {
        noise(t + Math.random() * span, { freq: rnd(1400, 5200), q: rnd(2, 5), dur: rnd(0.006, 0.02), gain: gain * rnd(0.5, 1), attack: 0.001 });
    }
}
function eraser(t, strokes, freqFrom, freqTo, len, gain) {
    for (let i = 0; i < strokes; i++) {
        const f = freqFrom + (freqTo - freqFrom) * (i / Math.max(1, strokes - 1));
        noise(t + i * (len + 0.012), { freq: f * (i % 2 ? 1.12 : 1), q: 1.6, dur: len, gain: gain * (i % 2 ? 0.8 : 1), curve: grain(Math.round(len * 300), 0.4, 0.5) });
    }
}
function pageFlip(t, dur, gain) {
    noise(t, { freq: 700, freqEnd: 3200, q: 0.9, dur, gain, curve: grain(Math.round(dur * 180), 0.5, 0.65) });
    noise(t + dur * 0.1, { type: 'highpass', freq: 5000, q: 0.7, dur: dur * 0.8, gain: gain * 0.3, curve: grain(Math.round(dur * 120), 0.8, 0.5) });
    noise(t + dur, { freq: 2400, q: 1, dur: 0.02, gain: gain * 0.8, attack: 0.001 });
}

const PAPER = {
    select(t, p, v) { pencilTap(t, p, v); },
    move(t, p, v) {
        const d = rnd(0.11, 0.15);
        scratch(t, d, 3300 * p, 0.2 * v);
        pencilTap(t + d - 0.004, p * 1.08, v * 0.55);
    },
    capture(t, p, v) {
        [3200, 2500, 3600].forEach((f, i) => scratch(t + i * 0.062, 0.055, f * p, 0.2 * v));
        crumple(t + 0.12, 6, 0.1, 0.13 * v);
    },
    erase(t, p, v) { eraser(t, 4, 820 * p, 640 * p, 0.06, 0.2 * v); },
    place(t, p, v) {
        tone(t, { freq: 150 * p, freqEnd: 92 * p, dur: 0.07, gain: 0.3 * v, attack: 0.001 });
        noise(t, { type: 'lowpass', freq: 1800, q: 0.7, dur: 0.05, gain: 0.16 * v, attack: 0.001 });
        noise(t, { type: 'highpass', freq: 3500 * p, dur: 0.008, gain: 0.12 * v, attack: 0.0005 });
    },
    ability(t, p, v) { pageFlip(t, 0.24 * p, 0.2 * v); },
    error(t, p, v) { eraser(t, 3, 700 * p, 620 * p, 0.045, 0.24 * v); },
    check(t, p, v) {
        pencilTap(t, p * 1.1, v * 0.8);
        pencilTap(t + 0.085, p * 1.1, v * 0.8);
        scratch(t + 0.16, 0.09, 4000 * p, 0.26 * v);
    },
    turn(t, p, v) {
        pencilTap(t, p, v * 0.8);
        pencilTap(t + 0.11, p * 0.93, v * 0.65);
    },
    victory(t, p, v) {
        [2800, 3400, 4200].forEach((f, i) => scratch(t + i * 0.13, 0.09, f * p, 0.17 * v));
        scratch(t + 0.42, 0.26, 3800 * p, 0.2 * v);
        [72, 76, 79, 84].forEach((n, i) => tone(t + 0.05 + i * 0.13, { freq: midi(n) * p, dur: i === 3 ? 0.7 : 0.25, gain: 0.07 * v, attack: 0.006 }));
    },
    defeat(t, p, v) {
        eraser(t, 4, 900 * p, 480 * p, 0.07, 0.2 * v);
        crumple(t + 0.36, 10, 0.3, 0.11 * v);
        [67, 63, 60].forEach((n, i) => tone(t + 0.1 + i * 0.24, { freq: midi(n) * p, dur: i === 2 ? 0.7 : 0.35, gain: 0.055 * v, attack: 0.01 }));
    },
};

// ── Lavagna: gesso sull'ardesia ──────────────────────────────────────────

function chalkTap(t, p, v) {
    noise(t, { type: 'highpass', freq: 3200 * p, q: 0.7, dur: 0.008, gain: 0.2 * v, attack: 0.0005 });
    noise(t, { freq: 1300 * p, q: 4, dur: 0.02, gain: 0.1 * v, attack: 0.0008 });
    tone(t, { freq: 170 * p, freqEnd: 115 * p, dur: 0.05, gain: 0.14 * v, attack: 0.001 });
}
function chalkStroke(t, dur, freq, gain) {
    const n = Math.round(dur * 700);
    noise(t, { freq, freqEnd: freq * 1.1, q: 0.9, dur, gain, curve: grain(n, 0.92, 0.3) });
    noise(t, { type: 'highpass', freq: 4500, q: 0.7, dur, gain: gain * 0.4, curve: grain(n, 0.95, 0.3) });
}
function squeak(t, f, dur, gain) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.linearRampToValueAtTime(f * 1.12, t + dur);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 38;
    const depth = ctx.createGain();
    depth.gain.value = f * 0.03;
    lfo.connect(depth); depth.connect(osc.frequency);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 2;
    const g = ctx.createGain();
    g.gain.value = 0;
    env(g.gain, t, gain, 0.02, dur);
    osc.connect(bp); bp.connect(g); g.connect(out);
    osc.start(t); lfo.start(t);
    osc.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
}
function chalkDust(t, count, span, gain) {
    for (let i = 0; i < count; i++) {
        noise(t + Math.random() * span, { type: 'lowpass', freq: rnd(600, 1600), q: 0.8, dur: rnd(0.01, 0.03), gain: gain * rnd(0.4, 1), attack: 0.002 });
    }
}
function felt(t, dur, gain) {
    noise(t, { type: 'lowpass', freq: 900, q: 0.6, dur, gain, curve: grain(Math.round(dur * 120), 0.3, 0.5) });
    noise(t, { freq: 350, q: 0.8, dur, gain: gain * 0.6, curve: grain(Math.round(dur * 120), 0.3, 0.5) });
}

const CHALK = {
    select(t, p, v) { chalkTap(t, p, v * 0.9); },
    move(t, p, v) {
        const d = rnd(0.1, 0.14);
        chalkStroke(t, d, 2100 * p, 0.16 * v);
        chalkTap(t + d - 0.004, p, v * 0.7);
    },
    capture(t, p, v) {
        chalkStroke(t, 0.05, 2500 * p, 0.2 * v);
        chalkStroke(t + 0.07, 0.05, 2200 * p, 0.2 * v);
        chalkTap(t + 0.13, p * 0.9, v);
        chalkDust(t + 0.15, 7, 0.12, 0.1 * v);
    },
    erase(t, p, v) { felt(t, 0.2, 0.22 * v); felt(t + 0.22, 0.18, 0.18 * v); },
    place(t, p, v) { chalkTap(t, p * 0.85, v * 1.1); chalkStroke(t + 0.01, 0.03, 2600 * p, 0.1 * v); },
    ability(t, p, v) { squeak(t, 2300 * p, 0.2, 0.045 * v); chalkStroke(t, 0.2, 2000 * p, 0.1 * v); },
    error(t, p, v) { felt(t, 0.07, 0.25 * v); felt(t + 0.1, 0.07, 0.2 * v); },
    check(t, p, v) {
        chalkTap(t, p * 1.1, v);
        chalkTap(t + 0.09, p * 1.1, v);
        squeak(t + 0.18, 2600 * p, 0.12, 0.04 * v);
    },
    turn(t, p, v) {
        chalkTap(t, p, v * 0.75);
        chalkTap(t + 0.12, p * 0.92, v * 0.6);
    },
    victory(t, p, v) {
        [0, 0.12, 0.24].forEach((dt, i) => chalkStroke(t + dt, 0.09, (1900 + i * 350) * p, 0.16 * v));
        chalkTap(t + 0.4, p * 1.2, v);
        squeak(t + 0.45, 2700 * p, 0.3, 0.035 * v);
        [72, 76, 79].forEach((n, i) => tone(t + 0.05 + i * 0.13, { freq: midi(n) * p, dur: 0.4, gain: 0.05 * v, attack: 0.006 }));
    },
    defeat(t, p, v) {
        felt(t, 0.35, 0.22 * v);
        felt(t + 0.4, 0.3, 0.16 * v);
        [67, 63, 60].forEach((n, i) => tone(t + 0.1 + i * 0.24, { freq: midi(n) * p, dur: i === 2 ? 0.7 : 0.35, gain: 0.05 * v, attack: 0.01 }));
    },
};

// ── API ──────────────────────────────────────────────────────────────────

/** Suona un evento con la tavolozza del tema attuale. */
export function play(name, { delay = 0 } = {}) {
    if (!enabled || volume <= 0) return;
    const palette = isChalk() ? CHALK : PAPER;
    const fn = palette[name];
    if (!fn) return;
    const c = getCtx();
    if (!c || c.state !== 'running') return;
    // Lo stesso evento due volte in 40 ms (due render dello stesso stato) suona una volta.
    const now = performance.now();
    if (now - (lastPlayed.get(name) || 0) < 40) return;
    lastPlayed.set(name, now);
    try {
        fn(c.currentTime + 0.01 + delay / 1000 + Math.random() * 0.008, rnd(0.965, 1.035), rnd(0.85, 1));
    } catch (err) {
        console.warn('[suoni] impossibile suonare', name, err);
    }
}

export function setVolume(v) {
    volume = Math.min(1, Math.max(0, Number(v) || 0));
    if (ctx && out) out.gain.setTargetAtTime(curve(volume), ctx.currentTime, 0.02);
}

export function setEnabled(on) {
    enabled = Boolean(on);
    if (!ctx) return;
    (enabled ? ctx.resume() : ctx.suspend()).catch(() => {});
}

/** Crea (o risveglia) l'audio al primo gesto dell'utente. */
export function installUnlock(target = window) {
    const unlock = () => {
        if (!enabled) return;
        getCtx();
        if (ctx?.state === 'running') {
            target.removeEventListener('pointerdown', unlock, true);
            target.removeEventListener('keydown', unlock, true);
        }
    };
    target.addEventListener('pointerdown', unlock, true);
    target.addEventListener('keydown', unlock, true);
}
