// «Più veloce» coi tempi misurati qui (#1371): mette in una richiesta l'ordine degli host che SN_ORDINE_HOST ricava
// dalla cronologia AI. Non ferma mai una chiamata: se manca qualcosa resta `sort: throughput`.

(function (global) {
  'use strict';

  // Quante richieste sono partite per modello, da quando Filo è acceso: decide quando assaggiare un altro host.
  const partite = new Map();

  const O = () => global.SN_ORDINE_HOST;
  const router = () => global.SN_PROVIDER_OPENROUTER;

  // Con la chiave propria la lista di esclusione può essere più corta. Quale chiave paga si sa solo all'invio, e lì
  // `providerBlock` rifà il taglio con la lista giusta: qui passa chi è ammesso almeno per una.
  function ammessoPer(model, routing, noti) {
    const C = global.SN_CONST;
    const r = routing || {};
    const esclusi = Array.isArray(r.ownKeyIgnore) ? r.ownKeyIgnore : r.ignore;
    return (nome) => {
      const host = noti ? hostDi(nome, noti) : { name: nome };
      return !!host && !C.hostPolicyViolation(host, model, esclusi);
    };
  }

  function hostDi(nome, noti) {
    const N = global.SN_CONST.normalizeProviderName;
    return noti.find((h) => N(h.name) === N(nome) && h.tag) || null;
  }

  // `misuraSola`: la prova di un modello («Prova») misura quello che si userà, non un assaggio.
  function applica(attempt, { misuraSola = false } = {}) {
    const a = attempt;
    const r = a && a.providerRouting;
    if (!r || a.provider !== 'openrouter' || r.sort !== 'throughput') return a;
    try {
      if (global.SN_CONST.producerOnlyRule(a.model)) return a;
      const volta = partite.get(a.model) || 0;
      if (!misuraSola) partite.set(a.model, volta + 1);
      const voci = global.SN_HISTORY.vociPronte();
      if (!voci) return a;
      const misura = O().misure(voci, { solo: a.model }).get(a.model);
      const quanti = O().affidabili(misura, ammessoPer(a.model, r)).length;
      const altro = misuraSola ? '' : O().assaggio(quanti, volta);
      if (altro) return { ...a, providerRouting: { ...r, sort: altro } };
      if (quanti < O().HOST_MINIMI) return a;
      // Il router vuole lo slug, e la cronologia ha il nome: finché l'elenco degli host non è letto vale throughput.
      const noti = router().hostGiaLetti({ apiKey: a.apiKey, model: a.model });
      if (!noti) return a;
      const order = O().ordine(misura, ammessoPer(a.model, r, noti)).map((h) => hostDi(h.nome, noti));
      return order.length ? { ...a, providerRouting: { ...r, order } } : a;
    } catch (e) {
      console.warn('[Filo host] ordine misurato non applicato:', (e && e.message) || e);
      return a;
    }
  }

  // Le misure per la riga di ogni modello: { [modello]: { tipici, ordine, contati } }.
  async function perPagina(routing) {
    const voci = await global.SN_HISTORY.vociMisurate();
    const out = {};
    for (const [modello, misura] of O().misure(voci)) {
      const noti = router().hostGiaLetti({ model: modello, soloMemoria: true });
      const ammesso = ammessoPer(modello, routing, noti);
      out[modello] = {
        tipici: misura.tipici,
        ordine: O().ordine(misura, ammesso),
        contati: misura.host.filter((h) => ammesso(h.nome)).map(({ nome, campioni }) => ({ nome, campioni })),
      };
    }
    return out;
  }

  function azzera() { partite.clear(); }

  global.SN_VELOCITA_HOST = { applica, perPagina, azzera };
})(typeof globalThis !== 'undefined' ? globalThis : self);
