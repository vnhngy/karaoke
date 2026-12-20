package io.github.vnhngy.karapro.remote

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout

/**
 * KaraPro Fernbedienung: zeigt die Fernbedienungs-Seite der Web-App im Vollbild.
 * Die Seite selbst kommt immer aktuell von GitHub Pages, die App ist nur die Hülle.
 */
class MainActivity : Activity() {

    private lateinit var web: WebView
    private val startUrl = "https://vnhngy.github.io/karaoke/?remote=1&app=1"
    private val host = "vnhngy.github.io"

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val root = FrameLayout(this)
        root.setBackgroundColor(Color.rgb(7, 9, 8))
        web = WebView(this)
        web.setBackgroundColor(Color.rgb(7, 9, 8))
        root.addView(web, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        setContentView(root)

        // Systemleisten (Uhr oben, Navigation unten) nicht überdecken
        root.setOnApplyWindowInsetsListener { v, insets ->
            @Suppress("DEPRECATION")
            v.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
            insets
        }

        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true        // Schlüssel und Raumcode bleiben gespeichert
            mediaPlaybackRequiresUserGesture = false
            userAgentString = "$userAgentString KaraProRemote/1"
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                if (uri.host == host) return false
                // Andere Links im normalen Browser öffnen
                try { startActivity(Intent(Intent.ACTION_VIEW, uri)) } catch (_: Exception) {}
                return true
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) showOffline()
            }
        }
        if (savedInstanceState != null) web.restoreState(savedInstanceState) else web.loadUrl(startUrl)
    }

    private fun showOffline() {
        val html = """
            <html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#070908;color:#eaf3ee;font-family:sans-serif;text-align:center">
            <div><h2>Keine Internetverbindung</h2><p style="color:#86a095">No internet connection · Không có kết nối internet</p>
            <button onclick="location.href='$startUrl'" style="margin-top:16px;padding:14px 28px;border:0;border-radius:999px;background:#35e38b;font-size:17px;font-weight:700">Erneut versuchen</button></div></body></html>
        """.trimIndent()
        web.loadDataWithBaseURL(startUrl, html, "text/html", "utf-8", null)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }
}
