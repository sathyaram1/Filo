// La fila dei fusibili di Electron nel pacchetto (#1067, #1540): la scrive after-pack (scripts/lib/fusibili-pacchetto.js),
// la rilegge la pubblicazione (scripts/controlla-fusibili.mjs), e chi a runtime usa l'eseguibile come Node chiede qui.
// Dai sorgenti non vale: le prove passano --inspect e il debug remoto. Prove: tests/unit/fusibiliPacchetto.test.mjs.

(function (global) {
  'use strict';

  // Nomi di @electron/fuses (FuseV1Options). RunAsNode resta acceso finché l'owner non sceglie (domanda di #1860): yt-dlp
  // usa l'eseguibile di Filo come motore JavaScript per le sfide di YouTube, e spento lo lancerebbe come app.
  const FILA = Object.freeze({
    RunAsNode: true,
    EnableCookieEncryption: true,
    EnableNodeOptionsEnvironmentVariable: false,
    EnableNodeCliInspectArguments: false,
    EnableEmbeddedAsarIntegrityValidation: true,
    OnlyLoadAppFromAsar: true,
    GrantFileProtocolExtraPrivileges: false,
  });

  // Vero se l'eseguibile di Filo, lanciato con ELECTRON_RUN_AS_NODE, fa da Node invece di aprire l'app.
  function eseguibileFaDaNode(impacchettato) {
    return !impacchettato || FILA.RunAsNode === true;
  }

  const api = { FILA, eseguibileFaDaNode };
  global.SN_FUSIBILI_PACCHETTO = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
