package com.chatterbox.secure;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.util.ArrayList;
import java.util.List;

public final class MainActivity extends Activity {
    private static final int LOCATION_PERMISSION_REQUEST = 42;
    private static final int MEDIA_PERMISSION_REQUEST = 43;

    private WebView webView;
    private String pendingLocationOrigin;
    private GeolocationPermissions.Callback pendingLocationCallback;
    private PermissionRequest pendingMediaPermissionRequest;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        webView.setBackgroundColor(0xFF111819);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, false);

        webView.addJavascriptInterface(new SecureWindowBridge(), "ChatterboxAndroid");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri target = request.getUrl();
                Uri appOrigin = Uri.parse(getString(R.string.chatterbox_url));
                boolean sameOrigin = target.getScheme() != null
                    && target.getScheme().equalsIgnoreCase(appOrigin.getScheme())
                    && target.getHost() != null
                    && target.getHost().equalsIgnoreCase(appOrigin.getHost())
                    && target.getPort() == appOrigin.getPort();
                if (sameOrigin) return false;

                if ("https".equalsIgnoreCase(target.getScheme()) || "http".equalsIgnoreCase(target.getScheme())) {
                    startActivity(new Intent(Intent.ACTION_VIEW, target));
                }
                return true;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (!isTrustedOrigin(origin)) {
                    callback.invoke(origin, false, false);
                    return;
                }
                if (hasLocationPermission()) {
                    callback.invoke(origin, true, false);
                    return;
                }
                pendingLocationOrigin = origin;
                pendingLocationCallback = callback;
                requestPermissions(
                    new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION},
                    LOCATION_PERMISSION_REQUEST
                );
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                if (!isTrustedOrigin(request.getOrigin().toString())) {
                    request.deny();
                    return;
                }

                List<String> missingPermissions = new ArrayList<>();
                for (String resource : request.getResources()) {
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)
                        && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                        missingPermissions.add(Manifest.permission.RECORD_AUDIO);
                    }
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)
                        && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                        missingPermissions.add(Manifest.permission.CAMERA);
                    }
                }

                if (missingPermissions.isEmpty()) {
                    request.grant(request.getResources());
                    return;
                }
                pendingMediaPermissionRequest = request;
                requestPermissions(missingPermissions.toArray(new String[0]), MEDIA_PERMISSION_REQUEST);
            }
        });

        setContentView(webView);
        if (savedInstanceState == null) {
            webView.loadUrl(getString(R.string.chatterbox_url));
        } else {
            webView.restoreState(savedInstanceState);
        }
    }

    private boolean isTrustedOrigin(String origin) {
        Uri candidate = Uri.parse(origin);
        Uri appOrigin = Uri.parse(getString(R.string.chatterbox_url));
        return candidate.getScheme() != null
            && candidate.getScheme().equalsIgnoreCase(appOrigin.getScheme())
            && candidate.getHost() != null
            && candidate.getHost().equalsIgnoreCase(appOrigin.getHost())
            && candidate.getPort() == appOrigin.getPort();
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == MEDIA_PERMISSION_REQUEST && pendingMediaPermissionRequest != null) {
            List<String> grantedResources = new ArrayList<>();
            for (String resource : pendingMediaPermissionRequest.getResources()) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)
                    && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    grantedResources.add(resource);
                }
                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)
                    && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    grantedResources.add(resource);
                }
            }
            if (grantedResources.isEmpty()) {
                pendingMediaPermissionRequest.deny();
            } else {
                pendingMediaPermissionRequest.grant(grantedResources.toArray(new String[0]));
            }
            pendingMediaPermissionRequest = null;
            return;
        }
        if (requestCode != LOCATION_PERMISSION_REQUEST || pendingLocationCallback == null) return;

        boolean granted = hasLocationPermission();
        pendingLocationCallback.invoke(pendingLocationOrigin, granted, false);
        pendingLocationCallback = null;
        pendingLocationOrigin = null;
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (webView != null) webView.saveState(state);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        if (pendingMediaPermissionRequest != null) {
            pendingMediaPermissionRequest.deny();
            pendingMediaPermissionRequest = null;
        }
        if (webView != null) {
            webView.removeJavascriptInterface("ChatterboxAndroid");
            webView.destroy();
        }
        super.onDestroy();
    }

    private final class SecureWindowBridge {
        @JavascriptInterface
        public boolean supportsSecureWindow() {
            return true;
        }

        @JavascriptInterface
        public void setSensitiveScreen(boolean enabled) {
            runOnUiThread(() -> {
                if (enabled) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                }
            });
        }
    }
}
