// Il sito che l'utente intende dalle prime lettere o da un nome scritto male (#4023), fra quelli che Filo conosce già.
// Decide il codice e non il modello perché la risposta deve arrivare a ogni lettera; una frase non è mai un sito.
// Prove: tests/unit/sitiNoti.test.mjs.

(function (global) {
  'use strict';

  // Una lettera sola somiglia a metà dei siti: la proposta comincia dalla seconda.
  const MIN_LETTERE = 2;
  // Un sito mai visitato si propone solo quando il nome è già riconoscibile.
  const MIN_LETTERE_MAI_VISTO = 3;
  const CORTE = new Set(['di', 'del', 'della', 'dei', 'il', 'la', 'le', 'lo', 'gli', 'i', 'e', 'the', 'of', 'and', 'a', 'da', 'in']);

  const piatto = (s) => String(s == null ? '' : s).normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
  const attaccato = (s) => piatto(s).replace(/[^\p{L}\p{N}]+/gu, '');
  const paroleDi = (s) => piatto(s).split(/[^\p{L}\p{N}]+/u).filter((p) => p && !CORTE.has(p));
  const senzaCorte = (s) => { const parole = paroleDi(s); return { parole, corto: parole.join('') }; };

  // Il nome dentro l'host: «www.ilmeteo.it» → «ilmeteo», «mail.google.com» → «mail.google» e «google».
  const SECONDI = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac']);
  function nomiDellHost(host) {
    const p = String(host || '').toLowerCase().replace(/^(?:www|m)\./, '').split('.');
    if (p.length < 2) return p.filter(Boolean);
    p.pop();
    if (p.length > 1 && SECONDI.has(p[p.length - 1])) p.pop();
    return p.length === 1 ? p : [p.join('.')];
  }

  // Lettere mancanti, in più, sbagliate o scambiate fra vicine; oltre `max` smette.
  function distanza(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prima2 = null;
    let prima = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const riga = [i];
      let minimo = i;
      for (let j = 1; j <= b.length; j++) {
        const costo = a[i - 1] === b[j - 1] ? 0 : 1;
        let v = Math.min(prima[j] + 1, riga[j - 1] + 1, prima[j - 1] + costo);
        if (prima2 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prima2[j - 2] + 1);
        riga.push(v);
        if (v < minimo) minimo = v;
      }
      if (minimo > max) return max + 1;
      prima2 = prima;
      prima = riga;
    }
    return prima[b.length];
  }
  const tolleranza = (n) => (n >= 8 ? 2 : n >= 4 ? 1 : 0);

  // Quanto `q` somiglia a `chiave`: 4 uguale, 3 l'inizio, 2 uguale con errori, 1 l'inizio con errori, 0 niente.
  function somiglia(q, chiave) {
    if (!q || !chiave) return 0;
    if (q === chiave) return 4;
    if (chiave.startsWith(q)) return 3;
    const t = tolleranza(q.length);
    // La prima lettera sbagliata è rara, e senza questo vincolo due parole corte qualunque si somigliano. Le prime due
    // scambiate restano un errore solo.
    if (!t || (q[0] !== chiave[0] && !(q[0] === chiave[1] && q[1] === chiave[0]))) return 0;
    if (distanza(q, chiave, t) <= t) return 2;
    // L'inizio di un nome scritto male: con quattro lettere ogni parola somiglia all'inizio di qualcosa («come», «Camera»).
    if (q.length < 5) return 0;
    for (let n = Math.max(3, q.length - t); n <= q.length + t && n < chiave.length; n++) {
      if (distanza(q, chiave.slice(0, n), t) <= t) return 1;
    }
    return 0;
  }

  // Più parole: ognuna deve stare nel nome, e senza ripetere la stessa.
  function somigliaAParole(parole, nome) {
    if (parole.length < 2 || nome.length < 2) return 0;
    const restano = [...nome];
    let peggiore = 4;
    for (const p of parole) {
      let i = -1;
      let meglio = 0;
      restano.forEach((n, k) => { const s = somiglia(p, n); if (s > meglio) { meglio = s; i = k; } });
      if (i < 0) return 0;
      restano.splice(i, 1);
      peggiore = Math.min(peggiore, meglio);
    }
    // Due parole comuni trovate in un titolo lungo non fanno il suo nome.
    return restano.length <= parole.length ? Math.min(peggiore, 3) : 0;
  }

  function punti({ q, corto, parole }, sito) {
    if (q.length < (sito.visto ? MIN_LETTERE : MIN_LETTERE_MAI_VISTO) || !parole.length) return 0;
    let p = 0;
    for (const n of sito.forme) {
      // Anche senza articoli e preposizioni: «post» è «Il Post», «camera commercio» l'inizio di «Camera di commercio di Milano».
      p = Math.max(p, somiglia(q, n.intero), somiglia(corto, n.corto), somigliaAParole(parole, n.parole));
      // «cla» trova anche «Il mio Claude»: vale l'inizio di una parola del nome, ma dopo l'inizio del nome intero.
      if (parole.length === 1) for (const w of n.parole) if (w.length > 3 && w.startsWith(q)) p = Math.max(p, 2.5);
    }
    return p;
  }

  // siti: quelli di `elenco`. I più somiglianti, a parità il più usato.
  function cerca(testo, siti, { quanti = 5 } = {}) {
    const t = String(testo == null ? '' : testo).trim();
    if (!t || t.length > 80) return [];
    const chi = { q: attaccato(t), ...senzaCorte(t) };
    return (siti || []).map((s) => ({ s, p: punti(chi, s) })).filter((x) => x.p > 0)
      .sort((a, b) => (b.p >= 3) - (a.p >= 3) || (b.s.visto === true) - (a.s.visto === true) || b.p - a.p || (b.s.peso || 0) - (a.s.peso || 0))
      .slice(0, quanti).map((x) => x.s);
  }

  // I pezzi di un titolo che dicono quale pagina è, non quale sito: «Home | Camera di commercio».
  const DELLA_PAGINA = new Set(['home', 'homepage', 'index', 'start', 'benvenuto', 'benvenuta', 'benvenuti', 'welcome', 'accedi', 'accesso',
    'login', 'signin', 'dashboard', 'paginainiziale', 'paginaprincipale', 'areariservata', 'areaclienti', 'areapersonale', 'sitoufficiale',
    'officialsite', 'sitoweb', 'sitowebufficiale']);

  // Il nome che un sito dà a sé nel titolo della sua pagina iniziale: il pezzo più corto fra i separatori.
  function nomeDalTitolo(titolo) {
    const pezzi = String(titolo || '').replace(/^\(\d+\+?\)\s*/, '').split(/\s+[-–—·•]\s+|\s*\|\s*|\s*:\s+/).map((x) => x.trim())
      .filter((x) => x && !DELLA_PAGINA.has(attaccato(x)));
    return pezzi.sort((a, b) => a.length - b.length)[0] || '';
  }

  // Altri siti molto usati, per chi non li ha ancora aperti in Filo. Fuori da SN_SITI_COMUNI, che il modello paga a ogni richiesta.
  const ALTRI = Object.freeze([
    ['Claude', 'https://claude.ai/'], ['ChatGPT', 'https://chatgpt.com/'], ['Gemini', 'https://gemini.google.com/'],
    ['Discord', 'https://discord.com/app'], ['Telegram', 'https://web.telegram.org/'], ['Twitch', 'https://www.twitch.tv/'],
    ['TikTok', 'https://www.tiktok.com/'], ['Pinterest', 'https://www.pinterest.it/'], ['Prime Video', 'https://www.primevideo.com/'],
    ['RaiPlay', 'https://www.raiplay.it/'], ['PayPal', 'https://www.paypal.com/it/'], ['Vinted', 'https://www.vinted.it/'],
    ['Google Traduttore', 'https://translate.google.com/'], ['Google Foto', 'https://photos.google.com/'],
    ['Microsoft Teams', 'https://teams.microsoft.com/'], ['Dropbox', 'https://www.dropbox.com/'], ['Canva', 'https://www.canva.com/'],
  ].map(([nome, home]) => Object.freeze({ nome, home })));

  const PAGINE_MAX = 20000;
  const GIORNO = 24 * 60 * 60 * 1000;
  // app: [{ nome, url }] della home; pagine: [{ url, titolo, ts }] visitate; schede: [{ url, titolo }]; comuni: SN_SITI_COMUNI.SITI.
  function elenco({ app = [], pagine = [], schede = [], comuni = [], ora = Date.now() } = {}) {
    const per = new Map();
    const famosi = [...comuni, ...ALTRI];
    const presi = new Set(famosi.flatMap((c) => [attaccato(c.nome), senzaCorte(c.nome).corto]));
    const leggi = (url) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u : null; } catch (_) { return null; } };
    const voce = (u, url) => {
      const k = u.host.replace(/^www\./, '');
      if (!per.has(k)) per.set(k, { url, host: u.hostname, nome: '', nomi: new Set(nomiDellHost(u.hostname)), peso: 0, visto: false });
      return per.get(k);
    };
    // Le più recenti bastano a sapere dove va: tutta una storia lunga fermerebbe Filo per mezzo secondo.
    for (const p of [...pagine.slice(-PAGINE_MAX), ...schede.map((s) => ({ ...s, ts: ora }))]) {
      const u = leggi(p && p.url);
      if (!u) continue;
      const v = voce(u, `${u.origin}/`);
      v.visto = true;
      v.peso += 1 / (1 + Math.max(0, ora - (Number(p.ts) || 0)) / (14 * GIORNO));
      if (u.pathname === '/' && !u.search) {
        const n = nomeDalTitolo(p.titolo);
        // Il nome vale se il titolo è davvero un nome, non una frase o l'indirizzo.
        // Il titolo lo scrive il sito: il nome di un sito comune non lo può prendere, e con gli altri si mostra l'host.
        if (n && n.length <= 60 && !leggi(n) && !presi.has(attaccato(n)) && !presi.has(senzaCorte(n).corto)) { v.nomi.add(n); if (!v.nome) { v.nome = n; v.daTitolo = true; } }
      }
    }
    for (const c of famosi) {
      const u = leggi(c.home);
      if (!u) continue;
      const v = voce(u, c.home);
      v.nomi.add(c.nome);
      v.nome = c.nome;
      v.daTitolo = false;
      if (!v.visto) v.url = c.home;
    }
    // Il nome e l'indirizzo che l'utente ha dato alla sua app vincono su tutto.
    for (const a of app) {
      const u = leggi(a && a.url);
      if (!u) continue;
      const v = voce(u, a.url);
      v.url = a.url;
      v.visto = true;
      v.peso += 5;
      if (a.nome) { v.nomi.add(a.nome); v.nome = a.nome; v.daTitolo = false; }
    }
    return [...per.values()].map(({ nomi, ...v }) => ({
      ...v, nome: v.nome || v.host.replace(/^www\./, ''), forme: [...nomi].map((n) => ({ intero: attaccato(n), parole: paroleDi(n) })),
    }));
  }

  global.SN_SITI_NOTI = Object.freeze({ cerca, elenco, somiglia });
})(typeof globalThis !== 'undefined' ? globalThis : self);
