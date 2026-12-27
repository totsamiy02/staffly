package ru.staffly.app

import android.app.Activity
import android.app.Instrumentation
import android.content.Intent
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Test

/** Only invoked by tests/android/provider.rehearsal.ts on a disposable emulator. */
class ProviderHandoff {
    @Test
    fun browserRoundTrip() {
        org.junit.Assume.assumeTrue(InstrumentationRegistry.getArguments().getString("stafflyProvider") == "local")
        val runner = InstrumentationRegistry.getInstrumentation()
        val context = runner.targetContext
        check(context.packageName == "ru.staffly.app.debug")
        val activity = runner.startActivitySync(
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
        // The helper has no Capacitor bridge. It can only load the local provider fixture.
        lateinit var browser: WebView
        runner.runOnMainSync {
            browser = WebView(activity)
            browser.webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val uri = request.url
                    if (uri.scheme == "ru.staffly.app" && uri.host == "oauth" && uri.path == "/finish") {
                        activity.startActivity(Intent(Intent.ACTION_VIEW, uri).setPackage(context.packageName))
                        return true
                    }
                    return uri.scheme != "http" || uri.host != "127.0.0.1" || uri.port != 5173
                }

            }
        }
        val monitor = object : Instrumentation.ActivityMonitor() {
            override fun onStartActivity(intent: Intent): Instrumentation.ActivityResult? {
                val url = intent.dataString ?: return null
                if (!url.startsWith("http://localhost:5173/api/auth/yandex/android/start?challenge=")) return null
                activity.runOnUiThread { browser.loadUrl(url.replace("localhost", "127.0.0.1")) }
                return Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null)
            }
        }
        runner.addMonitor(monitor)
        try {
            // The host drives the real APK and sends this explicit signal after logout.
            val done = java.io.File(context.cacheDir, "provider-test-done")
            done.delete()
            repeat(900) {
                if (done.exists()) {
                    done.delete()
                    return
                }
                Thread.sleep(100)
            }
            error("Provider test timed out")
        } finally {
            runner.removeMonitor(monitor)
            runner.runOnMainSync { browser.destroy() }
        }
    }
}
