// Riconosce i popup di autenticazione (OAuth, «Accedi con Google»…) perché il blocco-popup
// non li scambi per pubblicità (#209): negarli fa fallire l'accesso.
// Vanno consentiti come VERA finestra popup: una scheda perderebbe la relazione opener.

(function (global) {
  'use strict';

  // Host noti dei provider di identità: un popup verso questi è quasi sempre un login OAuth.
  // Match su host esatto o sottodominio.
  const AUTH_HOSTS = [
    'accounts.google.com',
    'accounts.youtube.com',
    'login.microsoftonline.com',
    'login.microsoft.com',
    'login.live.com',
    'login.yahoo.com',
    'appleid.apple.com',
    'github.com',
    'gitlab.com',
    'oauth.telegram.org',
    'discord.com',
    'www.facebook.com',
    'm.facebook.com',
    'facebook.com',
    'api.twitter.com',
    'twitter.com',
    'x.com',
    'www.linkedin.com',
    'linkedin.com',
    'auth.openai.com',
    'www.dropbox.com',
    'slack.com',
  ];

  // Host «prodotto» che sono anche provider di identità: hanno una navigazione pubblica vasta,
  // quindi l'esenzione anti-fingerprint si restringe alle superfici di accesso (#209).
  const IDENTITY_PRODUCT_HOSTS = new Set([
    'github.com',
    'gitlab.com',
    'discord.com',
    'www.facebook.com',
    'm.facebook.com',
    'facebook.com',
    'api.twitter.com',
    'twitter.com',
    'x.com',
    'www.linkedin.com',
    'linkedin.com',
    'www.dropbox.com',
    'slack.com',
  ]);

  // Sottostringhe di host dei servizi di identità generici (Auth0, Okta, Firebase, Cognito…).
  const AUTH_HOST_SUFFIXES = [
    '.auth0.com',
    '.okta.com',
    '.onelogin.com',
    '.firebaseapp.com',
    '.amazoncognito.com',
    '.b2clogin.com',
  ];

  // Path tipici di OAuth/SSO: prendono i provider non elencati sopra senza aprire ai popup
  // pubblicitari, che vanno su path casuali.
  const PAROLE_DI_ACCESSO = '(oauth2?|o\\/oauth2|authorize|signin|sign[-_]?in|login|auth|sso|saml|openid)';
  const AUTH_PATH_RE = new RegExp('(^|\\/)' + PAROLE_DI_ACCESSO + '(\\/|$|[?#])', 'i');
  // Il modulo di accesso servito da una pagina con estensione (facebook.com/login.php, #209.2): solo per gli host
  // prodotto già elencati, isAuthPopup resta com'era.
  const AUTH_PATH_ESTENSIONE_RE = new RegExp('(^|\\/)' + PAROLE_DI_ACCESSO + '\\.(php|html?|aspx?|jspx?|do|action|cgi|pl)$', 'i');

  // Host prodotto la cui home, da sloggati, È il modulo di accesso: lì il rumore anti-fingerprint si spegne anche da
  // loggati (rischio accettato in #209.2, l'account identifica comunque). Il GPC e il resto non cambiano.
  const HOME_DI_ACCESSO = new Set(['facebook.com', 'www.facebook.com', 'm.facebook.com', 'x.com', 'twitter.com']);

  function hostMatches(host) {
    if (!host) return false;
    host = host.toLowerCase();
    if (AUTH_HOSTS.includes(host)) return true;
    for (const suf of AUTH_HOST_SUFFIXES) {
      if (host.endsWith(suf)) return true;
    }
    return false;
  }

  // Firma condivisa da isAuthPopup e dalla restrizione dell'esenzione sugli host prodotto.
  function looksLikeAuthPath(u) {
    if (AUTH_PATH_RE.test(u.pathname)) return true;
    // Alcuni provider mettono i parametri OAuth solo in query (response_type, client_id,
    // redirect_uri): firma forte di un endpoint di autorizzazione.
    const q = u.searchParams;
    if (q.has('client_id') && (q.has('redirect_uri') || q.has('response_type'))) {
      return true;
    }
    return false;
  }

  function isAuthPopup(url) {
    if (!url || typeof url !== 'string') return false;
    let u;
    try { u = new URL(url); } catch (_) { return false; }
    if (!/^https?:$/.test(u.protocol)) return false;
    if (hostMatches(u.hostname)) return true;
    // Path OAuth/SSO su qualunque host (es. provider self-hosted).
    return looksLikeAuthPath(u);
  }

  // Criterio STRETTO, senza l'euristica su path/query: qui un falso positivo esenta un sito
  // qualunque dall'anti-fingerprint, e basterebbe un «/login» per disattivarla apposta.
  function isKnownIdentityHost(url) {
    if (!url || typeof url !== 'string') return false;
    let u;
    try { u = new URL(url); } catch (_) { return false; }
    if (!/^https?:$/.test(u.protocol)) return false;
    return hostMatches(u.hostname);
  }

  // Superficie di accesso esente dal rumore anti-fingerprint (#209): host dedicato → esente
  // per intero; host prodotto → solo dove path e query somigliano a un accesso.
  function isIdentityAuthSurface(url) {
    if (!url || typeof url !== 'string') return false;
    let u;
    try { u = new URL(url); } catch (_) { return false; }
    if (!/^https?:$/.test(u.protocol)) return false;
    const host = (u.hostname || '').toLowerCase();
    if (!host) return false;
    for (const suf of AUTH_HOST_SUFFIXES) {
      if (host.endsWith(suf)) return true;
    }
    if (!AUTH_HOSTS.includes(host)) return false;
    if (!IDENTITY_PRODUCT_HOSTS.has(host)) return true;
    return looksLikeAuthPath(u) || AUTH_PATH_ESTENSIONE_RE.test(u.pathname);
  }

  // L'esenzione dal rumore anti-fingerprint: le superfici di accesso più le home che fanno da modulo di accesso.
  function isFingerprintExemptSurface(url) {
    if (isIdentityAuthSurface(url)) return true;
    let u;
    try { u = new URL(url); } catch (_) { return false; }
    return /^https?:$/.test(u.protocol) && u.pathname === '/' && HOME_DI_ACCESSO.has(u.hostname.toLowerCase());
  }

  global.SN_AUTH_POPUP = { isAuthPopup, isKnownIdentityHost, isIdentityAuthSurface, isFingerprintExemptSurface };
})(typeof globalThis !== 'undefined' ? globalThis : self);
