// La sessione da cui esce un file rifatto («Riprova», «Ri-scarica») partito da una scheda aperta da un altro paese
// (#2301.1), sempre dal paese scritto sulla riga. Mai la connessione vera al posto di un paese che non si può usare.
// Regole: tests/unit/uscitaRifacimento.test.mjs.

'use strict';

const ProxyTab = require('./proxyTab');

// Una per scheda di partenza, ambito e paese: due schede con due accessi diversi non si mescolano i cookie.
function nomeSessione(scope, paese, partenza = '') {
  const da = String(partenza || '').replace(/^proxy:(rifai-)?/, '');
  return `proxy:rifai-${[scope, da, paese.country, paese.tier].filter(Boolean).join('-')}`;
}

async function copiaAccessi(da, a) {
  const { copiaCookie } = require('./cookies');
  for (const c of await da.cookies.get({})) await copiaCookie(c, a);
}

// Uno scaricamento partito da qui non ha una scheda, e senza scheda Chromium lascia cadere la domanda della password del
// fornitore. La si dà prima, con una richiesta che sa rispondere: l'indirizzo non esiste, nessun sito la riceve, e la
// sessione da lì in poi la ricorda. Un fornitore che non risponde lo dirà lo scaricamento.
const ATTESA_PASSWORD_MS = 5000;
async function presentaPassword(ses) {
  if (!ProxyTab.credenzialiDellaSessione(ses)) return;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ATTESA_PASSWORD_MS);
  try {
    const { risposta } = await require('./perContoDellaScheda').richiestaDiRete(ses, 'http://filo.invalid/', { signal: ac.signal });
    await risposta?.body?.cancel?.();
  } catch (_) {} finally { clearTimeout(t); }
}

// `ses`: la sessione dello scaricamento, o quella del suo ambito dopo un riavvio. Torna { ses, paese } o { rifiuto }.
// A scheda chiusa la sua sessione c'è ancora, con l'accesso fatto al sito: si riusa se usciva dal paese della riga; se
// nel frattempo è passata a un altro, una nuova prende i suoi cookie.
async function sessionePerRifare({ ses = null, url = '', paese = null, scope = '', scelta = ProxyTab.sceltaUscita,
  crea, copia = copiaAccessi, password = presentaPassword } = {}) {
  let u;
  try { u = await scelta({ ses, url, paese }); } catch (_) { return { rifiuto: true }; }
  if (!u || u.rifiuto) return { rifiuto: true };
  if (!u.resolved) {
    if (u.voce) await password(ses);
    return { ses, paese: u.paese || null };
  }
  const p = { country: u.resolved.country, tier: u.resolved.tier };
  const prima = ProxyTab.ultimaUscitaDi(ses);
  try {
    if (prima && ProxyTab.stessoPaese(prima.paese, p)) {
      await ProxyTab.instrada(prima.partition, u.resolved, { crea: () => ses });
      await password(ses);
      return { ses, paese: p };
    }
    const nome = nomeSessione(scope, p, prima ? prima.partition : '');
    const nuova = await ProxyTab.instrada(nome, u.resolved, { scope, ...(crea ? { crea } : {}) });
    if (prima) { try { await copia(ses, nuova); } catch (_) {} }
    await password(nuova);
    return { ses: nuova, paese: p };
  } catch (_) {
    return { rifiuto: true };
  }
}

module.exports = { sessionePerRifare, nomeSessione };
