package app.melodic.player;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Base64;
import android.util.Log;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MediaPlaybackService extends Service {

    public static final String ACTION_UPDATE = "app.melodic.player.action.UPDATE";
    public static final String ACTION_STOP = "app.melodic.player.action.STOP";
    public static final String ACTION_PLAY_PAUSE = "app.melodic.player.action.PLAY_PAUSE";
    public static final String ACTION_NEXT = "app.melodic.player.action.NEXT";
    public static final String ACTION_PREV = "app.melodic.player.action.PREV";

    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_ARTIST = "artist";
    public static final String EXTRA_ALBUM = "album";
    public static final String EXTRA_COVER = "cover";
    public static final String EXTRA_IS_PLAYING = "isPlaying";
    public static final String EXTRA_MEDIA_CONTROLS_ENABLED = "mediaControlsEnabled";
    public static final String EXTRA_DURATION = "duration";
    public static final String EXTRA_POSITION = "position";

    private static final String CHANNEL_ID = "melodic_playback_v1";
    private static final int NOTIFICATION_ID = 7401;

    public static volatile boolean isPlaybackActive = false;

    private MediaSession mediaSession;
    private NotificationManager notificationManager;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private ExecutorService artExecutor;

    private String currentTitle = "Melodic";
    private String currentArtist = "";
    private String currentAlbum = "";
    private String currentCoverUrl = "";
    private Bitmap currentArtworkBitmap = null;
    private boolean currentIsPlaying = false;
    private boolean mediaControlsEnabled = true;
    private long currentDurationMs = 0L;
    private long currentPositionMs = 0L;
    private boolean foregroundStarted = false;
    private boolean hasAudioFocus = false;

    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
            hasAudioFocus = false;
            MelodicAudioPlugin.emitMediaAction("pause", null);
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            MelodicAudioPlugin.emitMediaAction("pause", null);
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
            MelodicAudioPlugin.emitMediaAction("duck", null);
        } else if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
            hasAudioFocus = true;
            MelodicAudioPlugin.emitMediaAction("unduck", null);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        artExecutor = Executors.newSingleThreadExecutor();
        createNotificationChannel();
        initMediaSession();
        initLocks();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && notificationManager != null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Reproducción de audio",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Controles de música en segundo plano");
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            notificationManager.createNotificationChannel(channel);
        }
    }

    private void initLocks() {
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Melodic::AudioPlaybackWakeLock");
            wakeLock.setReferenceCounted(false);
        }
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wm != null) {
            int wifiMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
            wifiLock = wm.createWifiLock(wifiMode, "Melodic::AudioWifiLock");
            wifiLock.setReferenceCounted(false);
        }
    }

    private void initMediaSession() {
        mediaSession = new MediaSession(this, "MelodicMediaSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                MelodicAudioPlugin.emitMediaAction("play", null);
            }

            @Override
            public void onPause() {
                MelodicAudioPlugin.emitMediaAction("pause", null);
            }

            @Override
            public void onSkipToNext() {
                MelodicAudioPlugin.emitMediaAction("next", null);
            }

            @Override
            public void onSkipToPrevious() {
                MelodicAudioPlugin.emitMediaAction("prev", null);
            }

            @Override
            public void onSeekTo(long pos) {
                MelodicAudioPlugin.emitMediaAction("seek", pos / 1000.0);
            }

            @Override
            public void onStop() {
                MelodicAudioPlugin.emitMediaAction("pause", null);
                releasePlaybackResources();
            }
        });
        mediaSession.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            isPlaybackActive = false;
            currentIsPlaying = false;
            releasePlaybackResources();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
            foregroundStarted = false;
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_PLAY_PAUSE.equals(action)) {
            MelodicAudioPlugin.emitMediaAction(currentIsPlaying ? "pause" : "play", null);
            return START_STICKY;
        }
        if (ACTION_NEXT.equals(action)) {
            MelodicAudioPlugin.emitMediaAction("next", null);
            return START_STICKY;
        }
        if (ACTION_PREV.equals(action)) {
            MelodicAudioPlugin.emitMediaAction("prev", null);
            return START_STICKY;
        }

        if (intent.hasExtra(EXTRA_TITLE)) {
            String t = intent.getStringExtra(EXTRA_TITLE);
            currentTitle = (t != null && !t.trim().isEmpty()) ? t : "Melodic";
        }
        if (intent.hasExtra(EXTRA_ARTIST)) {
            String a = intent.getStringExtra(EXTRA_ARTIST);
            currentArtist = a != null ? a : "";
        }
        if (intent.hasExtra(EXTRA_ALBUM)) {
            String al = intent.getStringExtra(EXTRA_ALBUM);
            currentAlbum = al != null ? al : "";
        }
        if (intent.hasExtra(EXTRA_IS_PLAYING)) {
            currentIsPlaying = intent.getBooleanExtra(EXTRA_IS_PLAYING, false);
        }
        if (intent.hasExtra(EXTRA_MEDIA_CONTROLS_ENABLED)) {
            mediaControlsEnabled = intent.getBooleanExtra(EXTRA_MEDIA_CONTROLS_ENABLED, true);
        }
        if (intent.hasExtra(EXTRA_DURATION)) {
            double durSec = intent.getDoubleExtra(EXTRA_DURATION, 0.0);
            currentDurationMs = durSec > 0 ? (long) (durSec * 1000.0) : 0L;
        }
        if (intent.hasExtra(EXTRA_POSITION)) {
            double posSec = intent.getDoubleExtra(EXTRA_POSITION, 0.0);
            currentPositionMs = posSec >= 0 ? (long) (posSec * 1000.0) : 0L;
        }

        String nextCover = intent.getStringExtra(EXTRA_COVER);
        if (nextCover == null) nextCover = "";
        boolean coverChanged = !nextCover.equals(currentCoverUrl);
        if (coverChanged) {
            currentCoverUrl = nextCover;
            if (nextCover.isEmpty()) {
                currentArtworkBitmap = null;
            } else {
                loadArtworkAsync(nextCover);
            }
        }

        isPlaybackActive = currentIsPlaying;
        mediaSession.setActive(mediaControlsEnabled);
        updateSessionState();
        publishNotification();
        if (currentIsPlaying) {
            acquirePlaybackResources();
        } else {
            releasePlaybackResources();
        }
        return START_STICKY;
    }

    private void acquirePlaybackResources() {
        if (wakeLock != null && !wakeLock.isHeld()) {
            try {
                wakeLock.acquire(4 * 60 * 60 * 1000L);
            } catch (Exception error) {
                Log.e("MelodicPlayback", "Unable to acquire playback wake lock", error);
            }
        }
        if (wifiLock != null && !wifiLock.isHeld()) {
            try {
                wifiLock.acquire();
            } catch (Exception error) {
                Log.e("MelodicPlayback", "Unable to acquire playback Wi-Fi lock", error);
            }
        }
        if (audioManager != null && !hasAudioFocus) {
            try {
                int result;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (audioFocusRequest == null) {
                        AudioAttributes attrs = new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                            .build();
                        audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                            .setAudioAttributes(attrs)
                            .setOnAudioFocusChangeListener(focusListener)
                            .build();
                    }
                    result = audioManager.requestAudioFocus(audioFocusRequest);
                } else {
                    result = audioManager.requestAudioFocus(
                        focusListener,
                        AudioManager.STREAM_MUSIC,
                        AudioManager.AUDIOFOCUS_GAIN
                    );
                }
                hasAudioFocus = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
                if (!hasAudioFocus) {
                    Log.w("MelodicPlayback", "Audio focus was not granted: " + result);
                }
            } catch (Exception error) {
                Log.e("MelodicPlayback", "Unable to request audio focus", error);
            }
        }
    }

    private void releasePlaybackResources() {
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {}
        }
        if (wifiLock != null && wifiLock.isHeld()) {
            try {
                wifiLock.release();
            } catch (Exception ignored) {}
        }
        if (audioManager != null && hasAudioFocus) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            } else {
                audioManager.abandonAudioFocus(focusListener);
            }
            hasAudioFocus = false;
        }
    }

    private void updateSessionState() {
        if (mediaSession == null) return;

        long actions = PlaybackState.ACTION_PLAY
            | PlaybackState.ACTION_PAUSE
            | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_SKIP_TO_NEXT
            | PlaybackState.ACTION_SKIP_TO_PREVIOUS
            | PlaybackState.ACTION_SEEK_TO
            | PlaybackState.ACTION_STOP;

        int state = currentIsPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
        PlaybackState playbackState = new PlaybackState.Builder()
            .setActions(actions)
            .setState(state, currentPositionMs, currentIsPlaying ? 1.0f : 0.0f)
            .build();
        mediaSession.setPlaybackState(playbackState);

        MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, currentDurationMs);

        if (currentArtworkBitmap != null && !currentArtworkBitmap.isRecycled()) {
            metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, currentArtworkBitmap);
            metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_ART, currentArtworkBitmap);
        }

        mediaSession.setMetadata(metaBuilder.build());
    }

    private PendingIntent serviceActionIntent(String action, int reqCode) {
        Intent i = new Intent(this, MediaPlaybackService.class);
        i.setAction(action);
        return PendingIntent.getService(
            this,
            reqCode,
            i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void publishNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            100,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        Notification.Action prevAction = new Notification.Action.Builder(
            Icon.createWithResource(this, android.R.drawable.ic_media_previous),
            "Anterior",
            serviceActionIntent(ACTION_PREV, 101)
        ).build();

        Notification.Action playPauseAction = new Notification.Action.Builder(
            Icon.createWithResource(
                this,
                currentIsPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play
            ),
            currentIsPlaying ? "Pausar" : "Reproducir",
            serviceActionIntent(ACTION_PLAY_PAUSE, 102)
        ).build();

        Notification.Action nextAction = new Notification.Action.Builder(
            Icon.createWithResource(this, android.R.drawable.ic_media_next),
            "Siguiente",
            serviceActionIntent(ACTION_NEXT, 103)
        ).build();

        builder
            .setSmallIcon(R.drawable.ic_melodic_note)
            .setContentTitle(currentTitle)
            .setContentText(currentArtist.isEmpty() ? currentAlbum : currentArtist)
            .setSubText(currentAlbum.isEmpty() ? null : currentAlbum)
            .setContentIntent(contentIntent)
            .setOngoing(currentIsPlaying)
            .setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC);

        if (mediaControlsEnabled) {
            builder.addAction(prevAction)
                .addAction(playPauseAction)
                .addAction(nextAction)
                .setStyle(
                new Notification.MediaStyle()
                    .setMediaSession(mediaSession.getSessionToken())
                    .setShowActionsInCompactView(0, 1, 2)
                );
        }

        if (currentArtworkBitmap != null && !currentArtworkBitmap.isRecycled()) {
            builder.setLargeIcon(currentArtworkBitmap);
        }

        Notification notification = builder.build();

        if (currentIsPlaying) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                    );
                } else {
                    startForeground(NOTIFICATION_ID, notification);
                }
                foregroundStarted = true;
            } catch (Exception error) {
                Log.e("MelodicPlayback", "Unable to start foreground playback service", error);
                if (notificationManager != null) {
                    notificationManager.notify(NOTIFICATION_ID, notification);
                }
            }
        } else {
            if (foregroundStarted) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(STOP_FOREGROUND_DETACH);
                }
                foregroundStarted = false;
            }
            if (notificationManager != null) {
                notificationManager.notify(NOTIFICATION_ID, notification);
            }
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        if (!currentIsPlaying) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
            stopSelf();
        }
        super.onTaskRemoved(rootIntent);
    }

    private void loadArtworkAsync(final String coverSource) {
        if (artExecutor == null || coverSource == null || coverSource.isEmpty()) return;
        artExecutor.execute(() -> {
            Bitmap decoded = null;
            try {
                if (coverSource.startsWith("data:image/")) {
                    int comma = coverSource.indexOf(',');
                    if (comma > 0) {
                        byte[] raw = Base64.decode(coverSource.substring(comma + 1), Base64.DEFAULT);
                        decoded = decodeBoundedBitmap(raw);
                    }
                } else if (coverSource.startsWith("http://") || coverSource.startsWith("https://")) {
                    HttpURLConnection conn = (HttpURLConnection) new URL(coverSource).openConnection();
                    conn.setConnectTimeout(4500);
                    conn.setReadTimeout(4500);
                    conn.setInstanceFollowRedirects(true);
                    conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Android)");
                    try {
                        if (conn.getResponseCode() >= 200 && conn.getResponseCode() < 300) {
                            try (InputStream is = conn.getInputStream()) {
                                Bitmap rawBmp = BitmapFactory.decodeStream(is);
                                if (rawBmp != null) {
                                    decoded = scaleDownIfLarge(rawBmp, 512);
                                }
                            }
                        }
                    } finally {
                        conn.disconnect();
                    }
                }
            } catch (Exception ignored) {
                decoded = null;
            }

            if (decoded != null && coverSource.equals(currentCoverUrl)) {
                final Bitmap finalBmp = decoded;
                currentArtworkBitmap = finalBmp;
                updateSessionState();
                publishNotification();
            }
        });
    }

    private static Bitmap decodeBoundedBitmap(byte[] bytes) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
        int sample = 1;
        while (maxDim / sample > 512) {
            sample *= 2;
        }
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = sample;
        Bitmap bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
        return bmp != null ? scaleDownIfLarge(bmp, 512) : null;
    }

    private static Bitmap scaleDownIfLarge(Bitmap bmp, int maxSize) {
        int w = bmp.getWidth();
        int h = bmp.getHeight();
        if (w <= maxSize && h <= maxSize) return bmp;
        float ratio = Math.min((float) maxSize / w, (float) maxSize / h);
        return Bitmap.createScaledBitmap(
            bmp,
            Math.max(1, Math.round(w * ratio)),
            Math.max(1, Math.round(h * ratio)),
            true
        );
    }

    @Override
    public void onDestroy() {
        isPlaybackActive = false;
        releasePlaybackResources();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
            mediaSession = null;
        }
        if (artExecutor != null) {
            artExecutor.shutdownNow();
            artExecutor = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
