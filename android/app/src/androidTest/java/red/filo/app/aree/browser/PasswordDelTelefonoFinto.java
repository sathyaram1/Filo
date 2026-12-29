package red.filo.app.aree.browser;

import android.os.CancellationSignal;
import android.service.autofill.AutofillService;
import android.service.autofill.FillCallback;
import android.service.autofill.FillRequest;
import android.service.autofill.SaveCallback;
import android.service.autofill.SaveRequest;
import android.util.Log;

/** Un gestore di password finto: scrive nel registro quando Android gli chiede cosa mettere in un campo. In Java: gira senza le librerie dell'app. */
public class PasswordDelTelefonoFinto extends AutofillService {
    @Override
    public void onFillRequest(FillRequest richiesta, CancellationSignal basta, FillCallback risposta) {
        Log.i("FiloPasswordProva", "chieste");
        risposta.onSuccess(null);
    }

    @Override
    public void onSaveRequest(SaveRequest richiesta, SaveCallback risposta) {
        risposta.onSuccess();
    }
}
