package com.tonymalak.fitnesscoach;

import android.annotation.SuppressLint;
import android.content.ContentValues;
import android.content.Intent;
import androidx.core.content.ContextCompat;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.WebViewAssetLoader;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * A native shell around the training app.
 *
 * The page is not loaded from file://, where browsers block IndexedDB — it is
 * served through WebViewAssetLoader on https://appassets.androidplatform.net,
 * a secure origin. That is what lets the app keep its logs on the device while
 * still running entirely from the APK, with no server and no network.
 */
public class MainActivity extends ComponentActivity {

    private static final String ORIGIN = "appassets.androidplatform.net";
    private static final String APP_URL =
            "https://" + ORIGIN + "/assets/web/index.html?shell=android";

    private WebView webView;

    /** Held between onShowFileChooser and the picker returning. */
    @Nullable
    private ValueCallback<Uri[]> pendingFileChooser;
    private ActivityResultLauncher<String> filePicker;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        filePicker = registerForActivityResult(
                new ActivityResultContracts.GetContent(),
                uri -> {
                    if (pendingFileChooser == null) return;
                    pendingFileChooser.onReceiveValue(uri == null ? null : new Uri[]{uri});
                    pendingFileChooser = null;
                });

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .setDomain(ORIGIN)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView = new WebView(this);
        webView.setBackgroundColor(ContextCompat.getColor(this, R.color.app_background));
        webView.setOverScrollMode(WebView.OVER_SCROLL_NEVER);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);      // localStorage and IndexedDB
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);       // nothing is loaded from file://
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        // The layout is already sized for a phone; system font scaling on top of
        // it pushes the set-logging controls off screen.
        s.setTextZoom(100);

        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                // Everything in this app is local. Anything else is not ours to load.
                return !ORIGIN.equals(url.getHost());
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view,
                                             ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                // Without this a WebView ignores <input type="file"> entirely,
                // which would leave "Import backup" doing nothing at all.
                if (pendingFileChooser != null) pendingFileChooser.onReceiveValue(null);
                pendingFileChooser = callback;
                try {
                    filePicker.launch("*/*");
                    return true;
                } catch (Exception e) {
                    pendingFileChooser = null;
                    return false;
                }
            }
        });

        webView.addJavascriptInterface(new Bridge(), "AndroidShell");

        // The WebView sits inside a plain container, and the insets are applied to
        // the CONTAINER rather than to the WebView. Padding a WebView directly does
        // not reliably shrink its viewport, so the page's bottom tab bar ends up
        // under the gesture pill; padding the parent lays the WebView out smaller,
        // which works everywhere.
        FrameLayout root = new FrameLayout(this);
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);

        // targetSdk 37 draws edge to edge, so inset for the system bars here and
        // let the page's own safe-area rules go to zero. The keyboard inset is
        // folded in so the set-entry fields stay visible while typing.
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, windowInsets) -> {
            Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
            return WindowInsetsCompat.CONSUMED;
        });

        if (savedInstanceState == null) {
            webView.loadUrl(APP_URL);
        } else {
            webView.restoreState(savedInstanceState);
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (pendingFileChooser != null) {
            pendingFileChooser.onReceiveValue(null);
            pendingFileChooser = null;
        }
        super.onDestroy();
    }

    /**
     * The page's only native entry point. Exposed because a WebView ignores
     * <a download> on a blob: URL, so the backup export has no other way to put
     * a file where the user can reach it — and that export is the only copy of
     * the training logs outside the app.
     */
    private final class Bridge {

        @JavascriptInterface
        public void saveText(String filename, String mimeType, String content) {
            String safe = sanitize(filename);
            try {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                values.put(MediaStore.MediaColumns.MIME_TYPE,
                        mimeType == null || mimeType.isEmpty() ? "application/json" : mimeType);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);

                Uri target = getContentResolver()
                        .insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (target == null) throw new IOException("Downloads folder refused the file");

                try (OutputStream out = getContentResolver().openOutputStream(target)) {
                    if (out == null) throw new IOException("could not open the file for writing");
                    out.write(content.getBytes(StandardCharsets.UTF_8));
                    out.flush();
                }
                toast(getString(R.string.saved_to_downloads, safe));
            } catch (Exception e) {
                String why = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
                toast(getString(R.string.save_failed, why));
            }
        }

        /**
         * "Send to coach": hands text to the phone's share sheet, so it can go
         * to the Claude app, a message, an email, or anywhere else that takes
         * text. The page builds the text; nothing is sent until an app is
         * picked there.
         */
        @JavascriptInterface
        public void shareText(String subject, String text) {
            runOnUiThread(() -> {
                try {
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType("text/plain");
                    send.putExtra(Intent.EXTRA_SUBJECT, subject == null ? "" : subject);
                    send.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
                    startActivity(Intent.createChooser(send, "Send to your coach"));
                } catch (Exception e) {
                    String why = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
                    Toast.makeText(MainActivity.this, "Could not open the share list: " + why, Toast.LENGTH_LONG).show();
                }
            });
        }

        /** Keeps a page-supplied name from escaping the Downloads folder. */
        private String sanitize(String name) {
            if (name == null || name.isEmpty()) return "fitness-coach-backup.json";
            String cleaned = name.replaceAll("[^A-Za-z0-9._-]", "_");
            return cleaned.isEmpty() ? "fitness-coach-backup.json" : cleaned;
        }

        private void toast(String message) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, message, Toast.LENGTH_LONG).show());
        }
    }
}
