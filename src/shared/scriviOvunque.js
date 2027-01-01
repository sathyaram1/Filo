// La barra che si apre scrivendo fuori da una casella (#4303): le sue opzioni e l'elenco dei posti dove non compare, letti
// allo stesso modo da main, Preferenze e chat. Una voce è un sito coi suoi sottodomini, o una pagina di Filo (filo://history).

(function (global) {
  'use strict';

  const N = () => global.SN_NOMI_SITO || require('./nomiSito.js');
  const LIMITI = Object.freeze({ pausaMs: Object.freeze([0, 10000]) });

  // Poste sul web ed editor: lì una lettera che il sito non usa la aprirebbe lo stesso, e quasi mai è per Filo.
  const PARTENZA = Object.freeze([
    'mail.google.com', 'outlook.live.com', 'outlook.office.com', 'outlook.office365.com', 'outlook.cloud.microsoft',
    'mail.yahoo.com', 'mail.proton.me', 'icloud.com', 'mail.libero.it', 'mail.virgilio.it', 'mail.tiscali.it',
    'webmail.aruba.it', 'app.fastmail.com', 'mail.zoho.com', 'mail.zoho.eu',
    'docs.google.com', 'word.cloud.microsoft', 'excel.cloud.microsoft', 'powerpoint.cloud.microsoft', 'onedrive.live.com',
    'notion.so', 'notion.com', 'figma.com', 'canva.com', 'miro.com', 'overleaf.com', 'photopea.com', 'excalidraw.com',
    'tldraw.com', 'app.diagrams.net', 'lucid.app', 'codepen.io', 'codesandbox.io', 'stackblitz.com', 'replit.com',
    'vscode.dev', 'github.dev',
  ]);
  const DEFAULT = Object.freeze({ acceso: true, siti: PARTENZA, pausaMs: 1500 });

  const PAGINA = /^filo:\/\/[a-z0-9-]+$/;

  // Quello che l'utente scrive, ridotto a una voce; '' se non è né un sito né una pagina di Filo. Un apparecchio di casa
  // («192.168.1.1», «nas») non ha un'estensione, e vale col suo nome intero.
  function daScritto(raw) {
    const s = String(raw == null ? '' : raw).trim().toLowerCase();
    const pagina = /^filo:\/\/[a-z0-9-]+/.exec(s);
    if (pagina) return pagina[0];
    const sito = N().daScritto(s);
    if (sito) return sito;
    return /^(?:https?:\/\/)?(?:\d{1,3}(?:\.\d{1,3}){3}|localhost)(?::\d+)?(?:\/|$)/.test(s) ? voceDi(s.includes('://') ? s : `http://${s}`) : '';
  }

  // La voce che spegne la barra dove sta questo indirizzo.
  function voceDi(url) {
    try {
      const u = new URL(String(url || ''));
      if (u.protocol === 'filo:') return `filo://${u.hostname}`;
      return u.protocol === 'http:' || u.protocol === 'https:' ? N().daScritto(u.hostname) || u.hostname : '';
    } catch (_) { return ''; }
  }

  // Le voci dell'elenco che valgono per questo indirizzo.
  function vociPer(url, elenco) {
    const mia = voceDi(url);
    if (!mia) return [];
    return (Array.isArray(elenco) ? elenco : []).filter((v) => (PAGINA.test(v) || PAGINA.test(mia) ? v === mia : N().copre(v, mia)));
  }

  function opzioni(v) {
    const o = v && typeof v === 'object' ? v : {};
    const n = Math.round(Number(o.pausaMs));
    const [min, max] = LIMITI.pausaMs;
    const buono = Number.isFinite(n) && o.pausaMs !== null && o.pausaMs !== '' && typeof o.pausaMs !== 'boolean';
    return {
      acceso: o.acceso !== false,
      siti: Array.isArray(o.siti) ? o.siti.filter((x) => typeof x === 'string' && x) : [...PARTENZA],
      pausaMs: buono ? Math.max(min, Math.min(max, n)) : DEFAULT.pausaMs,
    };
  }

  // L'elenco dopo aver tolto o messo questa voce; null se era già così.
  function cambia(elenco, voce, spenta) {
    const ora = Array.isArray(elenco) ? elenco : [];
    const indirizzo = PAGINA.test(voce) ? voce : `http://${voce}`;
    const gia = vociPer(indirizzo, ora);
    if (spenta) return gia.length || !voce ? null : [...ora, voce];
    return gia.length ? ora.filter((x) => !gia.includes(x)) : null;
  }

  const ePagina = (voce) => PAGINA.test(String(voce || ''));
  const leggibile = (voce) => (ePagina(voce) ? voce : N().leggibile(voce));

  const api = { DEFAULT, LIMITI, daScritto, voceDi, vociPer, opzioni, cambia, ePagina, leggibile };
  global.SN_SCRIVI_OVUNQUE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
