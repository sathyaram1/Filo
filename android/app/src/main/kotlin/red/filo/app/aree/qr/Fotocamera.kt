package red.filo.app.aree.qr

import android.content.Context
import android.util.Size
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import java.util.concurrent.Executors
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.buffer
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.suspendCancellableCoroutine

/** Da dove arrivano le immagini. Nelle prove c'è una finta. */
internal interface Fotocamera {
    /** Accesa finché qualcuno ascolta, e nemmeno un attimo di più. Le immagini restano in memoria: qui nessuno le scrive. */
    fun immagini(): Flow<Luce>

    /** Prepara ciò che ci mette, senza accenderla. */
    suspend fun prepara() {}
}

/** Quella dietro al telefono, attraverso CameraX. Senza anteprima: la chiede solo chi deve leggere. */
internal class FotocameraVera(private val contesto: Context) : Fotocamera {
    private class Padrone : LifecycleOwner {
        val registro = LifecycleRegistry(this)
        override val lifecycle: Lifecycle get() = registro
    }

    private suspend fun gestore(): ProcessCameraProvider = suspendCancellableCoroutine { attesa ->
        val futuro = ProcessCameraProvider.getInstance(contesto)
        futuro.addListener({ runCatching { futuro.get() }.fold(attesa::resume, attesa::resumeWithException) }, ContextCompat.getMainExecutor(contesto))
    }

    override suspend fun prepara() { gestore() }

    override fun immagini(): Flow<Luce> = callbackFlow {
        val gestore = gestore()
        val lettore = Executors.newSingleThreadExecutor()
        val padrone = Padrone()
        val analisi = ImageAnalysis.Builder()
            .setResolutionSelector(ResolutionSelector.Builder().setResolutionStrategy(ResolutionStrategy(GRANDEZZA, ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)).build())
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
        var ultima = 0L
        analisi.setAnalyzer(lettore) { immagine ->
            immagine.use {
                val adesso = System.nanoTime() / 1_000_000
                if (adesso - ultima >= OGNI) {
                    ultima = adesso
                    trySend(luce(it))
                }
            }
        }
        try {
            padrone.registro.currentState = Lifecycle.State.RESUMED
            gestore.bindToLifecycle(padrone, CameraSelector.DEFAULT_BACK_CAMERA, analisi)
            awaitCancellation()
        } finally {
            analisi.clearAnalyzer()
            gestore.unbind(analisi)
            padrone.registro.currentState = Lifecycle.State.DESTROYED
            lettore.shutdown()
        }
    }.buffer(1, BufferOverflow.DROP_OLDEST).flowOn(Dispatchers.Main.immediate)

    private fun luce(immagine: ImageProxy): Luce {
        val piano = immagine.planes[0]
        val dati = piano.buffer
        val punti = ByteArray(immagine.width * immagine.height)
        for (y in 0 until immagine.height) {
            dati.position(y * piano.rowStride)
            dati.get(punti, y * immagine.width, immagine.width)
        }
        return Luce(punti, immagine.width, immagine.height)
    }

    private companion object {
        /** A 1280×720 nelle trenta prove se ne leggono altrettanti, col triplo dei punti da guardare. */
        val GRANDEZZA = Size(640, 480)

        /** Sette immagini al secondo: di più scalda e non legge prima. */
        const val OGNI = 140L
    }
}
