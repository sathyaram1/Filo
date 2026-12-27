// Il volume e l'uscita di una scheda sola (#2406): Electron non li ha, quindi si regolano i lettori della pagina dal mondo
// di Filo, in ogni frame http(s). Cosa ha scelto l'utente lo tiene il main (services/audioSchede.js).
// Prove: tests/unit/audioSchede.test.mjs e tests/volume-scheda.spec.mjs.
'use strict';

// Un cambio di volume è dell'utente se arriva subito dopo un suo gesto; su un comando del volume c'è più tempo, per i siti
// che lo muovono con un'animazione.
const GESTO_MS = 150;
const GESTO_VOLUME_MS = 1000;
// Una dissolvenza si giudica quando è finita, dall'ultimo cambio.
const QUIETE_MS = 250;
// Un sito che rimette il suo volume a ogni giro non diventa una gara: dopo questi tentativi si lascia com'è, e il main lo
// sa. Il ritocco a quiete ha i suoi: una dissolvenza in salita consuma gli altri prima di arrivare in fondo.
const RITOCCHI_MAX = 8;
const RITOCCHI_QUIETE_MAX = 3;
const RITOCCHI_MS = 10000;
const UGUALI = 0.006;
const TREMOLIO_PX = 5;

// Il nome con cui Chromium elenca un'uscita contro quello del sistema: può aggiungere «(1234:abcd)» dell'USB o «(Bluetooth)».
const piega = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
function trovaUscita(dispositivi, nome) {
  const n = piega(nome);
  if (!n) return null;
  const uscite = (dispositivi || []).filter((d) => d && d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
  return uscite.find((d) => piega(d.label) === n)
    || uscite.find((d) => piega(d.label).startsWith(`${n} (`)) || null;
}

const PAROLE_VOLUME = /volume|(^|[^a-z])(un)?mute|muto|audio on|audio off/i;
const attributo = (n, a) => (typeof n.getAttribute === 'function' && n.getAttribute(a)) || '';
// Il gesto è su un comando del volume, o almeno su qualcosa che si regola tirandolo?
function doveCade(e) {
  const via = (typeof e.composedPath === 'function' ? e.composedPath() : []).slice(0, 3);
  return {
    volume: via.some((n) => PAROLE_VOLUME.test(['aria-label', 'title', 'class', 'id', 'name'].map((a) => attributo(n, a)).join(' '))),
    leva: via.some((n) => attributo(n, 'type') === 'range' || attributo(n, 'role') === 'slider'),
  };
}

function installa({ ipcRenderer, window: w, evento = null, ora = Date.now }) {
  const lettori = new Set();
  const seguiti = new WeakSet();
  const partito = new WeakMap();
  const ritocchi = new WeakMap();
  const cambi = new WeakMap();
  let scelta = { volume: null, uscita: null };
  let nota = { nome: null, id: null };
  let gesto = { t: 0, da: 0, volume: false, leva: false };
  let premuto = 0;

  const vivi = () => {
    const out = [];
    for (const r of lettori) { const el = r.deref(); if (el) out.push(el); else lettori.delete(r); }
    return out;
  };
  const diverso = (el) => scelta.volume !== null && Math.abs(el.volume - scelta.volume) >= UGUALI;
  // Il gesto che fa partire il lettore viene prima della partenza: lì il volume lo rimette il sito, non l'utente.
  const daUtente = (el) => gesto.da > (partito.get(el) || 0)
    && (!!premuto || ora() - gesto.t <= (gesto.volume ? GESTO_VOLUME_MS : GESTO_MS));

  function applica(el, tipo = 'subito') {
    if (!diverso(el)) return;
    const r = ritocchi.get(el);
    const giro = r && ora() - r.da < RITOCCHI_MS ? r : { da: ora(), subito: 0, quiete: 0 };
    giro[tipo] += 1;
    ritocchi.set(el, giro);
    if (giro[tipo] <= (tipo === 'subito' ? RITOCCHI_MAX : RITOCCHI_QUIETE_MAX)) { try { el.volume = scelta.volume; } catch (_) {} }
  }

  // Quello che si sente: il lettore in corsa, o l'ultimo seguito.
  function racconta(extra = {}) {
    const tutti = vivi();
    const el = tutti.filter((x) => !x.paused).pop() || tutti[tutti.length - 1];
    if (!el) return Promise.resolve(null);
    return ipcRenderer.invoke('filo:volume-lettore', { volume: el.volume, ...extra }).catch(() => null);
  }

  // I nomi delle uscite un sito non li legge mai: il main li lascia vedere solo per il tempo di questo spostamento
  // (anche setSinkId vuole il permesso ancora aperto), e intanto le letture della pagina aspettano (nomi-uscite.js).
  async function sposta(els) {
    if (!els.length) return { ok: false };
    if (!scelta.uscita) {
      for (const el of els) if (el.sinkId) await el.setSinkId('');
      return { ok: true };
    }
    // Un lettore che riparte dov'era non riapre niente: le ripartenze le decide il sito.
    if (nota.nome === scelta.uscita && els.every((el) => el.sinkId === nota.id)) return { ok: true };
    const nome = scelta.uscita;
    if (!await ipcRenderer.invoke('filo:volume-uscite', { apri: true })) return { ok: false };
    let fatti = 0;
    try {
      const d = trovaUscita(await w.navigator.mediaDevices.enumerateDevices(), nome);
      for (const el of d ? els : []) { try { await el.setSinkId(d.deviceId); fatti += 1; } catch (_) {} }
      if (fatti) nota = { nome, id: d.deviceId };
    } finally { ipcRenderer.invoke('filo:volume-uscite', { apri: false }).catch(() => {}); }
    return { ok: fatti > 0 };
  }

  function segui(el) {
    if (!el || typeof el.volume !== 'number' || typeof el.play !== 'function') return;
    partito.set(el, ora());
    if (!seguiti.has(el)) {
      seguiti.add(el);
      lettori.add(new WeakRef(el));
      el.addEventListener('volumechange', () => cambiato(el));
      el.addEventListener('loadstart', () => { partito.set(el, ora()); });
    }
    applica(el);
    racconta().then((s) => {
      if (!s) return;
      const nuova = s.uscita !== scelta.uscita;
      scelta = { volume: typeof s.volume === 'number' ? s.volume : null, uscita: s.uscita || null };
      applica(el);
      if (scelta.uscita || nuova) sposta([el]).catch(() => {});
    });
  }

  function cambiato(el) {
    const c = cambi.get(el) || {};
    if (c.timer) w.clearTimeout(c.timer);
    const utente = diverso(el) && daUtente(el);
    // In pausa una dissolvenza può essere appena finita: lì vale solo chi ha mosso il volume, e uno zero solo se tirato.
    cambi.set(el, { utente, inPausa: utente && (gesto.leva || (gesto.volume && el.volume > 0)), timer: w.setTimeout(() => finito(el), QUIETE_MS) });
    // Sotto il volume scelto è una dissolvenza, e si lascia fare; sopra si sentirebbe più forte di quanto l'utente vuole.
    if (diverso(el) && !utente && el.volume > scelta.volume) applica(el);
  }
  // Un lettore che si ferma sfumando arriva qui a zero e in pausa: non è una scelta dell'utente, e non è il suo volume.
  function finito(el) {
    const c = cambi.get(el) || {};
    cambi.delete(el);
    if (diverso(el) && c.utente && (c.inPausa || !el.paused)) {
      scelta.volume = el.volume;
      racconta({ scelto: true });
      return;
    }
    if (el.paused) return;
    applica(el, 'quiete');
    racconta();
  }

  const opz = { capture: true, passive: true };
  const segna = (e, altro) => { if (e.isTrusted) gesto = { t: ora(), da: ora(), x: e.clientX, y: e.clientY, ...doveCade(e), ...altro }; };
  w.addEventListener('play', (e) => segui(e.target), opz);
  w.addEventListener('playing', (e) => { if (!seguiti.has(e.target)) segui(e.target); }, opz);
  // Fuori dal documento o dentro un componente il «play» non arriva a window: lo dice la sonda (media-staccati.js).
  if (evento) w.addEventListener(evento, (e) => segui(e.relatedTarget), true);
  w.addEventListener('pointerdown', (e) => { segna(e); if (e.isTrusted) premuto = ora(); }, opz);
  // Tirando una leva il puntatore ne esce: vale dove è stata presa. Un clic che trema di qualche punto non tira niente.
  w.addEventListener('pointermove', (e) => {
    if (!premuto || !e.isTrusted) return;
    if (!gesto.leva && Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) < TREMOLIO_PX) return;
    gesto = { ...gesto, t: ora(), da: ora(), leva: true };
  }, opz);
  for (const t of ['pointerup', 'pointercancel']) {
    w.addEventListener(t, (e) => { if (e.isTrusted && premuto) gesto = { ...gesto, t: ora() }; premuto = 0; }, opz);
  }
  w.addEventListener('keydown', (e) => segna(e, /^Arrow/.test(e.key || '') ? { leva: true } : /^m$/i.test(e.key || '') ? { volume: true } : {}), opz);
  w.addEventListener('wheel', (e) => segna(e, { leva: true }), opz);

  ipcRenderer.on('filo:volume-scheda', async (_e, d) => {
    const m = d && typeof d === 'object' ? d : {};
    const els = vivi();
    let ok = els.length > 0;
    if ('volume' in m) {
      scelta.volume = typeof m.volume === 'number' ? m.volume : null;
      for (const el of els) { ritocchi.delete(el); cambi.set(el, { ...cambi.get(el), utente: false }); applica(el); }
    }
    if ('uscita' in m) {
      const prima = scelta.uscita;
      scelta.uscita = m.uscita || null;
      try { ok = (await sposta(els)).ok; } catch (_) { ok = false; }
      if (!ok) scelta.uscita = prima;
    }
    ipcRenderer.send('filo:volume-fatto', { id: m.id, lettori: els.length, ok });
  });
}

module.exports = { installa, trovaUscita };
