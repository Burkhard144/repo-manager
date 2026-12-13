/*
 * Vorlage: macht aus einer HTML-Datei + Symbol ein Android-Projekt,
 * das GitHub Actions bei jedem Hochladen zur APK baut und als Version (Release) veröffentlicht.
 * Wird vom Repo Manager benutzt (Browser) und kann auch in Node laufen.
 */
(function (root) {
  'use strict';

  const VORLAGE_VERSION = 1;
  const PASSWORT = 'repomanager2026';
  const KEYWORDS = new Set(('abstract as assert boolean break byte case catch char class const continue default do double else enum ' +
    'extends false final finally float for fun goto if implements import in instanceof int interface is long native new null object ' +
    'package private protected public return short static super switch synchronized this throw throws transient true try typealias ' +
    'typeof val var void volatile when while').split(' '));

  function slug(s) {
    return String(s || '').toLowerCase()
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 90);
  }

  function paketName(repo) {
    let p = String(repo || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!p) p = 'app';
    if (/^[0-9]/.test(p)) p = 'app' + p;
    if (KEYWORDS.has(p)) p += 'app';
    return 'de.burkhard.' + p.slice(0, 60);
  }

  // Text für Android-Ressourcen (strings.xml)
  function resText(s) {
    let t = String(s).replace(/\\/g, '\\\\').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/'/g, "\\'").replace(/"/g, '\\"');
    if (/^[@?]/.test(t)) t = '\\' + t;
    return t;
  }
  // Text in YAML zwischen einfachen Anführungszeichen
  function yamlText(s) { return String(s).replace(/'/g, "''").replace(/\$\{\{/g, '$ {{').replace(/[\r\n]+/g, ' '); }

  function b64text(s) {
    if (typeof Buffer !== 'undefined') return Buffer.from(String(s), 'utf8').toString('base64');
    const bytes = new TextEncoder().encode(String(s));
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  /** Einstellungen ergänzen (fehlende Werte) */
  function config(c) {
    const app = (c.app || c.repo || 'App').trim();
    return {
      app,
      repo: c.repo,
      paket: c.paket || paketName(c.repo),
      apk: c.apk || slug(app).replace(/\./g, '-') || slug(c.repo) || 'app',
      branch: c.branch || 'main',
      iconBg: /^#[0-9a-fA-F]{6}$/.test(c.iconBg || '') ? c.iconBg.toUpperCase() : '#FFFFFF',
      extras: !!c.extras,
      vorlage: VORLAGE_VERSION,
      erstellt: c.erstellt || new Date().toISOString().slice(0, 10)
    };
  }

  // ---------- Android-Hülle ----------

  function shell(c) {
    const P = c.paket;
    const pfad = 'app/src/main/java/' + P.replace(/\./g, '/') + '/';
    const f = {};

    f['settings.gradle.kts'] = `pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories { google(); mavenCentral() }
}
rootProject.name = "${P.split('.').pop()}"
include(":app")
`;

    f['build.gradle.kts'] = `plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}
`;

    f['gradle.properties'] = `org.gradle.jvmargs=-Xmx3g -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`;

    f['.gitignore'] = `.gradle/
build/
app/build/
local.properties
.idea/
*.iml
out/
`;

    f['app/build.gradle.kts'] = `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val runNumber = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "${P}"
    compileSdk = 34

    defaultConfig {
        applicationId = "${P}"
        minSdk = 26
        targetSdk = 34
        versionCode = runNumber
        versionName = "1.0.$runNumber"
    }

    signingConfigs {
        create("release") {
            storeFile = file("keystore/release.jks")
            storePassword = "${PASSWORT}"
            keyAlias = "app"
            keyPassword = "${PASSWORT}"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
        }
        debug {
            signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    lint { abortOnError = false; checkReleaseBuilds = false }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")
}
`;

    f['app/src/main/AndroidManifest.xml'] = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />${c.extras ? `
    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />` : ''}

    <application
        android:allowBackup="${c.extras ? 'false' : 'true'}"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.App"
        android:usesCleartextTraffic="true">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTask"
            android:windowSoftInputMode="adjustResize"
            android:configChanges="orientation|screenSize|screenLayout|keyboardHidden|uiMode|smallestScreenSize|density">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.files"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths" />
        </provider>
    </application>
</manifest>
`;

    f['app/src/main/res/values/strings.xml'] = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${resText(c.app)}</string>
</resources>
`;

    f['app/src/main/res/values/themes.xml'] = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="hintergrund">#FFFFFF</color>
    <color name="leiste">#155DA6</color>
    <color name="akzent">#1F7FDB</color>
    <style name="Theme.App" parent="Theme.AppCompat.Light.NoActionBar">
        <item name="android:windowBackground">@color/hintergrund</item>
        <item name="android:statusBarColor">@color/leiste</item>
        <item name="android:navigationBarColor">@color/leiste</item>
        <item name="colorAccent">@color/akzent</item>
        <item name="colorPrimary">@color/akzent</item>
    </style>
</resources>
`;

    f['app/src/main/res/xml/file_paths.xml'] = `<?xml version="1.0" encoding="utf-8"?>
<paths>
    <cache-path name="share" path="share/" />
    <cache-path name="apk" path="apk/" />
</paths>
`;

    f['app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml'] = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/icon_bg" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`;

    f[pfad + 'MainActivity.kt'] = mainActivity(c);
    if (c.extras) f[pfad + 'RmBridge.kt'] = rmBridge(c);

    f['.github/workflows/apk.yml'] = workflow(c);

    f['README.md'] = `# ${c.app}

Android-App aus einer HTML-Datei, angelegt mit dem **Repo Manager**.

- Die Web-App liegt in \`app/src/main/assets/www/index.html\` (weitere Dateien im selben Ordner).
- Jedes Hochladen auf \`${c.branch}\` baut über GitHub Actions eine signierte APK und veröffentlicht sie unter **Releases**.
- Installieren: APK aus der neuesten Version laden, antippen, „Installieren“ bzw. „Aktualisieren“.
- Der Signatur-Schlüssel wird beim ersten Build angelegt und in \`app/keystore/\` gespeichert – nicht löschen, sonst lassen sich Updates nicht mehr installieren.
`;
    return f;
  }

  function mainActivity(c) {
    return `package ${c.paket}

import android.Manifest
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import java.io.File
import java.io.FileOutputStream

/**
 * ${c.app} – die Web-App (assets/www/index.html) läuft in einer eingebauten Web-Ansicht.
 * Android übernimmt: Dateien wählen, Dateien speichern (Ordner „Downloads“), Drucken / PDF,
 * Standort, Links im Browser öffnen.
 */
class MainActivity : AppCompatActivity() {

    lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var geoCallback: GeolocationPermissions.Callback? = null
    private var geoOrigin: String? = null

    private val fileLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val cb = fileCallback
        fileCallback = null
        val uris = ArrayList<Uri>()
        val d = r.data
        if (r.resultCode == RESULT_OK && d != null) {
            val clip = d.clipData
            if (clip != null) {
                for (i in 0 until clip.itemCount) uris.add(clip.getItemAt(i).uri)
            } else {
                d.data?.let { uris.add(it) }
            }
        }
        cb?.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
    }

    private val geoLauncher = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { res ->
        val ok = res.values.any { it }
        geoCallback?.invoke(geoOrigin, ok, false)
        geoCallback = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        web = WebView(this)
        setContentView(web)

        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            setGeolocationEnabled(true)
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            setSupportMultipleWindows(false)${c.extras ? '' : `
            textZoom = 100`}
        }
        web.addJavascriptInterface(AppBridge(), "AndroidBridge")${c.extras ? `
        web.addJavascriptInterface(RmBridge(this), "RM")` : ''}

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, req: WebResourceRequest): WebResourceResponse? =
                loader.shouldInterceptRequest(req.url)

            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val u = req.url
                if (u.host == "appassets.androidplatform.net") return false
                openExternal(u)
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                view.evaluateJavascript(SHIM, null)
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                val i = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                }
                return try {
                    fileLauncher.launch(Intent.createChooser(i, "Datei wählen"))
                    true
                } catch (e: Exception) {
                    fileCallback = null
                    false
                }
            }

            override fun onGeolocationPermissionsShowPrompt(origin: String?, callback: GeolocationPermissions.Callback?) {
                val fein = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_FINE_LOCATION)
                val grob = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_COARSE_LOCATION)
                if (fein == PackageManager.PERMISSION_GRANTED || grob == PackageManager.PERMISSION_GRANTED) {
                    callback?.invoke(origin, true, false)
                } else {
                    geoCallback = callback
                    geoOrigin = origin
                    geoLauncher.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else finish()
            }
        })

        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
    }

    override fun onPause() {
        web.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    fun toast(msg: String) = runOnUiThread { Toast.makeText(this, msg, Toast.LENGTH_SHORT).show() }

    fun openExternal(u: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Exception) {
            toast("Öffnen nicht möglich")
        }
    }

    /** In der Web-App als window.AndroidBridge erreichbar */
    inner class AppBridge {

        /** Datei (Base64) im Ordner „Downloads“ speichern */
        @JavascriptInterface
        fun saveFile(name: String, mime: String, base64: String): Boolean {
            return try {
                val data = Base64.decode(base64, Base64.DEFAULT)
                if (Build.VERSION.SDK_INT >= 29) {
                    val v = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, name)
                        put(MediaStore.Downloads.MIME_TYPE, mime)
                        put(MediaStore.Downloads.IS_PENDING, 1)
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v) ?: return false
                    contentResolver.openOutputStream(uri)?.use { it.write(data) } ?: return false
                    v.clear()
                    v.put(MediaStore.Downloads.IS_PENDING, 0)
                    contentResolver.update(uri, v, null, null)
                } else {
                    val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                    if (!dir.exists()) dir.mkdirs()
                    FileOutputStream(File(dir, name)).use { it.write(data) }
                }
                toast("Gespeichert in „Downloads“: " + name)
                true
            } catch (e: Exception) {
                toast("Speichern fehlgeschlagen")
                false
            }
        }

        /** Android-Druckdialog (WLAN-Drucker oder „Als PDF speichern“) */
        @JavascriptInterface
        fun print(title: String?) {
            runOnUiThread {
                try {
                    val pm = getSystemService(Context.PRINT_SERVICE) as PrintManager
                    val name = title?.takeIf { it.isNotBlank() } ?: "Dokument"
                    pm.print(name, web.createPrintDocumentAdapter(name), PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build())
                } catch (e: Exception) {
                    toast("Drucken nicht möglich")
                }
            }
        }

        /** Text mit einer anderen App teilen (Mail, Messenger …) */
        @JavascriptInterface
        fun shareText(text: String) {
            runOnUiThread {
                try {
                    val i = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
                    startActivity(Intent.createChooser(i, "Teilen"))
                } catch (_: Exception) {
                    toast("Teilen nicht möglich")
                }
            }
        }

        /** Text in die Zwischenablage */
        @JavascriptInterface
        fun copyText(text: String) {
            runOnUiThread {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("Text", text))
                toast("Kopiert")
            }
        }

        /** Adresse im Browser bzw. passender App öffnen (https, mailto, tel …) */
        @JavascriptInterface
        fun openUrl(url: String) {
            runOnUiThread { openExternal(Uri.parse(url)) }
        }

        @JavascriptInterface
        fun appVersion(): String = try {
            packageManager.getPackageInfo(packageName, 0).versionName ?: ""
        } catch (_: Exception) {
            ""
        }
    }

    companion object {
        /** Kleine Hilfe für die Web-App: Drucken und Datei-Downloads laufen über Android */
        const val SHIM = """(function(){
  if (window.__appShim) return; window.__appShim = true;
  var B = window.AndroidBridge; if (!B) return;
  window.print = function(){ try { B.print(document.title || 'Dokument'); } catch (e) {} };
  var rv = URL.revokeObjectURL.bind(URL);
  URL.revokeObjectURL = function(u){ setTimeout(function(){ rv(u); }, 60000); };
  function save(a){
    var h = a.href || '';
    if (!/^(blob:|data:)/i.test(h)) return false;
    var n = a.getAttribute('download') || 'datei';
    fetch(h).then(function(r){ return r.blob(); }).then(function(b){
      var fr = new FileReader();
      fr.onload = function(){ B.saveFile(n, b.type || 'application/octet-stream', String(fr.result).split(',')[1] || ''); };
      fr.readAsDataURL(b);
    }).catch(function(){});
    return true;
  }
  var oc = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function(){ if (this.hasAttribute('download') && save(this)) return; return oc.apply(this, arguments); };
  document.addEventListener('click', function(e){ var t = e.target; var a = t && t.closest ? t.closest('a[download]') : null; if (a && save(a)) e.preventDefault(); }, true);
})();"""
    }
}
`;
  }

  function rmBridge(c) {
    return `package ${c.paket}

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
`;
  }

  function workflow(c) {
    const cn = (c.app.replace(/[^A-Za-z0-9 ]/g, '').trim() || 'App');
    const apk = c.apk;
    return `name: APK bauen

on:
  push:
    branches: [ ${c.branch} ]
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: apk-bau
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "17"

      - name: Signatur-Schlüssel anlegen (nur beim ersten Build)
        env:
          REF: \${{ github.ref_name }}
        run: |
          if [ ! -f app/keystore/release.jks ]; then
            mkdir -p app/keystore
            keytool -genkeypair -keystore app/keystore/release.jks -storepass ${PASSWORT} -keypass ${PASSWORT} -alias app -keyalg RSA -keysize 2048 -validity 36500 -dname "CN=${cn}, O=Burkhard"
            git config user.name "github-actions[bot]"
            git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
            git add app/keystore/release.jks
            git commit -m "Signatur-Schlüssel angelegt [skip ci]"
            ok=0
            for i in 1 2 3; do
              if git push origin HEAD:$REF; then ok=1; break; fi
              sleep 3
              git pull --rebase origin $REF || true
            done
            if [ $ok != 1 ]; then echo "Schlüssel konnte nicht gespeichert werden"; exit 1; fi
          fi

      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: "8.9"

      - name: App bauen
        run: gradle :app:assembleRelease --no-daemon --stacktrace

      - name: APK umbenennen
        run: |
          mkdir -p out
          cp app/build/outputs/apk/release/app-release.apk out/${apk}-1.0.\${{ github.run_number }}.apk

      - name: Version veröffentlichen
        uses: softprops/action-gh-release@v2
        with:
          tag_name: v1.0.\${{ github.run_number }}
          name: '${yamlText(c.app)} 1.0.\${{ github.run_number }}'
          body: |
            📲 **[APK direkt herunterladen](https://github.com/\${{ github.repository }}/releases/download/v1.0.\${{ github.run_number }}/${apk}-1.0.\${{ github.run_number }}.apk)**

            **Installieren:** Link auf dem Handy öffnen → heruntergeladene Datei antippen → „Installieren“ bzw. „Aktualisieren“. Beim ersten Mal „Unbekannte Apps installieren“ erlauben.

            _Privates Repository: Der Link funktioniert, wenn du im Browser bei GitHub angemeldet bist._

            Änderung: \${{ github.event.head_commit.message || 'manuell gestartet' }}

            Immer die neueste Version: https://github.com/\${{ github.repository }}/releases/latest
          files: out/*.apk
          make_latest: true
`;
  }

  /**
   * Liefert die Dateien für einen Commit: [{ path, b64 }]
   * opts.shell  – Android-Hülle (Gradle, Kotlin, Workflow …)
   * opts.html   – index.html als Base64
   * opts.extra  – weitere Dateien für den www-Ordner [{ name, b64 }]
   * opts.icons  – { fg, www, legacy: { mdpi, hdpi, xhdpi, xxhdpi, xxxhdpi } } als Base64-PNG
   */
  function dateien(cfg, opts) {
    const c = config(cfg);
    const out = [];
    const add = (path, text) => out.push({ path, b64: b64text(text) });
    if (opts.shell) {
      const s = shell(c);
      Object.keys(s).forEach(p => add(p, s[p]));
    }
    if (opts.shell || opts.name) {
      const s = shell(c);
      add('app/src/main/res/values/strings.xml', s['app/src/main/res/values/strings.xml']);
      add('.github/workflows/apk.yml', s['.github/workflows/apk.yml']);
    }
    if (opts.html) out.push({ path: 'app/src/main/assets/www/index.html', b64: opts.html });
    (opts.extra || []).forEach(e => {
      const n = String(e.name).replace(/^[\/.]+/, '').replace(/\.\.+/g, '.');
      if (n && n !== 'index.html') out.push({ path: 'app/src/main/assets/www/' + n, b64: e.b64 });
    });
    if (opts.icons) {
      add('app/src/main/res/values/icon_bg.xml', `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="icon_bg">${c.iconBg}</color>
</resources>
`);
      out.push({ path: 'app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png', b64: opts.icons.fg });
      Object.keys(opts.icons.legacy || {}).forEach(d => out.push({ path: `app/src/main/res/mipmap-${d}/ic_launcher.png`, b64: opts.icons.legacy[d] }));
      if (opts.icons.www) out.push({ path: 'app/src/main/assets/www/icon.png', b64: opts.icons.www });
    }
    const json = { app: c.app, paket: c.paket, apk: c.apk, branch: c.branch, iconBg: c.iconBg, extras: c.extras, vorlage: c.vorlage, erstellt: c.erstellt };
    add('.repo-manager.json', JSON.stringify(json, null, 2) + '\n');
    // doppelte Pfade: letzte gewinnt
    const seen = new Map();
    out.forEach(f => seen.set(f.path, f));
    return Array.from(seen.values());
  }

  const api = { VERSION: VORLAGE_VERSION, slug, paketName, config, dateien, b64text,
    ICON_GROESSEN: { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Vorlage = api;
})(typeof window !== 'undefined' ? window : globalThis);
