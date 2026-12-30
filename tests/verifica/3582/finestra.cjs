// Una finestra vuota: il browser di queste prove è quello che il progetto ha già.
const { app, BrowserWindow } = require('electron');

app.whenReady().then(() => new BrowserWindow({ width: 420, height: 800 }).loadURL('data:text/html,<p>vuota</p>'));
