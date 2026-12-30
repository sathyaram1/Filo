package red.filo.app.aree.voce

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.view.textclassifier.TextClassificationManager
import android.view.textclassifier.TextLanguage
import androidx.core.content.ContextCompat
import java.util.Locale
import java.util.UUID
import kotlin.coroutines.resume
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.selects.select
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** Le voci installate sul telefono. Si accendono la prima volta che servono. */
internal class ParlanteDelTelefono(private val contesto: Context) : Parlante {
    private val unoAllaVolta = Mutex()
    private var acceso: TextToSpeech? = null

    private suspend fun motore(): TextToSpeech? = unoAllaVolta.withLock {
        acceso?.let { return@withLock it }
        val pronto = CompletableDeferred<Boolean>()
        val nuovo = withContext(Dispatchers.Main) { TextToSpeech(contesto) { pronto.complete(it == TextToSpeech.SUCCESS) } }
        if (pronto.await()) nuovo.also { acceso = it } else null.also { nuovo.shutdown() }
    }

    override suspend fun voceDi(testo: String): String? = withContext(Dispatchers.IO) {
        val lingua = lingua(testo)
        // Chiedere le voci a un motore che non risponde lancia, invece di dire che non ce ne sono.
        val voci = runCatching { motore()?.voices }.getOrNull().orEmpty()
        voci.filter { it.siUsa && it.locale.language == lingua.language }
            .maxWithOrNull(compareBy<Voice>({ it.locale.country == lingua.country }, { it.quality }, { -it.latency }))?.name
    }

    private val Voice.siUsa get() = !isNetworkConnectionRequired && TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in features.orEmpty()

    /** Quella del testo se Android la sa riconoscere da qui, o quella del telefono. */
    private fun lingua(testo: String): Locale {
        val sua = Locale.getDefault()
        if (Build.VERSION.SDK_INT < 29) return sua
        val trovata = runCatching {
            contesto.getSystemService(TextClassificationManager::class.java).textClassifier.detectLanguage(TextLanguage.Request.Builder(testo.take(500)).build())
        }.getOrNull()?.takeIf { it.localeHypothesisCount > 0 }?.let { it.getLocale(0) to it.getConfidenceScore(it.getLocale(0)) } ?: return sua
        val (lingua, quanto) = trovata
        return if (quanto < 0.7f || lingua.language == sua.language) sua else lingua.toLocale()
    }

    override suspend fun daSolo(cosa: suspend () -> Unit) = coroutineScope {
        val suono = contesto.getSystemService(AudioManager::class.java)
        val basta = CompletableDeferred<Unit>()
        val richiesta = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(VOCE)
            .setOnAudioFocusChangeListener { if (it == AudioManager.AUDIOFOCUS_LOSS || it == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) basta.complete(Unit) }.build()
        val cuffie = object : BroadcastReceiver() {
            override fun onReceive(contesto: Context, intento: Intent) { basta.complete(Unit) }
        }
        ContextCompat.registerReceiver(contesto, cuffie, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED)
        try {
            // Durante una chiamata Android dice di no.
            if (suono.requestAudioFocus(richiesta) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return@coroutineScope
            val lavoro: Deferred<Unit> = async { cosa() }
            select {
                lavoro.onAwait {}
                basta.onAwait { lavoro.cancel() }
            }
        } finally {
            contesto.unregisterReceiver(cuffie)
            suono.abandonAudioFocusRequest(richiesta)
        }
    }

    override suspend fun di(frase: String, voce: String, velocita: Int) {
        val motore = motore() ?: return
        motore.voices?.find { it.name == voce }?.let { motore.voice = it }
        motore.setSpeechRate(velocita / 100f)
        motore.setAudioAttributes(VOCE)
        val massimo = TextToSpeech.getMaxSpeechInputLength() - 1
        // Una frase senza un punto può essere più lunga di quanto il motore accetta.
        for (pezzo in frase.chunked(massimo)) suspendCancellableCoroutine { attesa ->
            val id = UUID.randomUUID().toString()
            fun finita(quale: String?) { if (quale == id && attesa.isActive) attesa.resume(Unit) }
            motore.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(quale: String?) {}
                override fun onDone(quale: String?) = finita(quale)
                override fun onError(quale: String?, codice: Int) = finita(quale)
                override fun onStop(quale: String?, interrotta: Boolean) = finita(quale)

                @Deprecated("La forma vecchia, che Android chiama ancora")
                override fun onError(quale: String?) = finita(quale)
            })
            attesa.invokeOnCancellation { motore.stop() }
            if (motore.speak(pezzo, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) finita(id)
        }
    }

    private companion object {
        val VOCE: AudioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    }
}
