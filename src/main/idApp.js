// L'AppUserModelID di Windows: impacchettato uguale a build.appId, dai sorgenti diverso (sentinella tests/unit/idApp.test.mjs).
// Con lo stesso ID il collegamento «Electron.lnk» che Electron crea a una notifica dai sorgenti dava alla barra di Windows
// l'icona di Electron anche per il Filo installato (#2966).

const ID = 'ai.filo.desktop';

const idApp = (app) => (app.isPackaged ? ID : `${ID}.dev`);

module.exports = { ID, idApp };
