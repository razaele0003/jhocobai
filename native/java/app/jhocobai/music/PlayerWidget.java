package app.jhocobai.music;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import androidx.media3.common.Player;

public class PlayerWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context context,AppWidgetManager manager,int[] ids) {
        refresh(context,PlaybackService.active==null?null:PlaybackService.active.player);
    }
    @Override public void onReceive(Context ctx, Intent intent) {
        super.onReceive(ctx,intent);
        String action=intent.getAction();
        if("toggle".equals(action)||"next".equals(action)||"previous".equals(action)||"stop".equals(action)){
            PlaybackService service=PlaybackService.active;
            if(service!=null && service.player.getMediaItemCount()>0) service.command(action);
            else ctx.startActivity(new Intent(ctx,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
    }
    static void refresh(Context ctx,Player player) {
        AppWidgetManager manager=AppWidgetManager.getInstance(ctx);
        ComponentName name=new ComponentName(ctx,PlayerWidget.class);
        if(manager.getAppWidgetIds(name).length==0)return;
        RemoteViews views=new RemoteViews(ctx.getPackageName(),R.layout.player_widget);
        boolean ready=player!=null&&player.getCurrentMediaItem()!=null;
        PlaybackService active=PlaybackService.active;
        if(ready && active!=null && active.widgetCover!=null)
            views.setImageViewBitmap(R.id.cover,active.widgetCover);
        else views.setImageViewResource(R.id.cover,ready?android.R.drawable.ic_media_play:R.mipmap.ic_launcher);
        views.setTextViewText(R.id.track,ready?player.getMediaMetadata().title:"Jhocobai");
        views.setTextViewText(R.id.artist,ready?player.getMediaMetadata().artist:"Tap to choose a song");
        boolean playing=ready && player.getPlayWhenReady();
        views.setImageViewResource(R.id.toggle,playing?android.R.drawable.ic_media_pause:android.R.drawable.ic_media_play);
        views.setContentDescription(R.id.toggle,playing?"Pause":"Play");
        int flags=PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent open=PendingIntent.getActivity(ctx,0,new Intent(ctx,MainActivity.class),flags);
        views.setOnClickPendingIntent(R.id.widget_root,open);
        int[] ids={R.id.previous,R.id.toggle,R.id.next,R.id.stop};
        String[] actions={"previous","toggle","next","stop"};
        for(int i=0;i<ids.length;i++) {
            Intent intent=new Intent(ctx,PlayerWidget.class).setAction(actions[i]);
            views.setOnClickPendingIntent(ids[i],ready?PendingIntent.getBroadcast(ctx,i+1,intent,flags):open);
        }
        manager.updateAppWidget(name,views);
    }
}
