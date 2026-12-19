package app.jhocobai.music;

import android.app.DownloadManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import android.os.Handler;
import android.os.Looper;
import androidx.media3.common.Player;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.File;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import org.json.JSONArray;

import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name="JhocoMusic", permissions={
    @Permission(alias="audio", strings={"android.permission.READ_MEDIA_AUDIO"}),
    @Permission(alias="legacyAudio", strings={"android.permission.READ_EXTERNAL_STORAGE"})
})
public class MusicPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private static final ExecutorService files = Executors.newSingleThreadExecutor();
    private ListenableFuture<MediaController> controller;

    private String audioPermission() {
        return Build.VERSION.SDK_INT >= 33 ? "audio" : "legacyAudio";
    }

    @PluginMethod public void deviceMusic(PluginCall call) {
        String alias = audioPermission();
        if (getPermissionState(alias) != PermissionState.GRANTED && call.getBoolean("request",false)) {
            requestPermissionForAlias(alias, call, "audioPermissionResult");
        } else audioPermissionResult(call);
    }

    @PermissionCallback private void audioPermissionResult(PluginCall call) {
        if (getPermissionState(audioPermission()) != PermissionState.GRANTED) {
            JSObject result = new JSObject();
            result.put("granted",false);
            call.resolve(result);
            return;
        }
        Context app = getContext().getApplicationContext();
        files.execute(()->{
            try {
                JSObject result = new JSObject();
                result.put("songs", DeviceMusic.scan(app));
                result.put("granted",true);
                call.resolve(result);
            } catch(Exception failure) { call.reject("Cannot read music library"); }
        });
    }

    @Override public void load() {
        main.post(this::connect);
    }
    private void connect() {
        Context context=getContext();
        SessionToken token = new SessionToken(context,new ComponentName(context,PlaybackService.class));
        controller = new MediaController.Builder(context,token).buildAsync();
    }
    @Override protected void handleOnDestroy() {
        main.post(()->{ if(controller!=null) MediaController.releaseFuture(controller); });
    }

    private static final ExecutorService searchPool = Executors.newFixedThreadPool(2);
    @PluginMethod public void searchAudio(PluginCall call) {
        String query = call.getString("query","").trim();
        String provider = call.getString("provider","");
        if (query.isEmpty() || query.length()>200 || !("sc".equals(provider)||"yt".equals(provider))) {
            call.reject("Invalid search");
            return;
        }
        Context app = getContext().getApplicationContext();
        searchPool.execute(()->{
            try {
                String data = SongResolver.python(app).getModule("song_stream")
                    .callAttr("search",query,provider).toString();
                JSObject result = new JSObject();
                result.put("items",new JSArray(data));
                call.resolve(result);
            } catch(Exception | LinkageError ignored) { call.reject("Audio search unavailable"); }
        });
    }

    @PluginMethod public void saveJamendo(PluginCall call) {
        String id = call.getString("id", "");
        if (!id.matches("[0-9]{1,12}")) {
            call.reject("Invalid track");
            return;
        }
        Uri uri = Uri.parse("https://jhocobai.vercel.app/api/jamendo?download=" + id);
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                call.reject("Phone download requires Android 10 or newer");
                return;
            } else {
                String title = call.getString("title", "Jhocobai")
                    .replaceAll("[^\\p{L}\\p{N} _-]", "").trim();
                String name = title.substring(0, Math.min(60, title.length())) + "-" + id + "-" + System.currentTimeMillis() + ".mp3";
                DownloadManager manager = (DownloadManager)getContext().getSystemService(Context.DOWNLOAD_SERVICE);
                manager.enqueue(new DownloadManager.Request(uri)
                    .setTitle(name)
                    .setMimeType("audio/mpeg")
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name));
            }
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("Could not start the phone download", e);
        }
    }

    @PluginMethod public void control(PluginCall call) {
        main.post(()->{
            if (controller==null || (controller.isDone() && PlaybackService.active==null)) connect();
            controller.addListener(()->{
                try {
                    controller.get();
                    PlaybackService service=PlaybackService.active;
                    if(service==null) throw new IllegalStateException();
                    Player p=service.player;
                    String action=call.getString("action","");
                    switch(action) {
                        case "load": service.loadQueue(call.getArray("songs"),call.getInt("index",0),
                            call.getBoolean("shuffle",false),call.getBoolean("repeat",false),call.getString("direct","")); break;
                        case "seek": p.seekTo((long)(call.getDouble("value",0.0)*1000)); break;
                        case "volume": p.setVolume(call.getDouble("value",1.0).floatValue()); break;
                        case "shuffle": p.setShuffleModeEnabled(call.getBoolean("value",false)); break;
                        case "repeat": p.setRepeatMode(call.getBoolean("value",false)?Player.REPEAT_MODE_ONE:Player.REPEAT_MODE_ALL); break;
                        case "recover":
                            if(service.failedSong!=null && service.failureToken==call.getInt("token",-1))
                                service.recover(call.getObject("backup"));
                            break;
                        case "state": break;
                        default: service.command(action);
                    }
                    JSObject out=new JSObject();
                    out.put("generation",service.generation);
                    if (call.getInt("generation",-1)!=service.generation) out.put("queue",service.queue);
                    out.put("index",p.getCurrentMediaItemIndex());
                    out.put("playing",p.getPlayWhenReady() && p.getPlaybackState()!=Player.STATE_IDLE);
                    out.put("pos",p.getCurrentPosition()/1000.0);
                    out.put("repeat",p.getRepeatMode()==Player.REPEAT_MODE_ONE);
                    out.put("shuffle",p.getShuffleModeEnabled());
                    out.put("error",service.error);
                    if(service.failedSong!=null) {
                        out.put("failedSong",service.failedSong);
                        out.put("token",service.failureToken);
                    }
                    call.resolve(out);
                } catch(Exception e) {call.reject("Cannot connect to Android playback",e);}
            },main::post);
        });
    }

    @PluginMethod public void cover(PluginCall call) {
        JSObject song=call.getObject("song");
        if(song==null){call.reject("Missing song");return;}
        Artwork.request(getContext(),song,false,file->{
            JSObject out=new JSObject();
            if(file!=null)out.put("uri",android.net.Uri.fromFile(file).toString());
            call.resolve(out);
        });
    }

    @PluginMethod public void saveMp3(PluginCall call) {
        Context ctx=getContext().getApplicationContext();
        files.execute(()->{
            File temp=new File(ctx.getCacheDir(),"converted-mp3.part");
            try {
                int offset=call.getInt("offset",-1);
                int total=call.getInt("total",0);
                String data=call.getString("data","");
                if(offset<0 || total<1 || total>100*1024*1024 || data.length()>262144 ||
                   (offset>0 && temp.length()!=offset)) throw new java.io.IOException();
                byte[] chunk=android.util.Base64.decode(data,android.util.Base64.DEFAULT);
                if(chunk.length==0 || (long)offset+chunk.length>total) throw new java.io.IOException();
                try(java.io.FileOutputStream out=new java.io.FileOutputStream(temp,offset>0)){
                    out.write(chunk);
                }
                JSObject result=new JSObject();
                if(temp.length()==total) {
                    try(java.io.FileInputStream in=new java.io.FileInputStream(temp)){
                        result.put("song",LocalAudio.store(ctx,in,call.getString("name","Converted song")));
                    } finally {temp.delete();}
                }
                call.resolve(result);
            } catch(Exception e) {
                temp.delete();
                call.reject("Cannot save MP3",e);
            }
        });
    }

    @PluginMethod public void importAudio(PluginCall call) {
        Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        picker.addCategory(Intent.CATEGORY_OPENABLE);
        picker.setType("audio/*");
        picker.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        startActivityForResult(call,picker,"pickedAudio");
    }

    @ActivityCallback
    private void pickedAudio(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data=result.getData();
        if (result.getResultCode()!=android.app.Activity.RESULT_OK || data==null) {
            call.resolve(new JSObject());
            return;
        }
        Context ctx=getContext().getApplicationContext();
        files.execute(()->{
            android.content.ClipData selection=data.getClipData();
            int count=selection==null ? 1 : selection.getItemCount();
            JSONArray songs=new JSONArray();
            int skipped=0;
            for (int i=0; i<count; i++) {
                try {
                    Uri uri=selection==null ? data.getData() : selection.getItemAt(i).getUri();
                    songs.put(LocalAudio.copy(ctx,uri));
                } catch (Exception e) {
                    skipped++;
                }
            }
            if (songs.length()==0) {
                call.reject("Cannot import audio");
                return;
            }
            JSObject out=new JSObject();
            out.put("songs",songs);
            out.put("skipped",skipped);
            call.resolve(out);
        });
    }

    private void updateQueue(String id) {
        main.post(()->{
            PlaybackService service=PlaybackService.active;
            if (service!=null) service.fileChanged(id);
        });
    }

    @PluginMethod public void offline(PluginCall call) {
        Context ctx=getContext().getApplicationContext();
        files.execute(()->{
            try {
                String action=call.getString("action","");
                if ("save".equals(action)) {
                    JSObject song=call.getObject("song");
                    OfflineStore.download(ctx,song);
                    OfflineStore.remember(ctx,song);
                    updateQueue(song.getString("id"));
                    Artwork.request(ctx,song,true,file->{});
                }
                if ("remove".equals(action)) {
                    File file=OfflineStore.file(ctx,call.getString("id"));
                    if(file.exists()&&!file.delete()) throw new java.io.IOException();
                    Artwork.remove(ctx,call.getString("id"));
                    OfflineStore.index(ctx).edit().remove(call.getString("id")).commit();
                    updateQueue(call.getString("id"));
                }
                JSArray restored=new JSArray();
                if ("check".equals(action)) {
                    for(java.util.Map.Entry<String,?> entry : OfflineStore.index(ctx).getAll().entrySet()) {
                        String id=entry.getKey();
                        if(!OfflineStore.file(ctx,id).isFile()) {
                            OfflineStore.index(ctx).edit().remove(id).apply();
                            continue;
                        }
                        try {
                            org.json.JSONObject track=new org.json.JSONObject((String)entry.getValue());
                            if(id.equals(track.optString("id"))) restored.put(track);
                        } catch(Exception ignored) {}
                    }
                    JSONArray tracks=call.getArray("songs",new JSArray());
                    for(int i=0;i<tracks.length();i++){
                        org.json.JSONObject track=tracks.getJSONObject(i);
                        String id=track.getString("id");
                        if(OfflineStore.file(ctx,id).isFile()) {
                            if(!OfflineStore.index(ctx).contains(id)) OfflineStore.remember(ctx,track);
                            Artwork.request(ctx,track,false,file->{});
                        }
                    }
                }
                JSArray ids=new JSArray();
                JSONArray check=call.getArray("ids",new JSArray());
                for(int i=0;i<check.length();i++){
                    String id=check.getString(i);
                    if(OfflineStore.file(ctx,id).isFile())ids.put(id);
                }
                JSObject response=new JSObject();
                response.put("ids",ids);
                response.put("songs",restored);
                call.resolve(response);
            } catch(Exception e){call.reject("Could not update downloads",e);}
        });
    }
}
