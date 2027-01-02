package io.github.vnhngy.karapro.remote

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout

/**
 * KaraPro-Hülle: zeigt die Web-App im Vollbild. Welche Seite (Fernbedienung oder Bühne)
 * steht in res/values/strings.xml der jeweiligen Variante (remote / buehne).
 * Die Seite selbst kommt immer aktuell von GitHub Pages, die App ist nur die Hülle.
 */
class MainActivity : Activity() {

    private lateinit var web: WebView
    private lateinit var root: FrameLayout
    private val startUrl by lazy { getString(R.string.start_url) }
    private var fullView: View? = null
    private var fullCallback: WebChromeClient.CustomViewCallback? = null
    private var camRequest: PermissionRequest? = null
    private val host = "vnhngy.github.io"

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (resources.getBoolean(R.bool.keep_screen_on)) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        root = FrameLayout(this)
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
            userAgentString = "$userAgentString ${getString(R.string.ua_tag)}"
        }
        // Vollbild-Knopf der Bühne: Video über den ganzen Bildschirm legen
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                if (fullView != null) { callback.onCustomViewHidden(); return }
                fullView = view; fullCallback = callback
                view.setBackgroundColor(Color.BLACK)
                root.addView(view, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
                @Suppress("DEPRECATION")
                window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            }
            // QR-Scanner der Handy-App. Die anderen Apps haben kein Kamera-Recht im Manifest: dort lehnt Android sofort ab
            override fun onPermissionRequest(request: PermissionRequest) {
                if (request.origin.host != host || PermissionRequest.RESOURCE_VIDEO_CAPTURE !in request.resources) { request.deny(); return }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { allowCamera(request); return }
                camRequest?.deny(); camRequest = request
                requestPermissions(arrayOf(Manifest.permission.CAMERA), CAM)
            }
            override fun onPermissionRequestCanceled(request: PermissionRequest) { if (camRequest == request) camRequest = null }
            override fun onHideCustomView() { leaveFullscreen() }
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

    private fun allowCamera(r: PermissionRequest) = r.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != CAM) return
        val r = camRequest ?: return; camRequest = null
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) allowCamera(r) else r.deny()
    }

    private companion object { const val CAM = 1 }

    private fun leaveFullscreen() {
        val v = fullView ?: return
        root.removeView(v); fullView = null
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_VISIBLE
        fullCallback?.onCustomViewHidden(); fullCallback = null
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
        if (fullView != null) { leaveFullscreen(); return }
        if (web.canGoBack()) web.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }
}
