// L'app minima di tests/cookie-cifrati.spec.mjs: niente di Filo, solo la sessione predefinita nel profilo della prova,
// così il confronto fra motore senza e con la cifratura dei cookie misura il motore e nient'altro.
const { app } = require('electron');

app.setPath('userData', process.env.PROFILO_COOKIE);
app.on('window-all-closed', () => {});
