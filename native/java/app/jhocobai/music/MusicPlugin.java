package app.jhocobai.music;

import android.content.ComponentName;
import android.content.Context;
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

@CapacitorPlugin(name="JhocoMusic")
public class MusicPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private static final ExecutorService files = Executors.newSingleThreadExecutor();
    private ListenableFuture<MediaController> controller;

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

    @PluginMethod public void offline(PluginCall call) {
        Context ctx=getContext().getApplicationContext();
        files.execute(()->{
            try {
                String action=call.getString("action","");
                if ("save".equals(action)) {
                    JSObject song=call.getObject("song");
                    OfflineStore.download(ctx,song);
                    Artwork.request(ctx,song,true,file->{});
                }
                if ("remove".equals(action)) {
                    File file=OfflineStore.file(ctx,call.getString("id"));
                    if(file.exists()&&!file.delete()) throw new java.io.IOException();
                    Artwork.saved(ctx,call.getString("id")).delete();
                }
                if ("check".equals(action)) {
                    JSONArray tracks=call.getArray("songs",new JSArray());
                    for(int i=0;i<tracks.length();i++){
                        org.json.JSONObject track=tracks.getJSONObject(i);
                        String id=track.getString("id");
                        if(OfflineStore.file(ctx,id).isFile()&&!Artwork.saved(ctx,id).exists())
                            Artwork.request(ctx,track,false,file->{});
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
                call.resolve(response);
            } catch(Exception e){call.reject("Could not update downloads",e);}
        });
    }
}
