// localStorage e sessionStorage di una pagina del computer: Electron li nega, e senza un programma che li usa si ferma
// alla prima riga. Qui sta l'oggetto che la pagina vede, i dati li tiene il main (src/main/services/memoriaPagineLocali.js).
'use strict';

// Gira nel mondo della pagina, prima dei suoi script: niente di fuori, oltre agli argomenti.
function nellaPagina(iniziali, manda, ascolta) {
  const TETTO = 5 * 1024 * 1024; // i caratteri di Chromium per un sito
  const P = Storage.prototype;
  const aree = {};
  const crea = (quale, nome) => {
    const voci = new Map(iniziali[quale]);
    let peso = 0;
    for (const [k, v] of voci) peso += k.length + v.length;
    const scrivi = (k, v) => {
      const prima = voci.get(k);
      peso += v === null ? -(k.length + prima.length) : v.length + (prima === undefined ? k.length : -prima.length);
      if (v === null) voci.delete(k); else voci.set(k, v);
    };
    const imposta = (chiave, valore) => {
      const k = String(chiave);
      const v = String(valore);
      const prima = voci.get(k);
      if (prima === v) return;
      const cresce = v.length + (prima === undefined ? k.length : -prima.length);
      if (cresce > 0 && peso + cresce > TETTO) {
        throw new DOMException(`Failed to execute 'setItem' on 'Storage': Setting the value of '${k}' exceeded the quota.`, 'QuotaExceededError');
      }
      scrivi(k, v);
      manda(quale, k, v);
    };
    const togli = (chiave) => {
      const k = String(chiave);
      if (!voci.has(k)) return;
      scrivi(k, null);
      manda(quale, k, null);
    };
    const svuota = () => { voci.clear(); peso = 0; };
    const metodi = {
      __proto__: null,
      getItem(k) { const v = voci.get(String(k)); return v === undefined ? null : v; },
      setItem(k, v) { imposta(k, v); },
      removeItem(k) { togli(k); },
      clear() { if (voci.size) { svuota(); manda(quale, null, null); } },
      key(i) { const k = [...voci.keys()][Number(i) >>> 0]; return k === undefined ? null : k; },
    };
    // `localStorage.nome`, `'nome' in localStorage`, `Object.keys(localStorage)` valgono quanto i metodi.
    const area = new Proxy(Object.create(P), {
      get: (_t, k) => {
        if (k === 'length') return voci.size;
        if (typeof k === 'string' && k in metodi) return metodi[k];
        return typeof k === 'string' && !(k in P) && voci.has(k) ? voci.get(k) : Reflect.get(Object.prototype, k) ?? (typeof k === 'symbol' || k === 'constructor' ? P[k] : undefined);
      },
      set: (_t, k, v) => { if (typeof k === 'string') imposta(k, v); return true; },
      has: (_t, k) => k in P || voci.has(k),
      deleteProperty: (_t, k) => { if (typeof k === 'string') togli(k); return true; },
      defineProperty: (_t, k, d) => { if (typeof k === 'string' && 'value' in d) imposta(k, d.value); return true; },
      ownKeys: () => [...voci.keys()],
      getOwnPropertyDescriptor: (_t, k) => (voci.has(k) ? { value: voci.get(k), writable: true, enumerable: true, configurable: true } : undefined),
    });
    aree[quale] = { area, voci, scrivi, svuota };
    Object.defineProperty(window, nome, { configurable: true, enumerable: true, get: () => area, set: undefined });
  };
  crea('locale', 'localStorage');
  crea('scheda', 'sessionStorage');

  ascolta((quale, k, v, url) => {
    const a = aree[quale];
    if (!a) return;
    const prima = k === null ? null : a.voci.get(k);
    if (k === null) a.svuota();
    else if (v !== null || prima !== undefined) a.scrivi(k, v);
    const e = new StorageEvent('storage', { key: k, oldValue: prima === undefined ? null : prima, newValue: v, url });
    // Il costruttore vuole uno Storage nativo.
    Object.defineProperty(e, 'storageArea', { value: a.area });
    window.dispatchEvent(e);
  });
}

function installa({ ipcRenderer, contextBridge }) {
  if (location.protocol !== 'file:') return;
  const iniziali = ipcRenderer.sendSync('filo:memoria-locale');
  if (!iniziali) return;
  const manda = (quale, k, v) => ipcRenderer.send('filo:memoria-locale-cambia', quale, k, v);
  const ascolta = (fn) => ipcRenderer.on('filo:memoria-locale-cambiata', (_e, quale, k, v, url) => fn(quale, k, v, url));
  contextBridge.executeInMainWorld({ func: nellaPagina, args: [iniziali, manda, ascolta] });
}

module.exports = { installa };
