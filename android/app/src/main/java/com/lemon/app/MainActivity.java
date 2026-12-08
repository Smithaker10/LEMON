package com.lemon.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

public class MainActivity extends BridgeActivity {
    private static final Set<String> TRUSTED_ORIGINS = new HashSet<>(Arrays.asList(
        "https://localhost",
        "capacitor://localhost",
        "https://smithaker10.github.io"
    ));

    private PermissionRequest pendingWebPermissionRequest;
    private List<String> pendingGrantedWebResources = new ArrayList<>();
    private ActivityResultLauncher<String[]> runtimePermissionLauncher;

    private boolean isTrustedOrigin(Uri origin) {
        if (origin == null) return false;
        String scheme = origin.getScheme() == null ? "" : origin.getScheme().toLowerCase();
        String host = origin.getHost() == null ? "" : origin.getHost().toLowerCase();
        String normalized = scheme + "://" + host;
        return TRUSTED_ORIGINS.contains(normalized);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        runtimePermissionLauncher = registerForActivityResult(
            new ActivityResultContracts.RequestMultiplePermissions(),
            results -> {
                PermissionRequest req = pendingWebPermissionRequest;
                List<String> requestedResources = new ArrayList<>(pendingGrantedWebResources);
                pendingWebPermissionRequest = null;
                pendingGrantedWebResources.clear();
                if (req == null) return;

                List<String> granted = new ArrayList<>();
                for (String res : requestedResources) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                            && Boolean.TRUE.equals(results.get(Manifest.permission.CAMERA))) {
                        granted.add(res);
                    } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                            && Boolean.TRUE.equals(results.get(Manifest.permission.RECORD_AUDIO))) {
                        granted.add(res);
                    }
                }
                if (granted.isEmpty()) {
                    req.deny();
                } else {
                    req.grant(granted.toArray(new String[0]));
                }
            }
        );

        if (getBridge() != null && getBridge().getWebView() != null) {
            if (!BuildConfig.ENABLE_SELF_UPDATE) {
                WebSettings settings = getBridge().getWebView().getSettings();
                settings.setUserAgentString(settings.getUserAgentString() + " DLN-PlayStore");
            }

            // Preserve Capacitor's BridgeWebChromeClient (file chooser, geolocation, alerts)
            // while enforcing strict origin & resource checks on WebView media requests.
            getBridge().getWebView().setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> {
                        if (!isTrustedOrigin(request.getOrigin())) {
                            request.deny();
                            return;
                        }

                        List<String> allowedWebResources = new ArrayList<>();
                        List<String> missingAndroidPerms = new ArrayList<>();

                        for (String res : request.getResources()) {
                            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                                allowedWebResources.add(res);
                                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                                        != PackageManager.PERMISSION_GRANTED) {
                                    missingAndroidPerms.add(Manifest.permission.CAMERA);
                                }
                            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                                allowedWebResources.add(res);
                                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                                        != PackageManager.PERMISSION_GRANTED) {
                                    missingAndroidPerms.add(Manifest.permission.RECORD_AUDIO);
                                }
                            }
                        }

                        if (allowedWebResources.isEmpty()) {
                            request.deny();
                            return;
                        }

                        if (missingAndroidPerms.isEmpty()) {
                            request.grant(allowedWebResources.toArray(new String[0]));
                        } else {
                            if (pendingWebPermissionRequest != null) {
                                pendingWebPermissionRequest.deny();
                            }
                            pendingWebPermissionRequest = request;
                            pendingGrantedWebResources = allowedWebResources;
                            runtimePermissionLauncher.launch(missingAndroidPerms.toArray(new String[0]));
                        }
                    });
                }
            });
        }

        // Link Android hardware back button to in-app navigation
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "(function(){ return window.__lemonHandleBack ? !!window.__lemonHandleBack() : false; })()",
                        result -> {
                            if ("true".equals(result)) {
                                return;
                            }
                            if (getBridge().getWebView().canGoBack()) {
                                getBridge().getWebView().goBack();
                            } else {
                                moveTaskToBack(true);
                            }
                        }
                    );
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }
}
