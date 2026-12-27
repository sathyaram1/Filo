// Come si legge un indirizzo IPv6: i suoi otto gruppi, l'IPv4 che porta dentro, la rete a cui appartiene. Un'altra
// lettura per stringhe non si scrive: `new URL()` riscrive «::ffff:127.0.0.1» in esadecimale (#1528). Se un indirizzo è
// di casa lo decide chi chiama. Prove: tests/unit/safeFetch.test.mjs, tests/unit/urlNav.test.mjs.

(function (global) {
  'use strict';

  const OTTETTI = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
  function gruppiDaIpv4(s) {
    const m = OTTETTI.exec(s);
    const o = m ? m.slice(1).map(Number) : null;
    return o && o.every((n) => n <= 255) ? [(o[0] << 8) | o[1], (o[2] << 8) | o[3]] : null;
  }

  // Gli otto gruppi come numeri, da ogni grafia (quadre, zona «%eth0», «::», ultimi due coi punti); null se non è un IPv6.
  function gruppiIpv6(ip) {
    const s = String(ip == null ? '' : ip).toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
    if (!s.includes(':')) return null;
    const meta = s.split('::');
    if (meta.length > 2) return null;
    const lato = (t, ultimo) => {
      const out = [];
      const pezzi = t ? t.split(':') : [];
      for (const [i, x] of pezzi.entries()) {
        const v4 = ultimo && i === pezzi.length - 1 && x.includes('.') ? gruppiDaIpv4(x) : null;
        if (v4) out.push(...v4);
        else if (/^[0-9a-f]{1,4}$/.test(x)) out.push(parseInt(x, 16));
        else return null;
      }
      return out;
    };
    const sinistra = lato(meta[0], meta.length === 1);
    const destra = meta.length === 2 ? lato(meta[1], true) : [];
    if (!sinistra || !destra) return null;
    const vuoti = 8 - sinistra.length - destra.length;
    if (meta.length === 1 ? vuoti !== 0 : vuoti < 1) return null;
    return [...sinistra, ...Array(vuoti).fill(0), ...destra];
  }

  const comeIpv4 = (a, b) => [a >> 8, a & 255, b >> 8, b & 255].join('.');

  // L'IPv4 dentro un IPv6, con la forma che lo porta, o null. NAT64 è come una rete solo IPv6 raggiunge ogni sito IPv4:
  // il prefisso da solo non dice niente, conta quell'IPv4.
  function ipv4Dentro(gruppi) {
    const g = Array.isArray(gruppi) ? gruppi : gruppiIpv6(gruppi);
    if (!g) return null;
    const zeri = (n) => g.slice(0, n).every((x) => x === 0);
    const fine = comeIpv4(g[6], g[7]);
    if (zeri(5) && g[5] === 0xffff) return { ip: fine, forma: 'mappato' };
    if (zeri(6) && (g[6] !== 0 || g[7] > 1)) return { ip: fine, forma: 'compatibile' };
    if (g[0] === 0x64 && g[1] === 0xff9b && ((g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) || g[2] === 1)) return { ip: fine, forma: 'nat64' };
    if (g[0] === 0x2002) return { ip: comeIpv4(g[1], g[2]), forma: '6to4' };
    return null;
  }

  // La rete riservata di un IPv6 intero, '' se è un indirizzo di internet (o porta un IPv4, che si giudica da sé).
  function reteIpv6(gruppi) {
    const g = Array.isArray(gruppi) ? gruppi : gruppiIpv6(gruppi);
    if (!g) return '';
    if (g.slice(0, 7).every((x) => x === 0) && g[7] <= 1) return g[7] ? 'loopback' : 'nessuno';
    if ((g[0] & 0xffc0) === 0xfe80) return 'collegamento';
    if ((g[0] & 0xffc0) === 0xfec0 || (g[0] & 0xfe00) === 0xfc00) return 'privata';
    return (g[0] & 0xff00) === 0xff00 ? 'multicast' : '';
  }

  global.SN_INDIRIZZI_IP = { gruppiIpv6, ipv4Dentro, reteIpv6 };
})(typeof globalThis !== 'undefined' ? globalThis : self);
