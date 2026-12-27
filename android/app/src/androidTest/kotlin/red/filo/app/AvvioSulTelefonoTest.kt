package red.filo.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onChildren
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onRoot
import androidx.test.core.app.takeScreenshot
import androidx.test.core.graphics.writeToTestStorage
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AvvioSulTelefonoTest {
    @get:Rule
    val schermo = createAndroidComposeRule<AttivitaPrincipale>()

    @Test
    fun lAppSiAvviaEQualcosaSiVede() {
        schermo.onRoot().onChildren().onFirst().assertIsDisplayed()
    }

    // Dopo la prova e non dentro: una prova rossa si ferma prima, ed è quella di cui serve vedere lo schermo.
    // Lo screenshot lo riporta Gradle in app/build/outputs/connected_android_test_additional_output/.
    @After
    fun fotografa() {
        takeScreenshot().writeToTestStorage("avvio")
    }
}
