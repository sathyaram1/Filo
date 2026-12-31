// Da quale pagina è partita una segnalazione, da mostrare in Gestione (#3071): dove porta il suo indirizzo e con quale
// browser è stata scritta. Indirizzo e browser li manda chiunque: qui si leggono, mai si eseguono. Logica pura.

(function (global) {
  'use strict';

  const LINK_LABEL_MAX = 80;
  const BROWSER_MAX = 300;

  const leggi = (raw) => { try { return new URL(String(raw || '')); } catch (_) { return null; } };
  const delWeb = (u) => !!u && (u.protocol === 'https:' || u.protocol === 'http:');

  // Un indirizzo che arriva da fuori deve dire dove si va, o è un'esca (patterns/un-collegamento-dice-dove-porta.md).
  // Parametri e ancora possono portare dati di chi scrive: al loro posto i puntini.
  function pezzi(rawUrl, max) {
    const limite = Number.isFinite(max) && max >= 8 ? Math.floor(max) : LINK_LABEL_MAX;
    const u = leggi(rawUrl);
    if (!delWeb(u)) return null;
    const sito = u.host; // dominio + porta, senza credenziali davanti
    if (sito.length >= limite) return { sito: `…${sito.slice(sito.length - (limite - 1))}`, percorso: '' };
    const posto = limite - sito.length;
    const nascosto = !!(u.search || u.hash);
    const percorso = u.pathname.length + (nascosto ? 1 : 0) > posto
      ? `${u.pathname.slice(0, posto - 1)}…`
      : `${u.pathname}${nascosto ? '…' : ''}`;
    return { sito, percorso };
  }
  function linkLabel(rawUrl, max) {
    const p = pezzi(rawUrl, max);
    return p ? `${p.sito}${p.percorso}` : '';
  }

  const SISTEMI = [[/Windows/, 'Windows'], [/Android/, 'Android'], [/iPhone|iPad/, 'iOS'], [/Mac OS X|Macintosh/, 'Mac'], [/CrOS/, 'ChromeOS'], [/Linux|X11/, 'Linux']];
  // L'ordine conta: Edge e Opera si dicono anche Chrome, e Chrome si dice anche Safari.
  const BROWSER = [[/\bEdg\w*\/(\d+)/, 'Edge'], [/\bOPR\/(\d+)/, 'Opera'], [/\bFirefox\/(\d+)/, 'Firefox'], [/\bChrome\/(\d+)/, 'Chrome'], [/\bVersion\/(\d+)[\d.]* (?:Mobile\/\w+ )?Safari\//, 'Safari']];
  function browserInParole(userAgent) {
    const ua = String(userAgent || '').trim();
    const daFilo = /^Filo desktop(?: (\d[\w.-]{0,20}))?(?: auto)?$/.exec(ua);
    if (daFilo) return daFilo[1] ? `Filo ${daFilo[1]}` : 'Filo';
    const sistema = SISTEMI.find(([r]) => r.test(ua));
    for (const [r, nome] of BROWSER) {
      const m = r.exec(ua);
      if (m && sistema) return `${nome} ${m[1]} su ${sistema[1]}`;
    }
    return ua.length > BROWSER_MAX ? `${ua.slice(0, BROWSER_MAX - 1)}…` : ua;
  }

  // → null se l'indirizzo manca; `href` vuoto se non si può aprire: resta testo.
  function origine(rawUrl, userAgent) {
    const testo = String(rawUrl || '').trim();
    if (!testo) return null;
    const conBrowser = (intero) => [intero, browserInParole(userAgent)].filter(Boolean).join('\n');
    let u = leggi(testo);
    // Dalla pagina «sito non raggiungibile» conta il sito che si voleva aprire.
    if (u && u.protocol === 'filo:' && u.host === 'error') {
      const voluto = leggi(u.searchParams.get('url'));
      if (delWeb(voluto)) u = voluto;
    }
    if (delWeb(u)) return { href: u.href, ...pezzi(u.href), hover: conBrowser(u.href) };
    if (u && u.protocol === 'filo:' && /^\/[\w./-]*$/.test(u.pathname)) {
      const nome = global.SN_PAGINE_FILO.nome(u.host);
      // Senza parametri né ancora: una pagina di Filo può agire su quelli, e qui li ha scelti chi scrive.
      if (nome) return { href: `filo://${u.host}${u.pathname}`, sito: nome.charAt(0).toUpperCase() + nome.slice(1), percorso: '', hover: conBrowser(testo) };
    }
    return { href: '', sito: '', percorso: testo, hover: conBrowser(testo) };
  }

  global.SN_ORIGINE = { origine, linkLabel, browserInParole, LINK_LABEL_MAX };
})(typeof globalThis !== 'undefined' ? globalThis : self);
