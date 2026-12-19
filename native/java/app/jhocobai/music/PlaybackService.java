package app.jhocobai.music;

import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import androidx.media3.common.*;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.ResolvingDataSource;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import androidx.media3.session.CommandButton;
import androidx.media3.session.SessionCommand;
import androidx.media3.session.SessionResult;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.Collections;
import java.io.File;
import java.util.ArrayList;
import org.json.JSONArray;
import org.json.JSONObject;

public class PlaybackService extends MediaSessionService {
    static PlaybackService active;
    ExoPlayer player;
    SongResolver resolver;
    MediaSession session;
    JSONArray queue = new JSONArray();
    String error = "";
    int generation;
    boolean retried;
    boolean switched;
    JSONObject secondSource;
    int failureToken;
    JSONObject failedSong;
    int directIndex = -1;
    android.graphics.Bitmap widgetCover;
    int artworkRequest;

    @Override public void onCreate() {
        super.onCreate();
        active = this;
        resolver = new SongResolver(this);
        ResolvingDataSource.Factory sources = new ResolvingDataSource.Factory(
            new DefaultDataSource.Factory(this), resolver);
        player = new ExoPlayer.Builder(this)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(sources))
            .setLoadControl(new DefaultLoadControl.Builder()
                .setBufferDurationsMs(15000, 50000, 350, 1500).build())
            .setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build();
        player.setRepeatMode(Player.REPEAT_MODE_ALL);
        PendingIntent launch = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        SessionCommand stop = new SessionCommand("app.jhocobai.music.STOP", Bundle.EMPTY);
        CommandButton stopButton = new CommandButton.Builder(CommandButton.ICON_STOP)
            .setDisplayName("Stop").setSessionCommand(stop).build();
        session = new MediaSession.Builder(this, player).setSessionActivity(launch)
            .setCustomLayout(Collections.singletonList(stopButton))
            .setCallback(new MediaSession.Callback() {
                @Override public MediaSession.ConnectionResult onConnect(MediaSession s, MediaSession.ControllerInfo c) {
                    return new MediaSession.ConnectionResult.AcceptedResultBuilder(s)
                        .setAvailableSessionCommands(MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS
                            .buildUpon().add(stop).build()).build();
                }
                @Override public ListenableFuture<SessionResult> onCustomCommand(MediaSession s,
                        MediaSession.ControllerInfo c, SessionCommand request, Bundle args) {
                    if (!stop.equals(request)) return MediaSession.Callback.super.onCustomCommand(s,c,request,args);
                    command("stop");
                    return Futures.immediateFuture(new SessionResult(SessionResult.RESULT_SUCCESS));
                }
            }).build();
        player.addListener(new Player.Listener() {
            @Override public void onMediaItemTransition(MediaItem item, int reason) {
                failedSong=null;
                if (reason != Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED) {
                    retried=false;
                    switched=false;
                    secondSource=null;
                }
                error = "";
                updateCover(item);
                refresh();
            }
            @Override public void onIsPlayingChanged(boolean playing) { refresh(); }
            @Override public void onPlayWhenReadyChanged(boolean ready, int reason) { refresh(); }
            @Override public void onPlayerError(PlaybackException failure) {
                int i = player.getCurrentMediaItemIndex();
                JSONObject song = queue.optJSONObject(i);
                if (song != null && song.optString("id").startsWith("device:")) {
                    player.pause();
                    error = "Cannot open this file. Check music access or refresh your library.";
                    refresh();
                    return;
                }
                if (song != null && song.optString("id").matches("(yt|sc):.+")) {
                    resolver.expire(song.optString("id"));
                    // Reopen an expired stream once at the current position. Media3
                    // retains playWhenReady, including a pause from the lock screen.
                    if (!retried && failure.errorCode >= 2000 && failure.errorCode < 3000) {
                        retried = true;
                        player.prepare();
                        return;
                    }
                    JSONArray backups = song.optJSONArray("alternates");
                    if (!switched && backups != null) {
                        secondSource=backups.optJSONObject(1);
                        if (recover(backups.optJSONObject(0))) return;
                    }
                    if (tryRemaining()) return;
                    player.pause();
                    error = "Audio unavailable for this recording. Try another version.";
                    refresh();
                    return;
                }
                if (!retried && song != null && !song.has("stream") && !OfflineStore.file(PlaybackService.this,song.optString("id")).exists()) {
                    boolean alternate = i != directIndex;
                    retried = alternate;
                    if (!alternate) directIndex = -1;
                    try {
                        player.replaceMediaItem(i, item(song,alternate));
                        player.prepare();
                        player.play();
                        return;
                    } catch (Exception ignored) {}
                }
                if (tryRemaining()) return;
                if(!switched && song!=null && !OfflineStore.file(PlaybackService.this,song.optString("id")).isFile()) {
                    JSONArray backups=song.optJSONArray("alternates");
                    if(backups!=null && recover(backups.optJSONObject(0)))return;
                    failedSong=song;
                    failureToken++;
                }
                player.pause();
                error = "Cannot play this track. Check your connection or choose a download.";
                refresh();
            }
        });
        refresh();
    }

    private boolean tryRemaining() {
        if (secondSource == null) return false;
        JSONObject remaining = secondSource;
        secondSource = null;
        switched = false;
        return recover(remaining);
    }

    boolean recover(JSONObject backup) {
        if(backup==null || switched)return false;
        int i=player.getCurrentMediaItemIndex();
        try {
            boolean resumeAfterFailure = failedSong != null;
            MediaItem replacement=item(backup,false);
            long position=player.getCurrentPosition();
            queue.put(i,backup);
            generation++;
            directIndex=-1;
            retried=false;
            switched=true;
            failedSong=null;
            error="";
            player.replaceMediaItem(i,replacement);
            player.seekTo(i,position);
            player.prepare();
            if (resumeAfterFailure) player.play();
            return true;
        } catch(Exception ignored) {return false;}
    }

    private void updateCover(MediaItem item) {
        int ticket=++artworkRequest;
        widgetCover=null;
        if(item==null)return;
        int index=player.getCurrentMediaItemIndex();
        JSONObject track=queue.optJSONObject(index);
        if(track==null || !item.mediaId.equals(track.optString("id")))return;
        Artwork.request(this,track,true,file->{
            if(file==null || active!=this || ticket!=artworkRequest)return;
            MediaItem current=player.getCurrentMediaItem();
            if(current==null || !current.mediaId.equals(item.mediaId) || player.getCurrentMediaItemIndex()!=index)return;
            try {
                byte[] bytes=Artwork.readFile(file);
                android.graphics.BitmapFactory.Options opts=new android.graphics.BitmapFactory.Options();
                opts.inSampleSize=2;
                widgetCover=android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);
                if(!java.util.Arrays.equals(current.mediaMetadata.artworkData,bytes)){
                    MediaMetadata metadata=current.mediaMetadata.buildUpon()
                        .setArtworkData(bytes,MediaMetadata.PICTURE_TYPE_FRONT_COVER).build();
                    player.replaceMediaItem(index,current.buildUpon().setMediaMetadata(metadata).build());
                }
                refresh();
            } catch(java.io.IOException ignored) {}
        });
    }

    MediaItem item(JSONObject song, boolean alternate) throws Exception {
        String id = song.getString("id");
        File local = OfflineStore.file(this,id);
        Uri uri;
        if (id.startsWith("device:")) uri = DeviceMusic.uri(id);
        else if (id.startsWith("jamendo:")) {
            uri = Uri.parse(song.getString("stream"));
            if (!"https".equals(uri.getScheme()) || uri.getHost() == null ||
                !uri.getHost().endsWith(".jamendo.com") || !id.substring(8).equals(uri.getQueryParameter("trackid")))
                throw new IllegalArgumentException("Invalid Jamendo stream");
        }
        else if (local.isFile()) uri = Uri.fromFile(local);
        else if (id.startsWith("yt:") || id.startsWith("sc:")) {
            if (!id.matches("yt:[A-Za-z0-9_-]{11}|sc:[0-9]{1,15}")) throw new IllegalArgumentException("Invalid recording");
            uri = Uri.parse("jhoco://song/" + id);
        }
        else if (id.startsWith("local:")) throw new java.io.FileNotFoundException();
        else if (id.startsWith("openverse:") || id.startsWith("archive:")) uri = Uri.parse(OfflineStore.freeUrl(song));
        else {
            String host = song.optBoolean("viaMirror") ^ alternate ? "discoveryprovider.audius.co" : "api.audius.co";
            uri = Uri.parse("https://" + host + "/v1/tracks/" + id + "/stream?app_name=Jhocobai");
        }
        MediaMetadata.Builder meta = new MediaMetadata.Builder().setTitle(song.optString("title"))
            .setArtist(song.optString("artist")).setIsPlayable(true);
        MediaItem.Builder media = new MediaItem.Builder().setMediaId(id).setUri(uri).setMediaMetadata(meta.build());
        if (id.startsWith("sc:")) media.setMimeType(MimeTypes.APPLICATION_M3U8);
        return media.build();
    }

    void loadQueue(JSONArray songs, int index, boolean shuffle, boolean repeat, String direct) throws Exception {
        ArrayList<MediaItem> items = new ArrayList<>();
        for(int i=0;i<songs.length();i++) items.add(item(songs.getJSONObject(i),false));
        if(index<0 || index>=items.size()) throw new IllegalArgumentException();
        directIndex = -1;
        JSONObject selected = songs.getJSONObject(index);
        if (direct.startsWith("https://") && Uri.parse(direct).getPath() != null
                && Uri.parse(direct).getPath().startsWith("/tracks/cidstream/")
                && !selected.optString("id").contains(":") && !selected.has("stream") && !OfflineStore.file(this,selected.getString("id")).isFile()) {
            items.set(index,items.get(index).buildUpon().setUri(direct).build());
            directIndex = index;
        }
        switched=false;
        secondSource=null;
        failedSong=null;
        queue = songs;
        generation++;
        retried = false;
        error = "";
        player.setShuffleModeEnabled(shuffle);
        player.setRepeatMode(repeat ? Player.REPEAT_MODE_ONE : Player.REPEAT_MODE_ALL);
        player.setMediaItems(items,index,0);
        player.prepare();
        player.play();
        refresh();
    }

    void fileChanged(String id) {
        // Media3 keeps the original URL in queued items until explicitly replaced.
        for (int i=queue.length()-1;i>=0;i--) {
            JSONObject song=queue.optJSONObject(i);
            if (song==null || !id.equals(song.optString("id"))) continue;
            try {
                if (id.startsWith("local:") && !OfflineStore.file(this,id).exists()) {
                    queue.remove(i);
                    generation++;
                    if (directIndex>i) directIndex--;
                    player.removeMediaItem(i);
                    continue;
                }
                boolean current=i==player.getCurrentMediaItemIndex();
                long position=player.getCurrentPosition();
                MediaItem replacement=item(song,false).buildUpon()
                    .setMediaMetadata(player.getMediaItemAt(i).mediaMetadata).build();
                if (directIndex==i) directIndex=-1;
                player.replaceMediaItem(i,replacement);
                if (current) {
                    player.seekTo(i,position);
                    if (player.getPlayWhenReady() && player.getPlaybackState()==Player.STATE_IDLE) player.prepare();
                }
            } catch(Exception ignored) {}
        }
        refresh();
    }

    void command(String action) {
        failedSong=null;
        switch(action) {
            case "toggle": if(player.getPlayWhenReady()) player.pause(); else command("play"); break;
            case "play":
                error = "";
                if(player.getPlaybackState()==Player.STATE_IDLE) player.prepare();
                player.play(); break;
            case "pause": player.pause(); break;
            case "next": player.seekToNextMediaItem(); command("play"); break;
            case "previous": player.seekToPreviousMediaItem(); command("play"); break;
            case "stop": player.pause(); player.stop(); player.seekTo(0); break;
        }
        refresh();
    }

    void refresh() { PlayerWidget.refresh(this, player); }

    @Override public MediaSession onGetSession(MediaSession.ControllerInfo controller) {
        return session;
    }
    @Override public void onDestroy() {
        active = null;
        session.release();
        player.release();
        PlayerWidget.refresh(this,null);
        super.onDestroy();
    }
}
