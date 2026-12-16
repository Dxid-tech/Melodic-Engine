package app.melodic.player;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MelodicNativeApi {

    private static final String MOBILE_UA =
        "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

    private static volatile String cachedVisitorData = "";
    private static volatile long visitorDataExpiresAt = 0L;

    private static final String YTM_ORIGIN = "https://music.youtube.com";
    private static final String YTM_SONGS_FILTER = "EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D";
    private static final String YTM_ARTISTS_FILTER = "EgWKAQIgAWoMEA4QChADEAQQCRAF";
    private static final String YTM_UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0";


    private MelodicNativeApi() {}

    public static final class ApiResult {
        public final int status;
        public final String body;

        public ApiResult(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    public static ApiResult handleApiRequest(
        String pathWithQuery,
        String method,
        JSONObject headers,
        String body
    ) {
        try {
            String path = pathWithQuery;
            String query = "";
            int qIdx = pathWithQuery.indexOf('?');
            if (qIdx >= 0) {
                path = pathWithQuery.substring(0, qIdx);
                query = pathWithQuery.substring(qIdx + 1);
            }
            Map<String, String> params = parseQuery(query);

            if ("/api/health".equals(path)) {
                return new ApiResult(200, "{\"ok\":true}");
            }
            if ("/api/search".equals(path)) {
                String q = trimOrEmpty(params.get("q"));
                if (q.isEmpty()) return new ApiResult(200, "{\"tracks\":[]}");
                JSONArray tracks = searchYtMusic(q);
                JSONObject out = new JSONObject();
                out.put("tracks", tracks);
                return new ApiResult(200, out.toString());
            }
            if ("/api/plugin-fetch".equals(path)) {
                return pluginFetch(body);
            }
            if ("/api/ytm-library".equals(path)) {
                return ytmLibrary(body);
            }
            if ("/api/search-collections".equals(path)) {
                String q = trimOrEmpty(params.get("q"));
                boolean artists = "artists".equals(params.get("type"));
                JSONObject out = new JSONObject();
                out.put("items", q.isEmpty() ? new JSONArray() : searchYtMusicCollections(q, artists));
                return new ApiResult(200, out.toString());
            }
            if ("/api/yt-audio".equals(path)) {
                String videoId = trimOrEmpty(params.get("videoId"));
                if (!videoId.matches("^[\\w-]{11}$")) {
                    return new ApiResult(400, "{\"error\":\"Invalid video ID\"}");
                }
                String url = resolveYtAudioUrl(videoId);
                JSONObject out = new JSONObject();
                out.put("url", url != null ? url : JSONObject.NULL);
                return new ApiResult(200, out.toString());
            }
            if ("/api/radio".equals(path)) {
                String videoId = trimOrEmpty(params.get("videoId"));
                String title = trimOrEmpty(params.get("title"));
                String artist = trimOrEmpty(params.get("artist"));
                String genre = trimOrEmpty(params.get("genre"));
                int limit = parseIntSafe(params.get("limit"), 36);
                int round = parseIntSafe(params.get("round"), 0);
                JSONArray tracks = fetchSongRadio(videoId, title, artist, genre, limit, round);
                JSONObject out = new JSONObject();
                out.put("tracks", tracks);
                return new ApiResult(200, out.toString());
            }
            if ("/api/playlist".equals(path)) {
                String rawUrl = trimOrEmpty(params.get("url"));
                String listId = trimOrEmpty(params.get("listId"));
                String seedVideoId = trimOrEmpty(params.get("videoId"));
                Matcher spMatch = Pattern
                    .compile("open\\.spotify\\.com/(?:intl-[a-z-]+/)?(playlist|album)/([a-zA-Z0-9]+)", Pattern.CASE_INSENSITIVE)
                    .matcher(rawUrl);
                if (spMatch.find()) {
                    JSONObject res = fetchSpotifyEmbed(spMatch.group(1).toLowerCase(Locale.ROOT), spMatch.group(2));
                    return new ApiResult(200, res.toString());
                }
                if (listId.isEmpty() || !listId.matches("^[\\w-]+$")) {
                    return new ApiResult(400, "{\"error\":\"Invalid playlist ID\"}");
                }
                JSONObject res = fetchYtMusicPlaylist(listId, seedVideoId);
                return new ApiResult(200, res.toString());
            }
            if ("/api/oembed".equals(path)) {
                String videoId = trimOrEmpty(params.get("videoId"));
                if (!videoId.matches("^[\\w-]{11}$")) {
                    return new ApiResult(400, "{\"error\":\"Invalid video ID\"}");
                }
                JSONObject out = fetchOembed(videoId);
                return new ApiResult(200, out.toString());
            }
            if ("/api/artwork".equals(path)) {
                String artist = trimOrEmpty(params.get("artist"));
                String title = trimOrEmpty(params.get("title"));
                String album = trimOrEmpty(params.get("album"));
                JSONObject out = fetchArtwork(artist, title, album);
                return new ApiResult(200, out.toString());
            }
            if ("/api/audio-meta".equals(path)) {
                String rawUrl = trimOrEmpty(params.get("url"));
                if (!isSafeExternalUrl(rawUrl)) {
                    return new ApiResult(400, "{\"error\":\"Invalid URL\"}");
                }
                JSONObject out = probeAudioMeta(rawUrl);
                return new ApiResult(200, out.toString());
            }
            if ("/api/fetch-text".equals(path) && "POST".equalsIgnoreCase(method)) {
                String target = "";
                if (body != null && !body.isEmpty()) {
                    JSONObject reqJson = new JSONObject(body);
                    target = trimOrEmpty(reqJson.optString("url", ""));
                }
                if (!isSafeExternalUrl(target)) {
                    return new ApiResult(400, "{\"error\":\"Invalid or unsafe URL\"}");
                }
                HttpResp resp = httpGet(target, null, 7000);
                if (resp.status < 200 || resp.status >= 300) {
                    return new ApiResult(resp.status > 0 ? resp.status : 502, "{\"error\":\"Failed to fetch resource\"}");
                }
                String text = resp.body != null ? resp.body : "";
                if (text.length() > 500000) text = text.substring(0, 500000);
                JSONObject out = new JSONObject();
                out.put("text", text);
                return new ApiResult(200, out.toString());
            }
            return new ApiResult(404, "{\"error\":\"Not found\"}");
        } catch (Exception e) {
            return new ApiResult(500, "{\"error\":\"Native API error\"}");
        }
    }

    private static String fetchVisitorData() {
        long now = System.currentTimeMillis();
        if (!cachedVisitorData.isEmpty() && now < visitorDataExpiresAt) {
            return cachedVisitorData;
        }
        try {
            JSONObject clientObj = new JSONObject();
            clientObj.put("clientName", "ANDROID_VR");
            clientObj.put("clientVersion", "1.56.21");
            clientObj.put("hl", "en");
            clientObj.put("gl", "US");
            JSONObject ctx = new JSONObject();
            ctx.put("client", clientObj);
            JSONObject payload = new JSONObject();
            payload.put("context", ctx);
            Map<String, String> hdr = new HashMap<>();
            hdr.put("Content-Type", "application/json");
            hdr.put("User-Agent", "com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L) gzip");
            HttpResp resp = httpPost("https://music.youtube.com/youtubei/v1/visitor_id?prettyPrint=false", payload.toString(), hdr, 1500);
            if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                JSONObject json = new JSONObject(resp.body);
                JSONObject rc = json.optJSONObject("responseContext");
                if (rc != null) {
                    String vd = trimOrEmpty(rc.optString("visitorData", ""));
                    if (!vd.isEmpty()) {
                        cachedVisitorData = vd;
                        visitorDataExpiresAt = now + 600_000L;
                        return vd;
                    }
                }
            }
        } catch (Exception ignored) {}
        return "";
    }

    private static String resolveYtAudioUrl(String videoId) {
        String visitorData = fetchVisitorData();
        // YouTube Music Innertube clients, called directly from the device's own IP
        String[][] clients = new String[][] {
            { "ANDROID_MUSIC", "7.27.52", "com.google.android.apps.youtube.music/7.27.52 (Linux; U; Android 14; en_US) gzip", "21" },
            { "ANDROID_VR", "1.56.21", "com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L) gzip", "28" },
            { "IOS_MUSIC", "7.27.0", "com.google.ios.youtubemusic/7.27.0 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)", "26" },
        };
        for (String[] c : clients) {
            try {
                JSONObject clientObj = new JSONObject();
                clientObj.put("clientName", c[0]);
                clientObj.put("clientVersion", c[1]);
                clientObj.put("hl", "en");
                clientObj.put("gl", "US");
                if (c[0].startsWith("ANDROID")) {
                    clientObj.put("androidSdkVersion", 34);
                }
                JSONObject ctx = new JSONObject();
                ctx.put("client", clientObj);
                JSONObject payload = new JSONObject();
                payload.put("videoId", videoId);
                payload.put("context", ctx);
                payload.put("contentCheckOk", true);
                payload.put("racyCheckOk", true);

                Map<String, String> hdr = new HashMap<>();
                hdr.put("Content-Type", "application/json");
                hdr.put("User-Agent", c[2]);
                hdr.put("X-YouTube-Client-Name", c[3]);
                hdr.put("X-YouTube-Client-Version", c[1]);
                if (!visitorData.isEmpty()) {
                    hdr.put("X-Goog-Visitor-Id", visitorData);
                }
                HttpResp resp = httpPost(YTM_ORIGIN + "/youtubei/v1/player?prettyPrint=false", payload.toString(), hdr, 2500);
                if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                    JSONObject data = new JSONObject(resp.body);
                    JSONObject streamingData = data.optJSONObject("streamingData");
                    if (streamingData != null) {
                        String best = pickBestAudioUrl(streamingData.optJSONArray("adaptiveFormats"));
                        if (best == null) {
                            best = pickBestAudioUrl(streamingData.optJSONArray("formats"));
                        }
                        if (best != null) return best;
                    }
                }
            } catch (Exception ignored) {}
        }
        return null;
    }

    private static String pickBestAudioUrl(JSONArray formats) {
        if (formats == null) return null;
        String bestUrl = null;
        int bestBitrate = -1;
        for (int i = 0; i < formats.length(); i++) {
            JSONObject f = formats.optJSONObject(i);
            if (f == null) continue;
            String url = f.optString("url", "");
            if (!isSafeExternalUrl(url)) continue;
            String mime = (f.optString("mimeType", "") + " " + f.optString("type", "")).toLowerCase(Locale.ROOT);
            if (!mime.isEmpty() && !mime.contains("audio")) continue;
            int br = f.optInt("bitrate", f.optInt("audioBitrate", 0));
            if (mime.contains("audio/mp4")) br += 10000;
            if (br > bestBitrate) {
                bestBitrate = br;
                bestUrl = url;
            }
        }
        return bestUrl;
    }

    // YouTube Music Innertube request (WEB_REMIX client)
    private static JSONObject ytmPost(String endpoint, JSONObject extra, int timeoutMs) throws Exception {
        JSONObject client = new JSONObject();
        client.put("clientName", "WEB_REMIX");
        client.put("clientVersion", "1.20241127.01.00");
        client.put("hl", "en");
        client.put("gl", "US");
        JSONObject ctx = new JSONObject();
        ctx.put("client", client);
        JSONObject payload = new JSONObject();
        payload.put("context", ctx);
        Iterator<String> keys = extra.keys();
        while (keys.hasNext()) {
            String k = keys.next();
            payload.put(k, extra.get(k));
        }
        Map<String, String> hdr = new HashMap<>();
        hdr.put("Content-Type", "application/json");
        hdr.put("User-Agent", YTM_UA);
        hdr.put("Accept-Language", "en-US,en;q=0.9,es;q=0.8");
        hdr.put("Origin", YTM_ORIGIN);
        hdr.put("Referer", YTM_ORIGIN + "/");
        HttpResp resp = httpPost(YTM_ORIGIN + "/youtubei/v1/" + endpoint + "?prettyPrint=false", payload.toString(), hdr, timeoutMs);
        if (resp.status < 200 || resp.status >= 300 || resp.body == null) return null;
        return new JSONObject(resp.body);
    }

    private static Map<String, String> ytmAuthHeaders(String cookie) throws Exception {
        Matcher m = Pattern.compile("(?:^|;\\s*)SAPISID=([^;]+)").matcher(cookie);
        String sapisid = m.find() ? m.group(1) : null;
        if (sapisid == null) {
            Matcher m3 = Pattern.compile("(?:^|;\\s*)__Secure-3PAPISID=([^;]+)").matcher(cookie);
            sapisid = m3.find() ? m3.group(1) : null;
        }
        if (sapisid == null) return null;
        long ts = System.currentTimeMillis() / 1000L;
        byte[] digest = MessageDigest.getInstance("SHA-1")
            .digest((ts + " " + sapisid + " " + YTM_ORIGIN).getBytes(StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder();
        for (byte b : digest) hex.append(String.format("%02x", b));
        Map<String, String> hdr = new HashMap<>();
        hdr.put("Content-Type", "application/json");
        hdr.put("User-Agent", YTM_UA);
        hdr.put("Accept-Language", "en-US,en;q=0.9,es;q=0.8");
        hdr.put("Origin", YTM_ORIGIN);
        hdr.put("Referer", YTM_ORIGIN + "/");
        hdr.put("Cookie", cookie);
        hdr.put("Authorization", "SAPISIDHASH " + ts + "_" + hex);
        hdr.put("X-Goog-AuthUser", "0");
        hdr.put("X-Origin", YTM_ORIGIN);
        return hdr;
    }

    private static JSONObject ytmPostAuth(String endpoint, JSONObject extra, String cookie) throws Exception {
        Map<String, String> hdr = ytmAuthHeaders(cookie);
        if (hdr == null) return null;
        JSONObject client = new JSONObject();
        client.put("clientName", "WEB_REMIX");
        client.put("clientVersion", "1.20241127.01.00");
        client.put("hl", "en");
        client.put("gl", "US");
        JSONObject payload = new JSONObject();
        payload.put("context", new JSONObject().put("client", client));
        Iterator<String> keys = extra.keys();
        while (keys.hasNext()) {
            String k = keys.next();
            payload.put(k, extra.get(k));
        }
        HttpResp resp = httpPost(YTM_ORIGIN + "/youtubei/v1/" + endpoint + "?prettyPrint=false", payload.toString(), hdr, 9000);
        if (resp.status < 200 || resp.status >= 300 || resp.body == null) {
            throw new Exception("Innertube " + endpoint + " HTTP " + resp.status);
        }
        return new JSONObject(resp.body);
    }

    private static ApiResult pluginFetch(String bodyText) {
        HttpURLConnection conn = null;
        try {
            JSONObject req = new JSONObject(bodyText == null || bodyText.isEmpty() ? "{}" : bodyText);
            URL target = new URL(req.optString("url", ""));
            String proto = target.getProtocol();
            String host = target.getHost().toLowerCase(Locale.ROOT);
            if (!("http".equals(proto) || "https".equals(proto)) || host.matches("^(localhost|127\\..*|10\\..*|192\\.168\\..*|169\\.254\\..*|172\\.(1[6-9]|2\\d|3[01])\\..*|\\[?::1.*)$")) {
                return new ApiResult(400, "{\"error\":\"URL no permitida\"}");
            }
            String method = req.optString("method", "GET").toUpperCase(Locale.ROOT);
            conn = (HttpURLConnection) target.openConnection();
            conn.setRequestMethod(method);
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(20000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("User-Agent", MOBILE_UA);
            JSONObject hs = req.optJSONObject("headers");
            if (hs != null) {
                Iterator<String> keys = hs.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    conn.setRequestProperty(k, hs.optString(k, ""));
                }
            }
            if (!"GET".equals(method) && !"HEAD".equals(method)) {
                conn.setDoOutput(true);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(req.optString("body", "").getBytes(StandardCharsets.UTF_8));
                }
            }
            int code = conn.getResponseCode();
            InputStream is = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
            JSONObject out = new JSONObject();
            out.put("status", code);
            out.put("url", conn.getURL().toString());
            out.put("contentType", conn.getContentType() == null ? "" : conn.getContentType());
            out.put("body", readAll(is));
            return new ApiResult(200, out.toString());
        } catch (Exception e) {
            return new ApiResult(502, "{\"error\":" + JSONObject.quote(String.valueOf(e.getMessage())) + "}");
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static ApiResult ytmLibrary(String bodyText) {
        try {
            return ytmLibraryInner(bodyText);
        } catch (Exception e) {
            String msg = String.valueOf(e.getMessage()).replace("\\", "").replace("\"", "'");
            return new ApiResult(502, "{\"error\":\"" + msg + "\"}");
        }
    }

    private static ApiResult ytmLibraryInner(String bodyText) throws Exception {
        JSONObject req = new JSONObject(bodyText == null || bodyText.isEmpty() ? "{}" : bodyText);
        String cookie = req.optString("cookie", "").trim();
        String type = req.optString("type", "");
        if (cookie.isEmpty() || ytmAuthHeaders(cookie) == null) {
            return new ApiResult(400, "{\"error\":\"Cookie inv\u00e1lida: falta SAPISID\"}");
        }
        JSONObject out = new JSONObject();
        Set<String> seen = new HashSet<>();
        if ("songs".equals(type)) {
            JSONArray tracks = new JSONArray();
            JSONObject b = new JSONObject();
            b.put("browseId", "VLLM");
            JSONObject data = ytmPostAuth("browse", b, cookie);
            Set<String> tokens = new HashSet<>();
            for (int page = 0; page < 100 && data != null; page++) {
                extractYtTracksRecursive(data, "ytliked", "YouTube Music", Integer.MAX_VALUE, seen, tracks);
                String token = findContinuationToken(data);
                if (token == null || tokens.contains(token)) break;
                tokens.add(token);
                JSONObject cb = new JSONObject();
                cb.put("continuation", token);
                data = ytmPostAuth("browse", cb, cookie);
            }
            out.put("tracks", tracks);
            return new ApiResult(200, out.toString());
        }
        boolean artists = "artists".equals(type);
        JSONObject b = new JSONObject();
        b.put("browseId", artists ? "FEmusic_library_corpus_artists" : "FEmusic_liked_playlists");
        JSONObject data = ytmPostAuth("browse", b, cookie);
        if (data == null) return new ApiResult(502, "{\"error\":\"YouTube Music rechaz\u00f3 la sesi\u00f3n\"}");
        JSONArray items = new JSONArray();
        extractCollectionsRecursive(data, artists, seen, items, 300);
        out.put("items", items);
        return new ApiResult(200, out.toString());
    }

    private static JSONArray searchYtMusic(String query) {
        JSONArray list = new JSONArray();
        String[] filters = new String[] { YTM_SONGS_FILTER, "" };
        for (String params : filters) {
            try {
                JSONObject body = new JSONObject();
                body.put("query", query);
                if (!params.isEmpty()) body.put("params", params);
                JSONObject data = ytmPost("search", body, 4500);
                if (data == null) continue;
                Set<String> seen = new HashSet<>();
                extractYtTracksRecursive(data, "yt_live", "YouTube Music", 25, seen, list);
                if (list.length() > 0) return list;
            } catch (Exception ignored) {}
        }
        return list;
    }

    private static String browseIdOf(JSONObject mr) {
        JSONObject nav = mr.optJSONObject("navigationEndpoint");
        JSONObject be = nav != null ? nav.optJSONObject("browseEndpoint") : null;
        if (be != null && !be.optString("browseId", "").isEmpty()) return be.optString("browseId");
        return "";
    }

    private static void extractCollectionsRecursive(Object node, boolean artists, Set<String> seen, JSONArray out) throws Exception {
        extractCollectionsRecursive(node, artists, seen, out, 24);
    }

    private static void extractCollectionsRecursive(Object node, boolean artists, Set<String> seen, JSONArray out, int max) throws Exception {
        if (node == null || out.length() >= max) return;
        if (node instanceof JSONArray) {
            JSONArray arr = (JSONArray) node;
            for (int i = 0; i < arr.length(); i++) extractCollectionsRecursive(arr.opt(i), artists, seen, out, max);
            return;
        }
        if (!(node instanceof JSONObject)) return;
        JSONObject obj = (JSONObject) node;
        JSONObject mr = obj.optJSONObject("musicResponsiveListItemRenderer");
        if (mr != null && !"MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT".equals(mr.optString("musicItemRendererDisplayPolicy", ""))) {
            String browseId = browseIdOf(mr);
            boolean ok = artists
                ? browseId.matches("^UC[\\w-]+$")
                : browseId.matches("^(VL)?(PL|RDCLAK|OLAK|RDAMPL|LM)[\\w-]*$");
            if (ok && !seen.contains(browseId)) {
                seen.add(browseId);
                JSONArray cols = mr.optJSONArray("flexColumns");
                String title = "";
                String subtitle = "";
                if (cols != null && cols.length() > 0 && cols.optJSONObject(0) != null) {
                    JSONObject c0 = cols.optJSONObject(0).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                    if (c0 != null) title = readRuns(c0.opt("text"));
                }
                if (cols != null && cols.length() > 1 && cols.optJSONObject(1) != null) {
                    JSONObject c1 = cols.optJSONObject(1).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                    if (c1 != null) subtitle = readRuns(c1.opt("text"));
                }
                String cover = "";
                try {
                    JSONArray thumbs = mr.getJSONObject("thumbnail").getJSONObject("musicThumbnailRenderer")
                        .getJSONObject("thumbnail").getJSONArray("thumbnails");
                    cover = thumbs.getJSONObject(thumbs.length() - 1).optString("url", "")
                        .replaceAll("=w\\d+-h\\d+[^&]*$", "=w544-h544-l90-rj");
                } catch (Exception ignored) {}
                if (!title.isEmpty()) {
                    JSONObject item = new JSONObject();
                    item.put("kind", artists ? "artist" : "playlist");
                    item.put("id", artists ? browseId : browseId.replaceFirst("^VL", ""));
                    item.put("title", title);
                    item.put("subtitle", subtitle);
                    item.put("cover", cover);
                    out.put(item);
                }
            }
        }
        JSONObject mt = obj.optJSONObject("musicTwoRowItemRenderer");
        if (mt != null) {
            String browseId = "";
            JSONObject ne = mt.optJSONObject("navigationEndpoint");
            if (ne != null && ne.optJSONObject("browseEndpoint") != null) {
                browseId = ne.optJSONObject("browseEndpoint").optString("browseId", "");
            }
            boolean ok = artists
                ? browseId.matches("^UC[\\w-]+$")
                : browseId.matches("^(VL)?(PL|RDCLAK|OLAK|RDAMPL|LM)[\\w-]*$");
            if (ok && !seen.contains(browseId)) {
                seen.add(browseId);
                String title = readRuns(mt.opt("title"));
                if (title.isEmpty() && browseId.matches("^(VL)?LM$")) title = "Me gusta";
                String subtitle = readRuns(mt.opt("subtitle"));
                String cover = "";
                try {
                    JSONArray thumbs = mt.getJSONObject("thumbnailRenderer").getJSONObject("musicThumbnailRenderer")
                        .getJSONObject("thumbnail").getJSONArray("thumbnails");
                    cover = thumbs.getJSONObject(thumbs.length() - 1).optString("url", "")
                        .replaceAll("=w\\d+-h\\d+[^&]*$", "=w544-h544-l90-rj");
                } catch (Exception ignored) {}
                if (!title.isEmpty()) {
                    JSONObject item = new JSONObject();
                    item.put("kind", artists ? "artist" : "playlist");
                    item.put("id", artists ? browseId : browseId.replaceFirst("^VL", ""));
                    item.put("title", title);
                    item.put("subtitle", subtitle);
                    item.put("cover", cover);
                    out.put(item);
                }
            }
        }
        Iterator<String> it = obj.keys();
        while (it.hasNext()) {
            String key = it.next();
            if ("musicResponsiveListItemRenderer".equals(key) || "musicTwoRowItemRenderer".equals(key)) continue;
            extractCollectionsRecursive(obj.opt(key), artists, seen, out, max);
        }
    }

    private static JSONArray searchYtMusicCollections(String query, boolean artists) {
        JSONArray out = new JSONArray();
        Set<String> seen = new HashSet<>();
        String[] filters = artists
            ? new String[] { YTM_ARTISTS_FILTER }
            : new String[] { "EgeKAQQoAEABagwQDhAKEAMQBBAJEAU%3D", "EgeKAQQoADgBagwQDhAKEAMQBBAJEAU%3D" };
        for (String params : filters) {
            try {
                JSONObject body = new JSONObject();
                body.put("query", query);
                body.put("params", params);
                JSONObject data = ytmPost("search", body, 4500);
                if (data != null) extractCollectionsRecursive(data, artists, seen, out);
            } catch (Exception ignored) {}
        }
        return out;
    }

    private static JSONArray fetchSongRadio(
        String videoId,
        String title,
        String artist,
        String genre,
        int limit,
        int round
    ) {
        JSONArray out = new JSONArray();
        Set<String> seen = new HashSet<>();
        if (!videoId.isEmpty()) seen.add(videoId);

        if (videoId.matches("^[\\w-]{11}$")) {
            try {
                JSONObject body = new JSONObject();
                body.put("videoId", videoId);
                body.put("playlistId", "RD" + videoId);
                body.put("isAudioOnly", true);
                JSONObject data = ytmPost("next", body, 5500);
                if (data != null) {
                    extractYtTracksRecursive(data, "radio_" + videoId, (title.isEmpty() ? "Radio" : title) + " Mix", limit, seen, out);
                }
            } catch (Exception ignored) {}
        }

        if (out.length() < limit && (!artist.isEmpty() || !title.isEmpty() || !genre.isEmpty())) {
            String cleanArtist = artist.split(",")[0].trim();
            String query = (cleanArtist + " " + title + " mix").trim();
            if (round % 2 == 1) query = (cleanArtist + " similar songs").trim();
            if (!genre.isEmpty()) query = (genre + " " + cleanArtist + " similar artists").trim();
            JSONArray hits = searchYtMusic(query);
            for (int i = 0; i < hits.length() && out.length() < limit; i++) {
                JSONObject t = hits.optJSONObject(i);
                if (t == null) continue;
                String vid = t.optString("youtubeId", "");
                if (!vid.isEmpty() && seen.contains(vid)) continue;
                if (!vid.isEmpty()) seen.add(vid);
                out.put(t);
            }
        }
        return out;
    }

    private static String findContinuationToken(Object node) {
        if (node instanceof JSONArray) {
            JSONArray arr = (JSONArray) node;
            for (int i = 0; i < arr.length(); i++) {
                String t = findContinuationToken(arr.opt(i));
                if (t != null) return t;
            }
            return null;
        }
        if (!(node instanceof JSONObject)) return null;
        JSONObject obj = (JSONObject) node;
        JSONObject cc = obj.optJSONObject("continuationCommand");
        if (cc != null && !cc.optString("token", "").isEmpty()) return cc.optString("token");
        JSONObject nc = obj.optJSONObject("nextContinuationData");
        if (nc != null && !nc.optString("continuation", "").isEmpty()) return nc.optString("continuation");
        Iterator<String> it = obj.keys();
        while (it.hasNext()) {
            String t = findContinuationToken(obj.opt(it.next()));
            if (t != null) return t;
        }
        return null;
    }

    private static String findPlaylistTitle(JSONObject data) {
        try {
            JSONObject tabs0 = data.getJSONObject("contents")
                .getJSONObject("twoColumnBrowseResultsRenderer")
                .getJSONArray("tabs").getJSONObject(0)
                .getJSONObject("tabRenderer").getJSONObject("content")
                .getJSONObject("sectionListRenderer").getJSONArray("contents").getJSONObject(0);
            JSONObject header = tabs0.optJSONObject("musicResponsiveHeaderRenderer");
            if (header == null) {
                JSONObject editable = tabs0.optJSONObject("musicEditablePlaylistDetailHeaderRenderer");
                if (editable != null) header = editable.optJSONObject("header") != null
                    ? editable.optJSONObject("header").optJSONObject("musicResponsiveHeaderRenderer")
                    : null;
            }
            if (header != null) {
                String t = readRuns(header.opt("title"));
                if (!t.isEmpty()) return t;
            }
        } catch (Exception ignored) {}
        return "";
    }

    private static JSONObject fetchYtMusicPlaylist(String listId, String seedVideoId) throws Exception {
        String title = "YouTube Music Playlist";
        JSONArray tracks = new JSONArray();
        Set<String> seen = new HashSet<>();

        try {
            boolean isMix = listId.startsWith("RD") || !seedVideoId.isEmpty();
            JSONObject body = new JSONObject();
            if (isMix) {
                body.put("playlistId", listId);
                if (!seedVideoId.isEmpty()) body.put("videoId", seedVideoId);
                body.put("isAudioOnly", true);
            } else {
                body.put("browseId", listId.startsWith("VL") ? listId : ("VL" + listId));
            }
            String ep = isMix ? "next" : "browse";
            JSONObject data = ytmPost(ep, body, 6500);
            if (data != null) {
                String t = findPlaylistTitle(data);
                if (!t.isEmpty()) title = t;
                extractYtTracksRecursive(data, "ytpl_" + listId, title, Integer.MAX_VALUE, seen, tracks);
                Set<String> visited = new HashSet<>();
                String token = findContinuationToken(data);
                while (token != null && !visited.contains(token)) {
                    visited.add(token);
                    JSONObject cb = new JSONObject();
                    cb.put("continuation", token);
                    JSONObject page = ytmPost(ep, cb, 7000);
                    if (page == null) break;
                    int before = tracks.length();
                    extractYtTracksRecursive(page, "ytpl_" + listId, title, Integer.MAX_VALUE, seen, tracks);
                    if (tracks.length() == before) break;
                    token = findContinuationToken(page);
                }
            }
        } catch (Exception ignored) {}

        JSONObject out = new JSONObject();
        out.put("title", title);
        out.put("tracks", tracks);
        return out;
    }

    private static JSONObject fetchSpotifyEmbed(String type, String id) throws Exception {
        String title = "album".equals(type) ? "Spotify Album" : "Spotify Playlist";
        JSONArray tracks = new JSONArray();
        HttpResp resp = httpGet("https://open.spotify.com/embed/" + type + "/" + urlEncode(id), null, 7000);
        if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
            Matcher m = Pattern.compile("<script id=\"__NEXT_DATA__\"[^>]*>([\\s\\S]*?)</script>", Pattern.CASE_INSENSITIVE).matcher(resp.body);
            if (m.find()) {
                JSONObject json = new JSONObject(m.group(1));
                JSONObject props = json.optJSONObject("props");
                JSONObject pageProps = props != null ? props.optJSONObject("pageProps") : null;
                JSONObject state = pageProps != null ? pageProps.optJSONObject("state") : null;
                JSONObject stateData = state != null ? state.optJSONObject("data") : null;
                JSONObject entity = stateData != null ? stateData.optJSONObject("entity") : null;
                if (entity != null) {
                    title = entity.optString("name", entity.optString("title", title));
                    String cover = "";
                    JSONObject coverArt = entity.optJSONObject("coverArt");
                    if (coverArt != null) {
                        JSONArray sources = coverArt.optJSONArray("sources");
                        if (sources != null && sources.length() > 0 && sources.optJSONObject(0) != null) {
                            cover = sources.optJSONObject(0).optString("url", "");
                        }
                    }
                    JSONArray list = entity.optJSONArray("trackList");
                    if (list != null) {
                        for (int i = 0; i < list.length(); i++) {
                            JSONObject item = list.optJSONObject(i);
                            if (item == null) continue;
                            String trTitle = item.optString("title", "").trim();
                            if (trTitle.isEmpty()) continue;
                            String artist = item.optString("subtitle", "Spotify").replace('\u00a0', ' ').trim();
                            String uid = item.optString("uid", String.valueOf(i));
                            JSONObject tr = new JSONObject();
                            tr.put("id", "sp_" + id + "_" + uid);
                            tr.put("title", trTitle);
                            tr.put("artist", artist);
                            tr.put("album", title);
                            tr.put("platform", "youtube");
                            tr.put("cover", cover);
                            tr.put("duration", Math.round(item.optInt("duration", 0) / 1000.0));
                            tr.put("src", "resolve://" + urlEncode(artist + " " + trTitle));
                            tracks.put(tr);
                        }
                    }
                }
            }
        }
        JSONObject out = new JSONObject();
        out.put("title", title);
        out.put("tracks", tracks);
        return out;
    }

    private static JSONObject fetchOembed(String videoId) throws Exception {
        JSONObject out = new JSONObject();
        out.put("title", "YouTube Music " + videoId);
        out.put("author_name", "YouTube Music");
        try {
            JSONObject body = new JSONObject();
            body.put("videoId", videoId);
            body.put("isAudioOnly", true);
            JSONObject data = ytmPost("next", body, 5000);
            if (data != null) {
                JSONArray found = new JSONArray();
                extractYtTracksRecursive(data, "meta", "YouTube Music", 5, new HashSet<String>(), found);
                for (int i = 0; i < found.length(); i++) {
                    JSONObject t = found.optJSONObject(i);
                    if (t != null && videoId.equals(t.optString("youtubeId", ""))) {
                        out.put("title", t.optString("title", out.optString("title")));
                        out.put("author_name", t.optString("artist", out.optString("author_name")));
                        break;
                    }
                }
            }
        } catch (Exception ignored) {}
        return out;
    }

    private static JSONObject fetchArtwork(String artist, String title, String album) throws Exception {
        String q = (artist + " " + title).trim();
        if (q.isEmpty()) q = (artist + " " + album).trim();
        JSONObject empty = new JSONObject();
        empty.put("cover", JSONObject.NULL);
        if (q.length() < 2) return empty;

        try {
            HttpResp resp = httpGet("https://itunes.apple.com/search?term=" + urlEncode(q) + "&media=music&entity=song&limit=5", null, 3500);
            if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                JSONObject data = new JSONObject(resp.body);
                JSONArray results = data.optJSONArray("results");
                if (results != null && results.length() > 0) {
                    JSONObject r = results.optJSONObject(0);
                    String rawArt = r != null ? r.optString("artworkUrl100", r.optString("artworkUrl60", "")) : "";
                    if (!rawArt.isEmpty()) {
                        JSONObject out = new JSONObject();
                        out.put("cover", rawArt.replaceAll("/\\d+x\\d+bb\\.", "/1000x1000bb."));
                        out.put("album", r.optString("collectionName", ""));
                        out.put("artist", r.optString("artistName", ""));
                        out.put("title", r.optString("trackName", ""));
                        return out;
                    }
                }
            }
        } catch (Exception ignored) {}

        try {
            HttpResp resp = httpGet("https://api.deezer.com/search?q=" + urlEncode(q) + "&limit=5", null, 3500);
            if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                JSONObject data = new JSONObject(resp.body);
                JSONArray results = data.optJSONArray("data");
                if (results != null && results.length() > 0) {
                    JSONObject r = results.optJSONObject(0);
                    JSONObject alb = r.optJSONObject("album");
                    String cover = alb != null ? alb.optString("cover_xl", alb.optString("cover_big", "")) : "";
                    if (!cover.isEmpty()) {
                        JSONObject out = new JSONObject();
                        out.put("cover", cover);
                        return out;
                    }
                }
            }
        } catch (Exception ignored) {}

        return empty;
    }

    private static JSONObject probeAudioMeta(String rawUrl) throws Exception {
        JSONObject out = new JSONObject();
        out.put("contentType", "");
        out.put("bitrateKbps", 0);
        out.put("sampleRateHz", 0);
        out.put("contentLength", 0);
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(rawUrl).openConnection();
            conn.setRequestMethod("HEAD");
            conn.setConnectTimeout(3000);
            conn.setReadTimeout(3000);
            conn.setRequestProperty("User-Agent", MOBILE_UA);
            conn.setRequestProperty("Icy-MetaData", "1");
            int status = conn.getResponseCode();
            if (status >= 200 && status < 400) {
                String ct = conn.getContentType();
                if (ct != null) out.put("contentType", ct.split(";")[0].trim().toLowerCase(Locale.ROOT));
                String icyBr = conn.getHeaderField("icy-br");
                if (icyBr != null) out.put("bitrateKbps", parseIntSafe(icyBr.split(",")[0], 0));
                String icySr = conn.getHeaderField("icy-sr");
                if (icySr != null) out.put("sampleRateHz", parseIntSafe(icySr, 0));
                long cl = conn.getContentLengthLong();
                if (cl > 0) out.put("contentLength", cl);
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return out;
    }

    private static void extractYtTracksRecursive(
        Object node,
        String idPrefix,
        String fallbackAlbum,
        int maxItems,
        Set<String> seen,
        JSONArray out
    ) throws Exception {
        if (node == null || out.length() >= maxItems) return;
        if (node instanceof JSONArray) {
            JSONArray arr = (JSONArray) node;
            for (int i = 0; i < arr.length() && out.length() < maxItems; i++) {
                extractYtTracksRecursive(arr.opt(i), idPrefix, fallbackAlbum, maxItems, seen, out);
            }
            return;
        }
        if (!(node instanceof JSONObject)) return;
        JSONObject obj = (JSONObject) node;

        String[] keys = new String[] { "playlistPanelVideoRenderer", "playlistVideoRenderer" };
        for (String k : keys) {
            JSONObject vr = obj.optJSONObject(k);
            if (vr != null) {
                String vid = vr.optString("videoId", "");
                boolean unplayable = vr.has("unplayableText") || (vr.has("isPlayable") && !vr.optBoolean("isPlayable", true));
                if (!unplayable && vid.matches("^[\\w-]{11}$") && !seen.contains(vid)) {
                    seen.add(vid);
                    String title = readRuns(vr.opt("title"));
                    if (title.isEmpty()) title = "Track " + vid;
                    String artist = readRuns(vr.opt("shortBylineText")).split("•")[0].trim();
                    if (artist.isEmpty()) artist = readRuns(vr.opt("longBylineText")).split("•")[0].trim();
                    if (artist.isEmpty()) artist = "YouTube Music";
                    int dur = parseIntSafe(vr.optString("lengthSeconds", "0"), 0);
                    if (dur == 0) dur = parseDurationText(readRuns(vr.opt("lengthText")));

                    JSONObject tr = new JSONObject();
                    tr.put("id", idPrefix + "_" + vid);
                    tr.put("title", title);
                    tr.put("artist", artist);
                    tr.put("album", fallbackAlbum);
                    tr.put("platform", "youtube");
                    tr.put("youtubeId", vid);
                    tr.put("src", vid);
                    tr.put("cover", "https://i.ytimg.com/vi/" + vid + "/maxresdefault.jpg");
                    tr.put("duration", dur);
                    out.put(tr);
                }
            }
        }

        JSONObject mr = obj.optJSONObject("musicResponsiveListItemRenderer");
        if (mr != null && !"MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT".equals(mr.optString("musicItemRendererDisplayPolicy", ""))) {
            JSONObject pid = mr.optJSONObject("playlistItemData");
            String vid = pid != null ? pid.optString("videoId", "") : "";
            if (vid.isEmpty()) {
                try {
                    vid = mr.getJSONObject("overlay").getJSONObject("musicItemThumbnailOverlayRenderer")
                        .getJSONObject("content").getJSONObject("musicPlayButtonRenderer")
                        .getJSONObject("playNavigationEndpoint").getJSONObject("watchEndpoint")
                        .optString("videoId", "");
                } catch (Exception ignored) {}
            }
            if (vid.matches("^[\\w-]{11}$") && !seen.contains(vid)) {
                seen.add(vid);
                JSONArray flexCols = mr.optJSONArray("flexColumns");
                String mTitle = "";
                String mArtist = "";
                String mAlbum = "";
                int mDur = 0;
                if (flexCols != null && flexCols.length() > 0 && flexCols.optJSONObject(0) != null) {
                    JSONObject f0 = flexCols.optJSONObject(0).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                    if (f0 != null) mTitle = readRuns(f0.opt("text"));
                }
                if (flexCols != null && flexCols.length() > 1 && flexCols.optJSONObject(1) != null) {
                    JSONObject f1 = flexCols.optJSONObject(1).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                    if (f1 != null) {
                        List<String> parts = new ArrayList<>();
                        for (String piece : readRuns(f1.opt("text")).split("•")) {
                            if (!piece.trim().isEmpty()) parts.add(piece.trim());
                        }
                        if (!parts.isEmpty() && parts.get(0).matches("(?i)^(song|video|canci[oó]n|v[ií]deo)$")) parts.remove(0);
                        List<String> nonDur = new ArrayList<>();
                        for (String part : parts) {
                            if (part.matches("^\\d{1,2}(:\\d{2}){1,2}$")) mDur = parseDurationText(part);
                            else nonDur.add(part);
                        }
                        if (nonDur.size() > 0) mArtist = nonDur.get(0);
                        if (nonDur.size() > 1) mAlbum = nonDur.get(1);
                    }
                }
                if (flexCols != null && flexCols.length() > 2 && flexCols.optJSONObject(2) != null) {
                    JSONObject f2 = flexCols.optJSONObject(2).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                    if (f2 != null) {
                        String alb = readRuns(f2.opt("text"));
                        if (!alb.isEmpty()) mAlbum = alb;
                    }
                }
                if (mDur == 0) {
                    JSONArray fixed = mr.optJSONArray("fixedColumns");
                    if (fixed != null && fixed.length() > 0 && fixed.optJSONObject(0) != null) {
                        JSONObject fx = fixed.optJSONObject(0).optJSONObject("musicResponsiveListItemFixedColumnRenderer");
                        if (fx != null) mDur = parseDurationText(readRuns(fx.opt("text")));
                    }
                }
                if (mTitle.isEmpty()) mTitle = "Track " + vid;
                JSONObject tr = new JSONObject();
                tr.put("id", idPrefix + "_" + vid);
                tr.put("title", mTitle);
                tr.put("artist", mArtist.isEmpty() ? "YouTube Music" : mArtist);
                tr.put("album", mAlbum.isEmpty() ? fallbackAlbum : mAlbum);
                tr.put("platform", "youtube");
                tr.put("youtubeId", vid);
                tr.put("src", vid);
                tr.put("cover", "https://i.ytimg.com/vi/" + vid + "/maxresdefault.jpg");
                tr.put("duration", mDur);
                out.put(tr);
            }
        }

        Iterator<String> it = obj.keys();
        while (it.hasNext() && out.length() < maxItems) {
            String key = it.next();
            if (
                "playlistVideoRenderer".equals(key) ||
                "playlistPanelVideoRenderer".equals(key) ||
                "musicResponsiveListItemRenderer".equals(key)
            ) continue;
            extractYtTracksRecursive(obj.opt(key), idPrefix, fallbackAlbum, maxItems, seen, out);
        }
    }

    private static String readRuns(Object node) {
        if (!(node instanceof JSONObject)) return "";
        JSONObject obj = (JSONObject) node;
        JSONArray runs = obj.optJSONArray("runs");
        if (runs != null) {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < runs.length(); i++) {
                JSONObject r = runs.optJSONObject(i);
                if (r != null) sb.append(r.optString("text", ""));
            }
            return sb.toString().trim();
        }
        return obj.optString("simpleText", "").trim();
    }

    private static final class HttpResp {
        final int status;
        final String body;
        HttpResp(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    private static HttpResp httpGet(String url, Map<String, String> headers, int timeoutMs) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        try {
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("User-Agent", MOBILE_UA);
            if (headers != null) {
                for (Map.Entry<String, String> e : headers.entrySet()) {
                    conn.setRequestProperty(e.getKey(), e.getValue());
                }
            }
            int code = conn.getResponseCode();
            InputStream is = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
            return new HttpResp(code, readAll(is));
        } finally {
            conn.disconnect();
        }
    }

    private static HttpResp httpPost(String url, String body, Map<String, String> headers, int timeoutMs) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        try {
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setRequestProperty("User-Agent", MOBILE_UA);
            if (headers != null) {
                for (Map.Entry<String, String> e : headers.entrySet()) {
                    conn.setRequestProperty(e.getKey(), e.getValue());
                }
            }
            try (OutputStream os = conn.getOutputStream()) {
                os.write(body.getBytes(StandardCharsets.UTF_8));
            }
            int code = conn.getResponseCode();
            InputStream is = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
            return new HttpResp(code, readAll(is));
        } finally {
            conn.disconnect();
        }
    }

    private static String readAll(InputStream is) throws Exception {
        if (is == null) return "";
        try (InputStream closeable = is) {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int r;
            while ((r = closeable.read(buf)) != -1) {
                baos.write(buf, 0, r);
            }
            return baos.toString(StandardCharsets.UTF_8.name());
        }
    }

    private static boolean isSafeExternalUrl(String rawUrl) {
        try {
            URL u = new URL(rawUrl);
            String proto = u.getProtocol().toLowerCase(Locale.ROOT);
            if (!"http".equals(proto) && !"https".equals(proto)) return false;
            String host = u.getHost().toLowerCase(Locale.ROOT);
            return !(
                host.isEmpty() ||
                "localhost".equals(host) ||
                "127.0.0.1".equals(host) ||
                "0.0.0.0".equals(host) ||
                "::1".equals(host) ||
                host.startsWith("10.") ||
                host.startsWith("192.168.") ||
                host.startsWith("169.254.") ||
                host.endsWith(".local") ||
                host.endsWith(".internal")
            );
        } catch (Exception e) {
            return false;
        }
    }

    private static Map<String, String> parseQuery(String query) {
        Map<String, String> map = new HashMap<>();
        if (query == null || query.isEmpty()) return map;
        for (String pair : query.split("&")) {
            int eq = pair.indexOf('=');
            if (eq > 0) {
                map.put(decode(pair.substring(0, eq)), decode(pair.substring(eq + 1)));
            }
        }
        return map;
    }

    private static String decode(String s) {
        try {
            return URLDecoder.decode(s, StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return s;
        }
    }

    private static String urlEncode(String s) {
        try {
            return URLEncoder.encode(s, StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return s;
        }
    }

    private static String headerVal(JSONObject headers, String key) {
        if (headers == null) return "";
        Iterator<String> it = headers.keys();
        while (it.hasNext()) {
            String k = it.next();
            if (k.equalsIgnoreCase(key)) return headers.optString(k, "").trim();
        }
        return "";
    }

    private static String trimOrEmpty(String s) {
        return s == null ? "" : s.trim();
    }

    private static int parseIntSafe(String s, int fallback) {
        try {
            return Integer.parseInt(s.trim());
        } catch (Exception e) {
            return fallback;
        }
    }

    private static int parseDurationText(String text) {
        String[] parts = trimOrEmpty(text).split(":");
        if (parts.length == 2) {
            return parseIntSafe(parts[0], 0) * 60 + parseIntSafe(parts[1], 0);
        }
        if (parts.length == 3) {
            return parseIntSafe(parts[0], 0) * 3600 + parseIntSafe(parts[1], 0) * 60 + parseIntSafe(parts[2], 0);
        }
        return 0;
    }

    private static String decodeXml(String s) {
        if (s == null) return "";
        return s
            .replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&apos;", "'");
    }
}
