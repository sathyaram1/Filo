// Embed di YouTube verso youtube-nocookie.com, una regola sola per la rete (main), la pagina e il mondo della pagina
// (le funzioni qui sotto ci entrano col loro testo: niente chiusure). Solo youtube.com, www. e m.: music. e gli altri
// non hanno un gemello senza cookie. Sentinella: tests/unit/youtubeNocookie.test.mjs.

(function (global) {
  'use strict';

  // L'indirizzo senza cookie di un embed, o null. Schema, porta, query e frammento restano quelli chiesti.
  function versoNocookie(url, base) {
    var u;
    try { u = base ? new URL(String(url), String(base)) : new URL(String(url)); } catch (e) { return null; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!/^(www\.|m\.)?youtube\.com$/i.test(u.hostname)) return null;
    if (!/^\/embed\//i.test(u.pathname)) return null;
    u.hostname = 'www.youtube-nocookie.com';
    return u.href;
  }

  // Un lettore che il sito comanda coi suoi pulsanti (API JS di YouTube): YouTube lo accende con enablejsapi=1.
  function comandato(url) {
    var u;
    try { u = new URL(String(url)); } catch (e) { return false; }
    var v = u.searchParams.get('enablejsapi');
    return v !== null && v !== '' && v !== '0' && v.toLowerCase() !== 'false';
  }

  // L'origine senza cookie che corrisponde a un'origine di YouTube scritta dal sito (destinatario di postMessage).
  function origineNocookie(origin) {
    var m = /^(https?:\/\/)(?:www\.|m\.)?youtube\.com(:\d+)?\/?$/i.exec(String(origin));
    return m ? m[1].toLowerCase() + 'www.youtube-nocookie.com' + (m[2] || '') : null;
  }

  // Le pagine di YouTube stesso: lì i suoi video non sono «dentro un altro sito», e non si toccano.
  function diYouTube(url) {
    try { return /(^|\.)youtube(-nocookie)?\.com$/i.test(new URL(String(url)).hostname); } catch (e) { return false; }
  }

  const api = { versoNocookie, comandato, origineNocookie, diYouTube };
  global.SN_YT_NOCOOKIE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
