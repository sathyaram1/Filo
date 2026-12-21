// La sessione da cui esce un file rifatto («Riprova», «Ri-scarica») partito da una scheda aperta da un altro paese
// (#2301.1): quella della scheda finché il suo proxy vive, se no una sessione del paese salvato o della regola del sito.
// Mai la connessione vera al posto di un paese che non si può usare. Regole: tests/unit/uscitaRifacimento.test.mjs.

'use strict';

const ProxyTab = require('./proxyTab');

// Una per ambito e paese, senza 'persist:': i cookie della scheda di partenza non ci sono comunque più.
const nomeSessione = (scope, paese) => `proxy:rifai-${scope ? `${scope}-` : ''}${paese.country}-${paese.tier}`;

function creaSessione(nome, scope) {
  const { session } = require('electron');
  const crea = () => session.fromPartition(nome);
  return scope ? require('./sessioni').diIncognito(crea, scope) : crea();
}

// `ses`: la sessione dello scaricamento, o quella del suo ambito dopo un riavvio. Torna { ses, paese } o { rifiuto }.
async function sessionePerRifare({ ses = null, url = '', paese = null, scope = '', scelta = ProxyTab.sceltaUscita,
  crea = creaSessione } = {}) {
  let u;
  try { u = await scelta({ ses, url, paese }); } catch (_) { return { rifiuto: true }; }
  if (!u || u.rifiuto) return { rifiuto: true };
  if (!u.resolved) return { ses, paese: u.paese || null };
  const r = u.resolved;
  const p = { country: r.country, tier: r.tier };
  try {
    const nuova = crea(nomeSessione(scope, p), scope);
    await nuova.setProxy({ proxyRules: r.proxyRules, ...(r.bypassRules ? { proxyBypassRules: r.bypassRules } : {}) });
    await ProxyTab.registraRete(nomeSessione(scope, p), nuova, r);
    return { ses: nuova, paese: p };
  } catch (_) {
    return { rifiuto: true };
  }
}

module.exports = { sessionePerRifare, nomeSessione };
