package app.melodic.player;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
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

    private static final String DESKTOP_UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

    private static volatile String cachedVisitorData = "";
    private static volatile long visitorDataExpiresAt = 0L;

    private static final String[] PIPED_INVIDIOUS_HOSTS = new String[] {
        "https://api.piped.private.coffee",
        "https://pipedapi.kavin.rocks",
        "https://inv.nadeko.net",
    };

    private static final Pattern YT_ID_PATTERN = Pattern.compile("([\\w-]{11})");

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
            String apiKey = headerVal(headers, "x-youtube-key");
            String authHeader = headerVal(headers, "authorization");
            String customHost = headerVal(headers, "x-proxy-host");

            if ("/api/health".equals(path)) {
                return new ApiResult(200, "{\"ok\":true}");
            }
            if ("/api/search".equals(path)) {
                String q = trimOrEmpty(params.get("q"));
                if (q.isEmpty()) return new ApiResult(200, "{\"tracks\":[]}");
                JSONArray tracks = searchYouTube(q, apiKey, customHost);
                JSONObject out = new JSONObject();
                out.put("tracks", tracks);
                return new ApiResult(200, out.toString());
            }
            if ("/api/yt-audio".equals(path)) {
                String videoId = trimOrEmpty(params.get("videoId"));
                if (!videoId.matches("^[\\w-]{11}$")) {
                    return new ApiResult(400, "{\"error\":\"Invalid video ID\"}");
                }
                String url = resolveYtAudioUrl(videoId, customHost);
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
                JSONArray tracks = fetchSongRadio(videoId, title, artist, genre, limit, round, apiKey, customHost);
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
                JSONObject res = fetchYouTubePlaylist(listId, apiKey, authHeader, customHost, seedVideoId);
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
            HttpResp resp = httpPost("https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false", payload.toString(), hdr, 1500);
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

    private static String resolveYtAudioUrl(String videoId, String customHost) {
        String visitorData = fetchVisitorData();
        // 1. Try InnerTube clients directly from the device's own IP
        String[][] clients = new String[][] {
            { "ANDROID_VR", "1.56.21", "com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L) gzip", "28" },
            { "IOS", "19.29.1", "com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)", "5" },
            { "ANDROID", "19.09.37", "com.google.android.youtube/19.09.37 (Linux; U; Android 14) gzip", "3" },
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
                HttpResp resp = httpPost("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", payload.toString(), hdr, 2500);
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

        // 2. Fallback to Piped / Invidious hosts
        List<String> hosts = buildHostList(customHost);
        for (String host : hosts) {
            try {
                boolean isInv = host.toLowerCase(Locale.ROOT).contains("inv");
                String target = isInv ? (host + "/api/v1/videos/" + videoId) : (host + "/streams/" + videoId);
                HttpResp resp = httpGet(target, null, 2000);
                if (resp.status < 200 || resp.status >= 300 || resp.body == null) continue;
                JSONObject data = new JSONObject(resp.body);
                JSONArray streams = data.optJSONArray("audioStreams");
                if (streams == null || streams.length() == 0) {
                    streams = data.optJSONArray("adaptiveFormats");
                }
                String best = pickBestAudioUrl(streams);
                if (best != null) return best;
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

    private static JSONArray searchYouTube(String query, String apiKey, String customHost) {
        JSONArray list = new JSONArray();
        if (apiKey != null && !apiKey.isEmpty()) {
            try {
                String url =
                    "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=25&q=" +
                    urlEncode(query) + "&key=" + urlEncode(apiKey);
                HttpResp resp = httpGet(url, null, 5000);
                if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                    JSONObject data = new JSONObject(resp.body);
                    JSONArray items = data.optJSONArray("items");
                    if (items != null) {
                        for (int i = 0; i < items.length(); i++) {
                            JSONObject it = items.optJSONObject(i);
                            if (it == null) continue;
                            JSONObject idObj = it.optJSONObject("id");
                            String vid = idObj != null ? idObj.optString("videoId", "") : "";
                            if (vid.isEmpty()) continue;
                            JSONObject snip = it.optJSONObject("snippet");
                            JSONObject tr = new JSONObject();
                            tr.put("id", "yt_api_" + vid);
                            tr.put("title", snip != null ? snip.optString("title", "Track") : "Track");
                            tr.put("artist", snip != null ? snip.optString("channelTitle", "YouTube") : "YouTube");
                            tr.put("album", "YouTube");
                            tr.put("platform", "youtube");
                            tr.put("cover", "https://i.ytimg.com/vi/" + vid + "/maxresdefault.jpg");
                            tr.put("youtubeId", vid);
                            tr.put("src", vid);
                            tr.put("duration", 0);
                            list.put(tr);
                        }
                        if (list.length() > 0) return list;
                    }
                }
            } catch (Exception ignored) {}
        }

        // YouTube InnerTube web search with desktop User-Agent
        try {
            JSONObject client = new JSONObject();
            client.put("clientName", "WEB");
            client.put("clientVersion", "2.20241126.01.00");
            client.put("hl", "en");
            client.put("gl", "US");
            JSONObject ctx = new JSONObject();
            ctx.put("client", client);
            JSONObject payload = new JSONObject();
            payload.put("context", ctx);
            payload.put("query", query);
            Map<String, String> hdr = new HashMap<>();
            hdr.put("Content-Type", "application/json");
            hdr.put("User-Agent", DESKTOP_UA);
            hdr.put("Accept-Language", "en-US,en;q=0.9,es;q=0.8");
            HttpResp resp = httpPost("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", payload.toString(), hdr, 4500);
            if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                JSONObject data = new JSONObject(resp.body);
                Set<String> seen = new HashSet<>();
                extractYtTracksRecursive(data, "yt_live", "YouTube", 25, seen, list);
                if (list.length() > 0) return list;
            }
        } catch (Exception ignored) {}

        // YouTube HTML ytInitialData search fallback
        try {
            Map<String, String> hdr = new HashMap<>();
            hdr.put("User-Agent", DESKTOP_UA);
            hdr.put("Accept-Language", "en-US,en;q=0.9,es;q=0.8");
            HttpResp resp = httpGet("https://www.youtube.com/results?search_query=" + urlEncode(query), hdr, 4500);
            if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                Matcher m = Pattern
                    .compile("var\\s+ytInitialData\\s*=\\s*(\\{[\\s\\S]*?\\});\\s*</script>")
                    .matcher(resp.body);
                if (m.find()) {
                    JSONObject data = new JSONObject(m.group(1));
                    Set<String> seen = new HashSet<>();
                    extractYtTracksRecursive(data, "yt_live", "YouTube", 25, seen, list);
                    if (list.length() > 0) return list;
                }
            }
        } catch (Exception ignored) {}

        // Piped / Invidious fallback
        for (String host : buildHostList(customHost)) {
            try {
                boolean isInv = host.toLowerCase(Locale.ROOT).contains("inv");
                String url = isInv
                    ? (host + "/api/v1/search?q=" + urlEncode(query) + "&type=video")
                    : (host + "/search?q=" + urlEncode(query) + "&filter=music_songs");
                HttpResp resp = httpGet(url, null, 4500);
                if (resp.status < 200 || resp.status >= 300 || resp.body == null) continue;
                JSONArray items;
                String trimmed = resp.body.trim();
                if (trimmed.startsWith("[")) {
                    items = new JSONArray(trimmed);
                } else {
                    JSONObject obj = new JSONObject(trimmed);
                    items = obj.optJSONArray("items");
                    if (items == null) items = obj.optJSONArray("results");
                }
                if (items == null) continue;
                for (int i = 0; i < Math.min(25, items.length()); i++) {
                    JSONObject it = items.optJSONObject(i);
                    if (it == null) continue;
                    String rawId = it.optString("videoId", it.optString("url", it.optString("id", "")));
                    Matcher m = YT_ID_PATTERN.matcher(rawId);
                    if (!m.find()) continue;
                    String vid = m.group(1);
                    JSONObject tr = new JSONObject();
                    tr.put("id", "yt_live_" + vid);
                    tr.put("title", it.optString("title", it.optString("name", "Track")));
                    tr.put("artist", it.optString("author", it.optString("uploaderName", it.optString("uploader", "YouTube"))));
                    tr.put("album", "YouTube");
                    tr.put("platform", "youtube");
                    tr.put("cover", "https://i.ytimg.com/vi/" + vid + "/maxresdefault.jpg");
                    tr.put("duration", it.optInt("lengthSeconds", it.optInt("duration", 0)));
                    tr.put("youtubeId", vid);
                    tr.put("src", vid);
                    list.put(tr);
                }
                if (list.length() > 0) return list;
            } catch (Exception ignored) {}
        }
        return list;
    }

    private static JSONArray fetchSongRadio(
        String videoId,
        String title,
        String artist,
        String genre,
        int limit,
        int round,
        String apiKey,
        String customHost
    ) {
        JSONArray out = new JSONArray();
        Set<String> seen = new HashSet<>();
        if (!videoId.isEmpty()) seen.add(videoId);

        if (videoId.matches("^[\\w-]{11}$")) {
            try {
                JSONObject client = new JSONObject();
                client.put("clientName", "WEB");
                client.put("clientVersion", "2.20241126.01.00");
                client.put("hl", "en");
                client.put("gl", "US");
                JSONObject ctx = new JSONObject();
                ctx.put("client", client);
                JSONObject payload = new JSONObject();
                payload.put("context", ctx);
                payload.put("videoId", videoId);
                payload.put("playlistId", "RD" + videoId);
                Map<String, String> hdr = new HashMap<>();
                hdr.put("Content-Type", "application/json");
                HttpResp resp = httpPost("https://www.youtube.com/youtubei/v1/next?prettyPrint=false", payload.toString(), hdr, 5500);
                if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                    JSONObject data = new JSONObject(resp.body);
                    extractYtTracksRecursive(data, "radio_" + videoId, (title.isEmpty() ? "Radio" : title) + " Mix", limit, seen, out);
                }
            } catch (Exception ignored) {}
        }

        if (out.length() < limit && (!artist.isEmpty() || !title.isEmpty() || !genre.isEmpty())) {
            String cleanArtist = artist.split(",")[0].trim();
            String query = (cleanArtist + " " + title + " mix").trim();
            if (round % 2 == 1) query = (cleanArtist + " similar songs").trim();
            if (!genre.isEmpty()) query = (genre + " " + cleanArtist + " similar artists").trim();
            JSONArray hits = searchYouTube(query, apiKey, customHost);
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

    private static JSONObject fetchYouTubePlaylist(
        String listId,
        String apiKey,
        String authHeader,
        String customHost,
        String seedVideoId
    ) throws Exception {
        String title = "YouTube Playlist";
        JSONArray tracks = new JSONArray();
        Set<String> seen = new HashSet<>();

        // InnerTube browse / next
        try {
            JSONObject client = new JSONObject();
            client.put("clientName", "WEB");
            client.put("clientVersion", "2.20241126.01.00");
            client.put("hl", "en");
            client.put("gl", "US");
            JSONObject ctx = new JSONObject();
            ctx.put("client", client);
            JSONObject payload = new JSONObject();
            payload.put("context", ctx);
            boolean isMix = listId.startsWith("RD") || !seedVideoId.isEmpty();
            if (isMix) {
                payload.put("playlistId", listId);
                if (!seedVideoId.isEmpty()) payload.put("videoId", seedVideoId);
            } else {
                payload.put("browseId", listId.startsWith("VL") ? listId : ("VL" + listId));
            }
            Map<String, String> hdr = new HashMap<>();
            hdr.put("Content-Type", "application/json");
            String ep = isMix ? "next" : "browse";
            HttpResp resp = httpPost("https://www.youtube.com/youtubei/v1/" + ep + "?prettyPrint=false", payload.toString(), hdr, 6500);
            if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
                JSONObject data = new JSONObject(resp.body);
                JSONObject meta = data.optJSONObject("metadata");
                if (meta != null && meta.optJSONObject("playlistMetadataRenderer") != null) {
                    String t = meta.optJSONObject("playlistMetadataRenderer").optString("title", "");
                    if (!t.isEmpty()) title = t;
                }
                extractYtTracksRecursive(data, "ytpl_" + listId, title, 200, seen, tracks);
            }
        } catch (Exception ignored) {}

        // RSS fallback
        if (tracks.length() == 0) {
            try {
                HttpResp rss = httpGet("https://www.youtube.com/feeds/videos.xml?playlist_id=" + urlEncode(listId), null, 6000);
                if (rss.status >= 200 && rss.status < 300 && rss.body != null) {
                    String[] entries = rss.body.split("<entry>");
                    for (int i = 1; i < entries.length; i++) {
                        String entry = entries[i];
                        Matcher vm = Pattern.compile("<yt:videoId>([\\w-]{11})</yt:videoId>").matcher(entry);
                        if (!vm.find()) continue;
                        String vid = vm.group(1);
                        if (seen.contains(vid)) continue;
                        seen.add(vid);
                        Matcher tm = Pattern.compile("<title>([\\s\\S]*?)</title>").matcher(entry);
                        String t = tm.find() ? decodeXml(tm.group(1)) : ("Track " + vid);
                        Matcher am = Pattern.compile("<author>\\s*<name>([\\s\\S]*?)</name>").matcher(entry);
                        String a = am.find() ? decodeXml(am.group(1)) : "YouTube";
                        JSONObject tr = new JSONObject();
                        tr.put("id", "ytpl_" + listId + "_" + vid);
                        tr.put("title", t);
                        tr.put("artist", a);
                        tr.put("album", title);
                        tr.put("platform", "youtube");
                        tr.put("youtubeId", vid);
                        tr.put("src", vid);
                        tr.put("cover", "https://i.ytimg.com/vi/" + vid + "/maxresdefault.jpg");
                        tr.put("duration", 0);
                        tracks.put(tr);
                    }
                }
            } catch (Exception ignored) {}
        }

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
        out.put("title", "YouTube " + videoId);
        out.put("author_name", "YouTube");
        String url = "https://www.youtube.com/oembed?url=" + urlEncode("https://www.youtube.com/watch?v=" + videoId) + "&format=json";
        HttpResp resp = httpGet(url, null, 5000);
        if (resp.status >= 200 && resp.status < 300 && resp.body != null) {
            JSONObject json = new JSONObject(resp.body);
            if (!json.optString("title", "").isEmpty()) out.put("title", json.optString("title"));
            if (!json.optString("author_name", "").isEmpty()) out.put("author_name", json.optString("author_name"));
        }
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

        String[] keys = new String[] {
            "playlistVideoRenderer",
            "playlistPanelVideoRenderer",
            "gridVideoRenderer",
            "videoRenderer",
            "videoWithContextRenderer",
            "compactVideoRenderer",
        };
        for (String k : keys) {
            JSONObject vr = obj.optJSONObject(k);
            if (vr != null) {
                String vid = vr.optString("videoId", "");
                if (vid.matches("^[\\w-]{11}$") && !seen.contains(vid)) {
                    seen.add(vid);
                    String title = readRuns(vr.opt("title"));
                    if (title.isEmpty()) title = readRuns(vr.opt("headline"));
                    if (title.isEmpty() && vr.optJSONObject("title") != null) {
                        title = trimOrEmpty(vr.optJSONObject("title").optString("content", ""));
                    }
                    if (title.isEmpty()) title = "Track " + vid;
                    String artist = readRuns(vr.opt("shortBylineText"));
                    if (artist.isEmpty()) artist = readRuns(vr.opt("longBylineText"));
                    if (artist.isEmpty()) artist = readRuns(vr.opt("ownerText"));
                    if (artist.isEmpty()) artist = "YouTube";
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

        JSONObject lvm = obj.optJSONObject("lockupViewModel");
        if (lvm != null) {
            String vid = lvm.optString("contentId", "");
            if (vid.matches("^[\\w-]{11}$") && !seen.contains(vid)) {
                seen.add(vid);
                String lTitle = "";
                String lArtist = "YouTube";
                JSONObject md = lvm.optJSONObject("metadata");
                JSONObject lm = md != null ? md.optJSONObject("lockupMetadataViewModel") : null;
                if (lm != null) {
                    JSONObject titleObj = lm.optJSONObject("title");
                    if (titleObj != null) lTitle = trimOrEmpty(titleObj.optString("content", ""));
                    JSONObject metaInner = lm.optJSONObject("metadata");
                    JSONObject cm = metaInner != null ? metaInner.optJSONObject("contentMetadataViewModel") : null;
                    JSONArray rows = cm != null ? cm.optJSONArray("metadataRows") : null;
                    if (rows != null && rows.length() > 0 && rows.optJSONObject(0) != null) {
                        JSONArray parts = rows.optJSONObject(0).optJSONArray("metadataParts");
                        if (parts != null && parts.length() > 0 && parts.optJSONObject(0) != null) {
                            JSONObject textObj = parts.optJSONObject(0).optJSONObject("text");
                            if (textObj != null) {
                                String candidate = trimOrEmpty(textObj.optString("content", ""));
                                if (!candidate.isEmpty()) lArtist = candidate;
                            }
                        }
                    }
                }
                if (lTitle.isEmpty()) lTitle = "Track " + vid;
                JSONObject tr = new JSONObject();
                tr.put("id", idPrefix + "_" + vid);
                tr.put("title", lTitle);
                tr.put("artist", lArtist);
                tr.put("album", fallbackAlbum);
                tr.put("platform", "youtube");
                tr.put("youtubeId", vid);
                tr.put("src", vid);
                tr.put("cover", "https://i.ytimg.com/vi/" + vid + "/maxresdefault.jpg");
                tr.put("duration", 0);
                out.put(tr);
            }
        }

        JSONObject mr = obj.optJSONObject("musicResponsiveListItemRenderer");
        if (mr != null) {
            JSONObject pid = mr.optJSONObject("playlistItemData");
            String vid = pid != null ? pid.optString("videoId", "") : "";
            if (vid.matches("^[\\w-]{11}$") && !seen.contains(vid)) {
                seen.add(vid);
                JSONArray flexCols = mr.optJSONArray("flexColumns");
                String mTitle = "";
                String mArtist = "YouTube Music";
                if (flexCols != null && flexCols.length() > 0 && flexCols.optJSONObject(0) != null) {
                    JSONObject f0 = flexCols.optJSONObject(0).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                    if (f0 != null) mTitle = readRuns(f0.opt("text"));
                }
                if (flexCols != null && flexCols.length() > 1 && flexCols.optJSONObject(1) != null) {
                    JSONObject f1 = flexCols.optJSONObject(1).optJSONObject("musicResponsiveListItemFlexColumnRenderer");
                    if (f1 != null) {
                        String aRaw = readRuns(f1.opt("text"));
                        if (!aRaw.isEmpty()) mArtist = aRaw.split("•")[0].trim();
                    }
                }
                if (mTitle.isEmpty()) mTitle = "Track " + vid;
                JSONObject tr = new JSONObject();
                tr.put("id", idPrefix + "_" + vid);
                tr.put("title", mTitle);
                tr.put("artist", mArtist.isEmpty() ? "YouTube Music" : mArtist);
                tr.put("album", fallbackAlbum);
                tr.put("platform", "youtube");
                tr.put("youtubeId", vid);
                tr.put("src", vid);
                tr.put("cover", "https://i.ytimg.com/vi/" + vid + "/maxresdefault.jpg");
                tr.put("duration", 0);
                out.put(tr);
            }
        }

        Iterator<String> it = obj.keys();
        while (it.hasNext() && out.length() < maxItems) {
            String key = it.next();
            if (
                "playlistVideoRenderer".equals(key) ||
                "playlistPanelVideoRenderer".equals(key) ||
                "gridVideoRenderer".equals(key) ||
                "videoRenderer".equals(key) ||
                "videoWithContextRenderer".equals(key) ||
                "compactVideoRenderer".equals(key) ||
                "lockupViewModel".equals(key) ||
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

    private static List<String> buildHostList(String customHost) {
        List<String> list = new ArrayList<>();
        if (customHost != null && isSafeExternalUrl(customHost)) {
            list.add(customHost.replaceAll("/+$", ""));
        }
        for (String h : PIPED_INVIDIOUS_HOSTS) list.add(h);
        return list;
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
