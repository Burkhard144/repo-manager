package de.burkhard.repomanager

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.webkit.JavascriptInterface
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/** Zusatz für den Repo Manager: APK aus einer GitHub-Version laden und den Installer öffnen */
class RmBridge(private val act: MainActivity) {

    private fun js(code: String) = act.runOnUiThread { act.web.evaluateJavascript(code, null) }

    @JavascriptInterface
    fun canInstall(): Boolean = Build.VERSION.SDK_INT < 26 || act.packageManager.canRequestPackageInstalls()

    @JavascriptInterface
    fun openInstallSettings() {
        act.runOnUiThread {
            try {
                act.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + act.packageName)))
            } catch (_: Exception) {
                act.toast("Einstellung nicht gefunden")
            }
        }
    }

    @JavascriptInterface
    fun installApk(apiUrl: String, token: String, name: String) {
        thread {
            try {
                val dir = File(act.cacheDir, "apk")
                dir.mkdirs()
                dir.listFiles()?.forEach { it.delete() }
                var safe = name.replace(Regex("[^A-Za-z0-9._-]"), "_")
                if (safe.isBlank()) safe = "app"
                if (!safe.endsWith(".apk")) safe += ".apk"
                val f = File(dir, safe)

                var c = URL(apiUrl).openConnection() as HttpURLConnection
                c.instanceFollowRedirects = false
                c.connectTimeout = 20000
                c.readTimeout = 60000
                c.setRequestProperty("Accept", "application/octet-stream")
                c.setRequestProperty("User-Agent", "RepoManager")
                if (token.isNotBlank()) c.setRequestProperty("Authorization", "Bearer " + token)
                var code = c.responseCode
                var hops = 0
                while (code in 300..399 && hops < 5) {
                    val loc = c.getHeaderField("Location") ?: break
                    val next = URL(c.url, loc)
                    c.disconnect()
                    c = next.openConnection() as HttpURLConnection
                    c.instanceFollowRedirects = true
                    c.connectTimeout = 20000
                    c.readTimeout = 60000
                    c.setRequestProperty("User-Agent", "RepoManager")
                    code = c.responseCode
                    hops++
                }
                if (code != 200) throw Exception("Download fehlgeschlagen (HTTP " + code + ")")

                val total = c.contentLengthLong
                var done = 0L
                var last = -2
                c.inputStream.use { inp ->
                    f.outputStream().use { out ->
                        val buf = ByteArray(65536)
                        while (true) {
                            val n = inp.read(buf)
                            if (n < 0) break
                            out.write(buf, 0, n)
                            done += n
                            val p = if (total > 0) (done * 100 / total).toInt() else -1
                            if (p != last) {
                                last = p
                                js("window.rmDl&&rmDl(" + p + ")")
                            }
                        }
                    }
                }
                c.disconnect()
                js("window.rmDl&&rmDl(100,'ok')")

                val uri = FileProvider.getUriForFile(act, act.packageName + ".files", f)
                val i = Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                act.runOnUiThread { act.startActivity(i) }
            } catch (e: Exception) {
                js("window.rmDl&&rmDl(-1," + JSONObject.quote(e.message ?: "Fehler") + ")")
            }
        }
    }
}
