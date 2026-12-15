// Un portachiavi di sistema finto per l'app sotto prova: il contenitore Linux senza schermo non ne ha uno, e senza
// portachiavi il registro dei segreti letti non passa un riavvio (#1550). Il cifrato non contiene il testo in chiaro.

export function portachiaviFinto(app) {
  return app.evaluate(({ safeStorage }) => {
    safeStorage.isEncryptionAvailable = () => true;
    safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
    safeStorage.encryptString = (s) => Buffer.from(`v10${Buffer.from(String(s), 'utf8').toString('base64')}`);
    safeStorage.decryptString = (b) => Buffer.from(Buffer.from(b).toString('utf8').slice(3), 'base64').toString('utf8');
  });
}
