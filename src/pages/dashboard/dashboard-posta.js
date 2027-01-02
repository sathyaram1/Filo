// Le carte della posta letta in sottofondo (#535): il conto del giro, un avviso per mail con le sue proposte, i tipi di
// avviso che Filo ha smesso di mostrare. La colonna e il suo disegno sono di dashboard-carte.js.
// Cosa si vede lo decide services/postaAvvisi.js. Prova: tests/posta-giro.spec.mjs.
(function (global) {
  'use strict';

  const PAGINA = 'filo://preferences/preferences.html#sec-posta';
  const PROPOSTA_MAX = 500;
  let p = null;
  let carte = [];

  const manda = (cosa, altro = {}) => p.send({ type: global.SN_MSG.MSG.POSTA, cosa, ...altro });
  const male = (r) => p.avviso(`${String((r && r.error) || 'non è riuscito: riprova').replace(/^./, (c) => c.toUpperCase())}.`);
  const fai = (cosa, altro) => async () => { const r = await manda(cosa, altro); if (!r || !r.ok) male(r); return r && r.ok ? r : null; };
  const vedi = () => { try { chrome.tabs.create({ url: PAGINA }); } catch (_) {} };

  let giro = 0;
  async function carica() {
    const mio = ++giro;
    const r = await manda('home').catch(() => null);
    if (mio !== giro) return;
    carte = r && r.ok ? global.SN_CARTE_HOME.cartePosta(r) : [];
    p.disegna();
  }

  function cartaGiro(c) {
    const cadute = c.nonLette.map((m) => `${m.chi}, «${m.oggetto || 'senza oggetto'}»: ${m.errore}`);
    const stato = c.testo.replace(/^posta: /, '');
    const rimedio = !c.inCorso && (cadute.length || c.fermata);
    return {
      stato: stato.charAt(0).toUpperCase() + stato.slice(1), lungo: true, inCorso: c.inCorso,
      ...(cadute.length ? { hover: `Non lette da Filo:\n${cadute.join('\n')}` } : {}),
      ...(c.avanza != null ? { avanza: c.avanza } : {}),
      principale: rimedio ? { etichetta: 'Riprova', forte: true, fai: fai('riprova') } : { etichetta: 'Vedi', fai: vedi },
      secondaria: rimedio ? { etichetta: 'Vedi', fai: vedi } : null,
      apri: vedi,
      ...(c.inCorso ? {} : { togli: fai('congeda'), etichettaTogli: 'Togli dalla home' }),
      filo: `Lettura della posta: ${stato}.${cadute.length ? `\nNon lette da Filo:\n${cadute.map((x) => `- ${x}`).join('\n')}` : ''}`,
      // Mittenti e oggetti li ha scritti chi manda.
      ...(cadute.length ? { esterno: 'posta' } : {}),
    };
  }

  async function accetta(a, x) {
    let confermato = false;
    if (x.digita) {
      confermato = await global.SN_CONFIRM_UI.confirmTyped({ title: 'Una proposta nata da una mail', text: `${x.testo}\n\nLa mail è di ${a.da.indirizzo || a.da.nome}.` }).catch(() => false);
      if (!confermato) return;
    }
    const r = await fai('proposta', { id: a.id, proposta: x.id, si: true, confermato })();
    if (r) p.avviso(r.detto || 'Fatto');
  }

  async function chiudi(a) {
    if (await fai('chiudi', { id: a.id })()) p.avviso('Avviso chiuso', { etichetta: 'Annulla', verbo: 'undo', fai: fai('rimetti', { id: a.id }), durata: 6000 });
  }

  function cartaAvviso(a) {
    const indirizzo = a.da.indirizzo || 'indirizzo sconosciuto';
    const x = a.proposte[0];
    const quante = a.proposte.length > 1 ? ` (1 di ${a.proposte.length})` : '';
    // Il riquadro al passaggio del puntatore tiene circa mille caratteri: oltre, il testo intero sta in Preferenze.
    const farei = x && (x.testo.length > PROPOSTA_MAX ? `${x.testo.slice(0, PROPOSTA_MAX)}… (il resto in Preferenze, Memoria della posta)` : x.testo);
    const testo = [a.cosa, a.serve].filter(Boolean).join('\n');
    const apriMail = { etichetta: 'Apri la mail', fai: fai('apri', { id: a.id }) };
    const via = { etichetta: 'Chiudi', fai: () => chiudi(a) };
    return {
      icona: a.classe === 'sicurezza' ? 'warning' : 'mailOpen', titolo: a.da.nome || indirizzo,
      stato: x ? `${testo}\nTi propongo${quante}: ${farei}` : testo, lungo: true,
      hover: `Da ${[a.da.nome, `<${indirizzo}>`].filter(Boolean).join(' ')}\n«${a.oggetto || 'senza oggetto'}»${a.giorno ? `, ${a.giorno}` : ''}\n\n${testo}${x ? `\nTi propongo${quante}: ${farei}` : ''}`,
      principale: x ? { etichetta: 'Approva', forte: true, verbo: 'apply', fai: () => accetta(a, x) } : { ...apriMail, forte: true },
      secondaria: x ? { etichetta: 'Scarta', verbo: 'remove', fai: fai('proposta', { id: a.id, proposta: x.id, si: false }) } : via,
      altreVoci: x ? [apriMail, { etichetta: 'Vedi tutte', fai: () => p.send({ type: global.SN_MSG.MSG.OPEN_URL, url: global.SN_SOSPESI.PAGINA }) }] : [],
      apri: apriMail.fai, togli: via.fai, etichettaTogli: 'Chiudi l’avviso',
      filo: `Da una mail di ${indirizzo}${a.giorno ? ` del ${a.giorno}` : ''}: ${testo}`, esterno: 'posta',
    };
  }

  const PER_COSA = {
    giro: cartaGiro,
    avviso: cartaAvviso,
    altri: (c) => ({
      stato: c.quanti === 1 ? 'Un altro avviso aspetta' : `Altri ${c.quanti} avvisi aspettano`,
      principale: { etichetta: 'Vedi', fai: vedi }, apri: vedi, filo: `Ci sono altri avvisi della posta (${c.quanti}): si vedono in Preferenze.`,
    }),
    zitta: (c) => ({
      stato: c.frase, lungo: true, filo: c.frase,
      principale: { etichetta: 'Ho capito', verbo: 'remove', fai: fai('classe', { classe: c.classe }) },
      secondaria: { etichetta: 'Riaccendi', verbo: 'switchOn', fai: fai('classe', { classe: c.classe, riaccendi: true }) },
      togli: fai('classe', { classe: c.classe }), etichettaTogli: 'Chiudi l’avviso',
    }),
  };

  global.SN_DASH_POSTA = {
    init(deps) { p = deps; },
    carica,
    carta: (c) => ({ chiave: `posta:${c.id}`, tipo: 'posta', icona: 'mailOpen', titolo: c.titolo, ...PER_COSA[c.k](c) }),
    dati: () => carte,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
