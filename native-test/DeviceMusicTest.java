package app.jhocobai.music;

import android.content.*;
import android.net.Uri;
import android.provider.MediaStore.Audio.Media;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.media3.common.MediaItem;
import androidx.media3.exoplayer.ExoPlayer;
import java.io.OutputStream;
import java.nio.*;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class DeviceMusicTest {
    @Test public void scanAndPlayWav() throws Exception {
        var runner=InstrumentationRegistry.getInstrumentation();
        Context ctx=runner.getTargetContext();
        ContentResolver resolver=ctx.getContentResolver();
        ContentValues fields=new ContentValues();
        fields.put(Media.DISPLAY_NAME,"Jhocobai-test-"+System.nanoTime()+".wav");
        fields.put(Media.MIME_TYPE,"audio/wav");
        fields.put(Media.RELATIVE_PATH,"Music/");
        fields.put(Media.IS_PENDING,1);
        Uri file=resolver.insert(Media.EXTERNAL_CONTENT_URI,fields);
        assertNotNull(file);
        AtomicReference<ExoPlayer> handle=new AtomicReference<>();
        try {
            ByteBuffer bytes=ByteBuffer.allocate(64044).order(ByteOrder.LITTLE_ENDIAN);
            bytes.put("RIFF".getBytes()).putInt(64036).put("WAVEfmt ".getBytes()).putInt(16);
            bytes.putShort((short)1).putShort((short)1).putInt(8000).putInt(16000);
            bytes.putShort((short)2).putShort((short)16).put("data".getBytes()).putInt(64000);
            try(OutputStream out=resolver.openOutputStream(file)){out.write(bytes.array());}
            fields.clear();
            fields.put(Media.IS_PENDING,0);
            resolver.update(file,fields,null,null);
            String id="device:"+ContentUris.parseId(file);
            boolean found=false;
            for(int tries=0;tries<10&&!found;tries++){
                var songs=DeviceMusic.scan(ctx);
                for(int i=0;i<songs.length();i++)
                    if(id.equals(songs.getJSONObject(i).getString("id")))found=true;
                if(!found)Thread.sleep(300);
            }
            assertTrue("Track missing from MediaStore",found);
            runner.runOnMainSync(()->{
                ExoPlayer player=new ExoPlayer.Builder(ctx).build();
                handle.set(player);
                player.setVolume(0);
                player.setMediaItem(MediaItem.fromUri(DeviceMusic.uri(id)));
                player.prepare();
                player.play();
            });
            Thread.sleep(2200);
            runner.runOnMainSync(()->assertTrue(handle.get().getCurrentPosition()>100));
        } finally {
            runner.runOnMainSync(()->{if(handle.get()!=null)handle.get().release();});
            resolver.delete(file,null,null);
        }
    }
}
