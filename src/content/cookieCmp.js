// I gestori di consenso (CMP) che content/cookies.js riconosce e rifiuta coi suoi selettori scritti a mano.
// Per ogni CMP: `reject` = il «rifiuta tutto» diretto; `openSettings` = apre le impostazioni quando il rifiuto non è in
// prima battuta; `rejectInSettings` = il rifiuto lì dentro; `shadowHosts` = id degli host shadow DOM in cui cercare.

(function (global) {
  'use strict';

  // `com` = regole Consent-O-Matic dello stesso CMP: dove questa lo trova, quelle non partono.
  // `hide` = il contenitore da nascondere quando non c'è un rifiuto, anche se la lista non lo nomina.
  global.SN_COOKIE_CMP = [
    {
      name: 'OneTrust',
      reject: ['#onetrust-reject-all-handler', '.ot-pc-refuse-all-handler', 'button.ot-pc-refuse-all-handler'],
      openSettings: ['#onetrust-pc-btn-handler', '.ot-sdk-show-settings'],
      rejectInSettings: ['.ot-pc-refuse-all-handler', '#onetrust-reject-all-handler'],
      // «Impostazioni cookie» resta nel piè di pagina anche dopo la risposta: si apre solo col banner a schermo.
      showing: ['#onetrust-banner-sdk'],
      // L'involucro tiene banner, pannello e velo: aperto il pannello senza «Rifiuta tutto», va via tutto insieme.
      hide: ['#onetrust-consent-sdk'],
      com: ['onetrust', 'onetrust_banner', 'onetrust_pcpanel', 'onetrust_pctab', 'onetrust-stackoverflow', 'optanon', 'optanon-alternative', 'optanon_springernature'],
    },
    {
      name: 'Cookiebot',
      reject: [
        '#CybotCookiebotDialogBodyButtonDecline',
        '#CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll',
        '#CybotCookiebotDialogBodyButtonDeclineAll',
      ],
      com: ['cookiebot'],
    },
    {
      name: 'Didomi',
      reject: [
        '#didomi-notice-disagree-button',
        'button#didomi-notice-disagree-button',
        '.didomi-continue-without-agreeing',
        'button[aria-label="Disagree to our data processing and close"]',
      ],
      com: ['didomi.io'],
    },
    {
      name: 'Quantcast',
      reject: [
        '.qc-cmp2-summary-buttons button[mode="secondary"]',
        '.qc-cmp2-buttons-desktop button[mode="secondary"]',
      ],
      com: ['quantcast', 'quantcast2', 'quantcast2b'],
    },
    {
      name: 'Sourcepoint',
      reject: [
        'button.sp_choice_type_REJECT_ALL',
        '.message-component button.sp_choice_type_13',
        'button[title="Reject All"]',
        'button[aria-label="Reject All"]',
      ],
      com: ['sourcepoint', 'sourcepointframe', 'sourcepoint_frame_2022', 'sourcepointpopup'],
    },
    {
      // Il riquadro del consenso di Google (Funding Choices): «Non acconsento» c'è solo se il sito lo attiva.
      name: 'Google',
      reject: ['.fc-consent-root .fc-cta-do-not-consent'],
      hide: ['.fc-consent-root'],
      com: ['bbc_fc'],
    },
    {
      name: 'Usercentrics',
      shadowHosts: ['usercentrics-root', 'usercentrics-cmp-ui'],
      reject: [
        'button[data-testid="uc-deny-all-button"]',
        '#uc-btn-deny-banner',
        'button.uc-deny-button',
      ],
      com: ['usercentrics'],
    },
    {
      name: 'CookieYes',
      reject: ['.cky-btn-reject', '[data-cky-tag="reject-button"]'],
    },
    {
      name: 'Iubenda',
      reject: ['.iubenda-cs-reject-btn', '#iubenda-cs-reject-btn'],
      com: ['iubuenda'],
    },
    {
      name: 'TrustArc',
      reject: ['#truste-consent-required', '.trustarc-banner-container .required'],
      com: ['trustarcbar', 'trustarcframe', 'trustarc_popup_hider'],
    },
    {
      name: 'Osano',
      reject: ['.osano-cm-denyAll', 'button.osano-cm-button--type_denyAll'],
      com: ['osano'],
    },
    {
      name: 'Complianz',
      reject: ['.cmplz-deny', 'button.cmplz-deny', '.cc-deny'],
      com: ['complianz'],
    },
    {
      name: 'Termly',
      reject: ['[data-tid="banner-decline"]', '.t-declineAllButton'],
    },
    {
      name: 'Borlabs',
      reject: ['._brlbs-refuse-btn a', '._brlbs-refuse-btn', '.brlbs-cmpnt-cookie-box ._brlbs-btn-cookie-refuse'],
      com: ['BorlabsCookieBox'],
    },
  ];
})(typeof globalThis !== 'undefined' ? globalThis : self);
