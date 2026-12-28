// La rete finta di chi chiede per conto di una pagina (perContoDellaScheda.js), per le unit: ogni passo lo dà la `fetch`
// della sessione finta, i rimandi una mappa, i nomi un DNS finto (`nomi`, pubblici se non ci sono).

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export function passiFinti() {
  const rimandi = new Map();
  const nomi = new Map();
  const passi = [];
  require('node:dns').promises.lookup = async (h) => [].concat(nomi.get(h) || '93.184.216.34')
    .map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  require('../../src/main/services/perContoDellaScheda.js')._dip.richiesta = async (ses, url, opz) => {
    passi.push({ url, credenziali: opz.credenziali, iniziatore: opz.iniziatore });
    if (rimandi.has(url)) return { rimando: rimandi.get(url) };
    return { risposta: await ses.fetch(url, { credentials: opz.credenziali, signal: opz.signal }) };
  };
  return { rimandi, nomi, passi };
}
