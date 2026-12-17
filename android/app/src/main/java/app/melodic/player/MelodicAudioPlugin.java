package app.melodic.player;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "MelodicAudio",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }),
        @Permission(alias = "audio", strings = { Manifest.permission.READ_MEDIA_AUDIO }),
        @Permission(alias = "storage", strings = { Manifest.permission.READ_EXTERNAL_STORAGE })
    }
)
public class MelodicAudioPlugin extends Plugin {

    private static volatile MelodicAudioPlugin instance;
    private MelodicLoopbackServer loopbackServer;
    private ExecutorService executor;

    @Override
    public void load() {
        instance = this;
        executor = Executors.newCachedThreadPool();
        loopbackServer = new MelodicLoopbackServer(getContext());
        loopbackServer.start();
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) {
            instance = null;
        }
        if (loopbackServer != null) {
            loopbackServer.stop();
            loopbackServer = null;
        }
        if (executor != null) {
            executor.shutdownNow();
            executor = null;
        }
        super.handleOnDestroy();
    }

    public static void emitMediaAction(String action, Double position) {
        MelodicAudioPlugin plugin = instance;
        if (plugin == null) return;
        JSObject data = new JSObject();
        data.put("action", action);
        if (position != null) {
            data.put("position", position);
        }
        plugin.notifyListeners("mediaAction", data);
    }

    private String audioPermissionAlias() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ? "audio" : "storage";
    }

    private boolean hasAudioPermission() {
        return getPermissionState(audioPermissionAlias()) == PermissionState.GRANTED;
    }

    private String ensureLoopbackOrigin() {
        if (loopbackServer == null) {
            loopbackServer = new MelodicLoopbackServer(getContext());
        }
        return loopbackServer.getOrigin();
    }

    @PluginMethod
    public void getLocalProxyOrigin(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("origin", ensureLoopbackOrigin());
        call.resolve(ret);
    }

    @PluginMethod
    public void openYouTube(PluginCall call) {
        String videoId = call.getString("videoId", "");
        if (!videoId.matches("^[A-Za-z0-9_-]{11}$")) {
            call.reject("Invalid YouTube video ID");
            return;
        }
        Uri uri = Uri.parse("https://www.youtube.com/watch?v=" + videoId);
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.setPackage("com.google.android.youtube");
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            try {
                getActivity().startActivity(new Intent(Intent.ACTION_VIEW, uri));
                call.resolve();
            } catch (ActivityNotFoundException fallbackError) {
                call.reject("No app can open the YouTube link", fallbackError);
            }
        }
    }

    @PluginMethod
    public void ensureNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsPermsCallback");
    }

    @PermissionCallback
    private void notificationsPermsCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", getPermissionState("notifications") == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkAudioPermission(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasAudioPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void ensureAudioPermission(PluginCall call) {
        if (hasAudioPermission()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias(audioPermissionAlias(), call, "audioPermsOnlyCallback");
    }

    @PermissionCallback
    private void audioPermsOnlyCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasAudioPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void scanDeviceAudio(PluginCall call) {
        boolean requestIfNeeded = Boolean.TRUE.equals(call.getBoolean("requestPermission", true));
        if (!hasAudioPermission()) {
            if (!requestIfNeeded) {
                JSObject ret = new JSObject();
                ret.put("granted", false);
                ret.put("proxyOrigin", ensureLoopbackOrigin());
                ret.put("tracks", new JSArray());
                call.resolve(ret);
                return;
            }
            requestPermissionForAlias(audioPermissionAlias(), call, "scanAudioPermsCallback");
            return;
        }
        runMediaStoreScanAsync(call);
    }

    @PermissionCallback
    private void scanAudioPermsCallback(PluginCall call) {
        if (!hasAudioPermission()) {
            JSObject ret = new JSObject();
            ret.put("granted", false);
            ret.put("proxyOrigin", ensureLoopbackOrigin());
            ret.put("tracks", new JSArray());
            call.resolve(ret);
            return;
        }
        runMediaStoreScanAsync(call);
    }

    private void runMediaStoreScanAsync(PluginCall call) {
        final String origin = ensureLoopbackOrigin();
        ExecutorService exec = executor != null ? executor : Executors.newSingleThreadExecutor();
        exec.execute(() -> {
            JSArray tracks = new JSArray();
            try {
                ContentResolver resolver = getContext().getContentResolver();
                Uri collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;

                boolean hasRelativePath = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q;
                String[] projection = hasRelativePath
                    ? new String[] {
                        MediaStore.Audio.Media._ID,
                        MediaStore.Audio.Media.TITLE,
                        MediaStore.Audio.Media.ARTIST,
                        MediaStore.Audio.Media.ALBUM,
                        MediaStore.Audio.Media.DURATION,
                        MediaStore.Audio.Media.MIME_TYPE,
                        MediaStore.Audio.Media.SIZE,
                        MediaStore.Audio.Media.DISPLAY_NAME,
                        MediaStore.Audio.Media.ALBUM_ID,
                        MediaStore.Audio.Media.YEAR,
                        MediaStore.Audio.Media.RELATIVE_PATH,
                        MediaStore.Audio.Media.DATA
                    }
                    : new String[] {
                        MediaStore.Audio.Media._ID,
                        MediaStore.Audio.Media.TITLE,
                        MediaStore.Audio.Media.ARTIST,
                        MediaStore.Audio.Media.ALBUM,
                        MediaStore.Audio.Media.DURATION,
                        MediaStore.Audio.Media.MIME_TYPE,
                        MediaStore.Audio.Media.SIZE,
                        MediaStore.Audio.Media.DISPLAY_NAME,
                        MediaStore.Audio.Media.ALBUM_ID,
                        MediaStore.Audio.Media.YEAR,
                        MediaStore.Audio.Media.DATA
                    };

                String selection = MediaStore.Audio.Media.SIZE + " > 0";

                String sortOrder = MediaStore.Audio.Media.DATE_ADDED + " DESC";

                try (Cursor cursor = resolver.query(collection, projection, selection, null, sortOrder)) {
                    if (cursor != null) {
                        int idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
                        int titleCol = cursor.getColumnIndex(MediaStore.Audio.Media.TITLE);
                        int artistCol = cursor.getColumnIndex(MediaStore.Audio.Media.ARTIST);
                        int albumCol = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM);
                        int durCol = cursor.getColumnIndex(MediaStore.Audio.Media.DURATION);
                        int mimeCol = cursor.getColumnIndex(MediaStore.Audio.Media.MIME_TYPE);
                        int sizeCol = cursor.getColumnIndex(MediaStore.Audio.Media.SIZE);
                        int nameCol = cursor.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME);
                        int albumIdCol = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM_ID);
                        int yearCol = cursor.getColumnIndex(MediaStore.Audio.Media.YEAR);
                        int relCol = hasRelativePath ? cursor.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH) : -1;
                        int dataCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATA);
                        int isMusicCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_MUSIC);

                        while (cursor.moveToNext()) {
                            long id = cursor.getLong(idCol);
                            long durMs = durCol >= 0 ? cursor.getLong(durCol) : 0L;
                            long size = sizeCol >= 0 ? cursor.getLong(sizeCol) : 0L;
                            String fileName = nameCol >= 0 ? safeStr(cursor.getString(nameCol)) : "";
                            String mime = mimeCol >= 0 ? safeStr(cursor.getString(mimeCol)) : "audio/*";
                            int isMusic = isMusicCol >= 0 ? cursor.getInt(isMusicCol) : 1;

                            String lowerName = fileName.toLowerCase(java.util.Locale.ROOT);
                            boolean hasAudioExt = lowerName.matches(".*\\.(mp3|flac|m4a|aac|ogg|opus|wav|wma|webm|alac|aiff|3gp|amr)$");
                            boolean hasAudioMime = mime.toLowerCase(java.util.Locale.ROOT).startsWith("audio/") || "application/ogg".equalsIgnoreCase(mime);
                            if (isMusic == 0 && !hasAudioExt && !hasAudioMime) continue;

                            // Skip short UI/notification sounds < 4s unless filesize clearly looks like music
                            if (durMs > 0 && durMs < 4000 && size < 200000) continue;

                            String title = titleCol >= 0 ? safeStr(cursor.getString(titleCol)) : "";
                            if (title.isEmpty() || "<unknown>".equalsIgnoreCase(title)) {
                                title = fileName.replaceFirst("\\.[^.]+$", "");
                            }
                            String artist = artistCol >= 0 ? safeStr(cursor.getString(artistCol)) : "";
                            if ("<unknown>".equalsIgnoreCase(artist)) artist = "";

                            String album = albumCol >= 0 ? safeStr(cursor.getString(albumCol)) : "";
                            if ("<unknown>".equalsIgnoreCase(album)) album = "";

                            long albumId = albumIdCol >= 0 ? cursor.getLong(albumIdCol) : 0L;
                            int year = yearCol >= 0 ? cursor.getInt(yearCol) : 0;

                            String relDir = relCol >= 0 ? safeStr(cursor.getString(relCol)) : "";
                            String dataPath = dataCol >= 0 ? safeStr(cursor.getString(dataCol)) : "";
                            String folder = extractFolderName(relDir, dataPath);
                            String relativePath = !relDir.isEmpty()
                                ? (relDir.endsWith("/") ? relDir + fileName : relDir + "/" + fileName)
                                : (!dataPath.isEmpty() ? dataPath : fileName);

                            String storageUri = "mediastore://" + id;
                            String streamUrl = !origin.isEmpty()
                                ? (origin + "/local-media?id=" + id)
                                : storageUri;
                            String artUrl = !origin.isEmpty()
                                ? (origin + "/local-art?id=" + id + "&albumId=" + albumId)
                                : "";

                            JSObject item = new JSObject();
                            item.put("id", "ms_" + id);
                            item.put("mediaStoreId", id);
                            item.put("title", title.isEmpty() ? ("Audio " + id) : title);
                            item.put("artist", artist);
                            item.put("album", album);
                            item.put("duration", durMs > 0 ? Math.round(durMs / 1000.0) : 0);
                            item.put("mime", mime.isEmpty() ? "audio/*" : mime);
                            item.put("fileSize", size);
                            item.put("fileName", fileName);
                            item.put("folder", folder);
                            item.put("relativePath", relativePath);
                            if (year > 1900) item.put("year", String.valueOf(year));
                            item.put("storageUri", storageUri);
                            item.put("src", streamUrl);
                            if (!artUrl.isEmpty()) item.put("cover", artUrl);
                            tracks.put(item);
                        }
                    }
                }
            } catch (Exception ignored) {
                // Return whatever tracks were scanned cleanly
            }

            JSObject ret = new JSObject();
            ret.put("granted", true);
            ret.put("proxyOrigin", origin);
            ret.put("tracks", tracks);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void apiRequest(PluginCall call) {
        final String path = call.getString("path", "");
        final String method = call.getString("method", "GET");
        final JSObject headersObj = call.getObject("headers", new JSObject());
        final String body = call.getString("body", "");

        if (path == null || !path.startsWith("/api/")) {
            call.reject("Invalid API path");
            return;
        }

        ExecutorService exec = executor != null ? executor : Executors.newSingleThreadExecutor();
        exec.execute(() -> {
            JSONObject hdrJson = headersObj != null ? headersObj : new JSONObject();
            MelodicNativeApi.ApiResult result = MelodicNativeApi.handleApiRequest(path, method, hdrJson, body);
            JSObject ret = new JSObject();
            ret.put("status", result.status);
            ret.put("body", result.body);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void updatePlayback(PluginCall call) {
        String title = call.getString("title", "Melodic");
        String artist = call.getString("artist", "");
        String album = call.getString("album", "");
        String cover = call.getString("cover", "");
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));
        double duration = call.getDouble("duration", 0.0);
        double position = call.getDouble("position", 0.0);

        MediaPlaybackService.isPlaybackActive = isPlaying;

        Intent intent = new Intent(getContext(), MediaPlaybackService.class);
        intent.setAction(MediaPlaybackService.ACTION_UPDATE);
        intent.putExtra(MediaPlaybackService.EXTRA_TITLE, title);
        intent.putExtra(MediaPlaybackService.EXTRA_ARTIST, artist);
        intent.putExtra(MediaPlaybackService.EXTRA_ALBUM, album);
        intent.putExtra(MediaPlaybackService.EXTRA_COVER, cover);
        intent.putExtra(MediaPlaybackService.EXTRA_IS_PLAYING, isPlaying);
        intent.putExtra(MediaPlaybackService.EXTRA_DURATION, duration);
        intent.putExtra(MediaPlaybackService.EXTRA_POSITION, position);

        try {
            if (isPlaying) {
                ContextCompat.startForegroundService(getContext(), intent);
            } else {
                getContext().startService(intent);
            }
        } catch (Exception ignored) {
            // Foreground service may be deferred if app is stopped without playing state
        }
        call.resolve();
    }

    @PluginMethod
    public void stopPlayback(PluginCall call) {
        MediaPlaybackService.isPlaybackActive = false;
        Intent intent = new Intent(getContext(), MediaPlaybackService.class);
        intent.setAction(MediaPlaybackService.ACTION_STOP);
        try {
            getContext().startService(intent);
        } catch (Exception ignored) {}
        call.resolve();
    }

    private static String safeStr(String s) {
        return s == null ? "" : s.trim();
    }

    private static String extractFolderName(String relDir, String dataPath) {
        if (relDir != null && !relDir.isEmpty()) {
            String cleaned = relDir.replace('\\', '/').replaceAll("^/+|/+$", "");
            if (!cleaned.isEmpty()) {
                int lastSlash = cleaned.lastIndexOf('/');
                return lastSlash >= 0 ? cleaned.substring(lastSlash + 1) : cleaned;
            }
        }
        if (dataPath != null && !dataPath.isEmpty()) {
            File parent = new File(dataPath).getParentFile();
            if (parent != null && parent.getName() != null && !parent.getName().isEmpty()) {
                return parent.getName();
            }
        }
        return "Music";
    }
}
