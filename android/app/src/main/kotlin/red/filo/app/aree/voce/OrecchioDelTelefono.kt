package red.filo.app.aree.voce

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.ToneGenerator
import android.os.Build
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext

internal class OrecchioDelTelefono(private val contesto: Context) : Orecchio {
    private val suono = contesto.getSystemService(AudioManager::class.java)

    override fun ascolta(): Flow<Suono> = flow {
        val preso = AtomicBoolean()
        val richiesta = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(ASCOLTO)
            // Un avviso che chiede solo di abbassare non è una chiamata.
            .setOnAudioFocusChangeListener { if (it == AudioManager.AUDIOFOCUS_LOSS || it == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) preso.set(true) }.build()
        // Durante una chiamata Android dice di no, e il microfono darebbe solo silenzio.
        if (suono.requestAudioFocus(richiesta) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return@flow emit(Suono.Preso)
        val cuffie = cuffie()
        val registratore = registratore()
        try {
            if (registratore == null) return@flow emit(Suono.Preso)
            registratore.startRecording()
            // Fino ad Android 9 un'altra app che registra fa fallire l'inizio.
            if (registratore.recordingState != AudioRecord.RECORDSTATE_RECORDING) return@flow emit(Suono.Preso)
            // Il microfono delle cuffie si apre dopo un attimo: intanto registra quello del telefono, e le prime parole ci sono.
            if (cuffie) apriQuelloDelleCuffie()
            if (inCuffia()) segno(ToneGenerator.TONE_PROP_BEEP)
            val pezzo = ShortArray(AL_SECONDO / 20)
            while (currentCoroutineContext().isActive) {
                val letti = registratore.read(pezzo, 0, pezzo.size)
                if (letti < 0 || preso.get() || zittito(registratore)) return@flow emit(Suono.Preso)
                if (letti > 0) emit(Suono.Pezzo(pezzo.copyOf(letti)))
            }
        } finally {
            registratore?.release()
            if (cuffie) chiudiQuelloDelleCuffie()
            if (inCuffia()) withContext(NonCancellable) { segno(ToneGenerator.TONE_PROP_ACK) }
            suono.abandonAudioFocusRequest(richiesta)
        }
    }.flowOn(Dispatchers.IO)

    @SuppressLint("MissingPermission") // Chi ascolta l'ha chiesto prima.
    private fun registratore(): AudioRecord? {
        val minimo = AudioRecord.getMinBufferSize(AL_SECONDO, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        // Due secondi di posto: un telefono che rallenta non deve perdere parole.
        val posto = maxOf(minimo, AL_SECONDO * 2 * 2)
        val nuovo = runCatching { AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, AL_SECONDO, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, posto) }.getOrNull()
        return nuovo?.takeIf { it.state == AudioRecord.STATE_INITIALIZED } ?: null.also { nuovo?.release() }
    }

    /** Da Android 10 un'altra app può prendere il microfono senza far fallire questa: qui arriverebbe solo silenzio. */
    private fun zittito(registratore: AudioRecord) = Build.VERSION.SDK_INT >= 29 && registratore.activeRecordingConfiguration?.isClientSilenced == true

    private fun cuffie() = if (Build.VERSION.SDK_INT >= 31) delleCuffie() != null
    else suono.isBluetoothScoAvailableOffCall && suono.getDevices(AudioManager.GET_DEVICES_INPUTS).any { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO }

    @androidx.annotation.RequiresApi(31)
    private fun delleCuffie() = suono.availableCommunicationDevices.find { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || it.type == AudioDeviceInfo.TYPE_BLE_HEADSET }

    @Suppress("DEPRECATION") // La forma nuova c'è dall'API 31, e qui si parte dalla 26.
    private fun apriQuelloDelleCuffie() {
        if (Build.VERSION.SDK_INT >= 31) delleCuffie()?.let(suono::setCommunicationDevice) else suono.startBluetoothSco()
    }

    @Suppress("DEPRECATION")
    private fun chiudiQuelloDelleCuffie() {
        if (Build.VERSION.SDK_INT >= 31) suono.clearCommunicationDevice() else suono.stopBluetoothSco()
    }

    private fun inCuffia() = suono.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { it.type in IN_CUFFIA }

    /** Con le cuffie il telefono può essere in borsa: la vibrazione non si sente. */
    private suspend fun segno(quale: Int) {
        val toni = runCatching { ToneGenerator(AudioManager.STREAM_MUSIC, 50) }.getOrNull() ?: return
        try {
            toni.startTone(quale, QUANTO)
            delay(QUANTO.toLong())
        } finally {
            toni.release()
        }
    }

    private companion object {
        const val QUANTO = 90
        val ASCOLTO: AudioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
        val IN_CUFFIA = setOf(
            AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_USB_HEADSET,
            AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_BLE_HEADSET,
        )
    }
}
