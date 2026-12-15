package app.melodic.player;

import android.graphics.Color;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MelodicAudioPlugin.class);
        super.onCreate(savedInstanceState);

        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.parseColor("#070708"));

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.setBackgroundColor(Color.parseColor("#070708"));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
            }
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setAllowFileAccess(true);
            settings.setAllowContentAccess(true);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

            final String webUserAgent = settings.getUserAgentString();
            webView.setWebViewClient(new BridgeWebViewClient(this.bridge) {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    if (
                        request != null &&
                        "GET".equalsIgnoreCase(request.getMethod()) &&
                        request.getUrl() != null
                    ) {
                        String urlStr = request.getUrl().toString();
                        if (urlStr.matches("^https://www\\.youtube(?:-nocookie)?\\.com/embed/.*")) {
                            WebResourceResponse ytResp = fetchYouTubeEmbedWithReferer(urlStr, webUserAgent);
                            if (ytResp != null) {
                                return ytResp;
                            }
                        }
                    }
                    return super.shouldInterceptRequest(view, request);
                }
            });
        }
    }

    private WebResourceResponse fetchYouTubeEmbedWithReferer(String urlStr, String userAgent) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(7000);
            conn.setInstanceFollowRedirects(true);
            if (userAgent != null && !userAgent.isEmpty()) {
                conn.setRequestProperty("User-Agent", userAgent);
            }
            conn.setRequestProperty("Referer", "https://www.youtube.com/");
            conn.setRequestProperty("Origin", "https://www.youtube.com");
            conn.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
            conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9,es;q=0.8");

            int status = conn.getResponseCode();
            if (status < 200 || status >= 400) {
                return null;
            }

            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            try (InputStream is = conn.getInputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) != -1) {
                    baos.write(buf, 0, n);
                }
            }
            byte[] bodyBytes = baos.toByteArray();

            String contentType = conn.getContentType();
            String mimeType = "text/html";
            String encoding = "UTF-8";
            if (contentType != null && !contentType.isEmpty()) {
                String[] parts = contentType.split(";");
                mimeType = parts[0].trim();
                for (int i = 1; i < parts.length; i++) {
                    String p = parts[i].trim();
                    if (p.toLowerCase(Locale.ROOT).startsWith("charset=")) {
                        encoding = p.substring(8).trim();
                    }
                }
            }

            if (mimeType.toLowerCase(Locale.ROOT).contains("text/html")) {
                String html = new String(bodyBytes, StandardCharsets.UTF_8);
                String refShim = "<script>try{Object.defineProperty(document,'referrer',{get:function(){return 'https://www.youtube.com/';}});}catch(e){}</script>";
                html = html.replaceFirst("(?i)<head>", "<head>" + refShim);
                bodyBytes = html.getBytes(StandardCharsets.UTF_8);
                encoding = "UTF-8";
            }

            Map<String, String> respHeaders = new HashMap<>();
            for (Map.Entry<String, List<String>> e : conn.getHeaderFields().entrySet()) {
                String key = e.getKey();
                if (key == null || e.getValue() == null || e.getValue().isEmpty()) continue;
                String lower = key.toLowerCase(Locale.ROOT);
                if (
                    "x-frame-options".equals(lower) ||
                    "content-security-policy".equals(lower) ||
                    "content-length".equals(lower) ||
                    "content-encoding".equals(lower) ||
                    "transfer-encoding".equals(lower)
                ) {
                    continue;
                }
                respHeaders.put(key, e.getValue().get(0));
            }
            respHeaders.put("Access-Control-Allow-Origin", "*");

            String reason = conn.getResponseMessage();
            if (reason == null || reason.isEmpty()) reason = "OK";
            return new WebResourceResponse(
                mimeType,
                encoding,
                status,
                reason,
                respHeaders,
                new ByteArrayInputStream(bodyBytes)
            );
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    @Override
    public void onPause() {
        super.onPause();
        keepWebAudioAliveIfPlaying();
    }

    @Override
    public void onStop() {
        super.onStop();
        keepWebAudioAliveIfPlaying();
    }

    private void keepWebAudioAliveIfPlaying() {
        if (MediaPlaybackService.isPlaybackActive && this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.onResume();
            webView.resumeTimers();
        }
    }
}
