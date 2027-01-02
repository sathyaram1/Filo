// Usa e getta: su Linux, da root, le priorità si possono alzare davvero. La parte di Windows si accende lo stesso.
const Module = require('node:module');
const vero = Module._load;
Module._load = function carica(richiesta, ...resto) {
  const m = vero.call(this, richiesta, ...resto);
  if (/precedenza$/.test(richiesta) && m && m.installa && !m.__shim) {
    m.__shim = true;
    const installa = m.installa;
    m.installa = (e) => {
      const p = Object.getOwnPropertyDescriptor(process, 'platform');
      Object.defineProperty(process, 'platform', { ...p, value: 'win32' });
      try { installa(e); } finally { Object.defineProperty(process, 'platform', p); }
    };
  }
  return m;
};
