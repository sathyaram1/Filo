// Le app che una pagina può aprire dopo un tuo sì (#482.1, decisione owner D-22): schema → nome. Solo dati e il
// controllo sullo schema normalizzato; un'app fuori elenco resta fermata con l'avviso. Sentinella: tests/unit/appEsterne.test.mjs.

(function (global) {
  'use strict';

  // Solo app note (riunioni, musica, chat, mappe): «qualunque app» è l'opzione che l'owner ha scartato.
  // mailto, tel e sms non stanno qui: vanno al sistema come sempre (isOsDelegatedScheme in src/main/tabs.js).
  const APP = Object.freeze({
    zoom: Object.freeze({ nome: 'Zoom', schemi: Object.freeze(['zoommtg:', 'zoomus:']) }),
    teams: Object.freeze({ nome: 'Microsoft Teams', schemi: Object.freeze(['msteams:', 'ms-teams:']) }),
    spotify: Object.freeze({ nome: 'Spotify', schemi: Object.freeze(['spotify:']) }),
    slack: Object.freeze({ nome: 'Slack', schemi: Object.freeze(['slack:']) }),
    discord: Object.freeze({ nome: 'Discord', schemi: Object.freeze(['discord:']) }),
    webex: Object.freeze({ nome: 'Webex', schemi: Object.freeze(['webex:', 'wbx:']) }),
    skype: Object.freeze({ nome: 'Skype', schemi: Object.freeze(['skype:']) }),
    whatsapp: Object.freeze({ nome: 'WhatsApp', schemi: Object.freeze(['whatsapp:']) }),
    telegram: Object.freeze({ nome: 'Telegram', schemi: Object.freeze(['tg:']) }),
    mappe: Object.freeze({ nome: 'Mappe', schemi: Object.freeze(['maps:', 'bingmaps:']) }),
  });

  // I gestori interni di Windows usati negli attacchi (search-ms, ms-msdt, ms-officecmd…) non passano mai, anche se un
  // giorno qualcuno li mettesse nell'elenco: tutto «ms-» tranne Teams, e ogni «search».
  const MAI = /^(?:ms-(?!teams:$)[^:]*|search(?:-ms)?|[^:]*-ms):$/;
  // Un indirizzo così lungo non è un invito a una riunione: si ferma con l'avviso, non si accorcia.
  const MAX_URL = 8192;

  const PER_SCHEMA = new Map();
  for (const [id, a] of Object.entries(APP)) for (const s of a.schemi) if (!MAI.test(s)) PER_SCHEMA.set(s, id);

  // { id, nome, schema, url } per un indirizzo di un'app dell'elenco, o null. `url` è l'indirizzo come l'ha letto il
  // parser: maiuscole, spazi in testa e codifiche non cambiano lo schema che si controlla.
  function appDi(raw) {
    let u;
    try { u = new URL(String(raw || '').trim()); } catch (_) { return null; }
    const schema = String(u.protocol || '').toLowerCase();
    if (MAI.test(schema)) return null;
    const id = PER_SCHEMA.get(schema);
    if (!id || u.href.length > MAX_URL) return null;
    return { id, nome: APP[id].nome, schema, url: u.href };
  }

  function nome(id) {
    return Object.prototype.hasOwnProperty.call(APP, id) ? APP[id].nome : null;
  }

  const api = Object.freeze({ APP, appDi, nome });
  global.SN_APP_ESTERNE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
