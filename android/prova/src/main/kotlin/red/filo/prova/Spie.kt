package red.filo.prova

import android.app.Application
import android.os.CancellationSignal
import android.service.autofill.AutofillService
import android.service.autofill.FillCallback
import android.service.autofill.FillRequest
import android.service.autofill.SaveCallback
import android.service.autofill.SaveRequest
import android.util.Log

/** Verifica di #3582, giro 2: chi tiene le password del telefono, finto. Dice solo quando gliele chiedono. */
class ServizioPassword : AutofillService() {
    override fun onFillRequest(richiesta: FillRequest, annulla: CancellationSignal, risposta: FillCallback) {
        Log.i("FiloProvaPassword", "chiesto da ${richiesta.fillContexts.last().structure.activityComponent}")
        risposta.onSuccess(null)
    }

    override fun onSaveRequest(richiesta: SaveRequest, risposta: SaveCallback) = risposta.onSuccess()
}

/** Cosa dice Android della memoria a un'app che va dietro. */
class AppDiProva : Application() {
    override fun onTrimMemory(quanto: Int) {
        super.onTrimMemory(quanto)
        Log.i("FiloProvaMemoria", "memoria $quanto")
    }
}
