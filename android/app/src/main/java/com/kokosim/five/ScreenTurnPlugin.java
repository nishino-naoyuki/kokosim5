package com.kokosim.five;

import android.content.pm.ActivityInfo;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 画面の向きを変える。アプリは横向きに固定していて、WebView は screen.orientation.lock を受け付けないので、
 * 歌詞を書く画面（src/ui/anthemWriter.ts）から、ここを呼んで縦にする。
 */
@CapacitorPlugin(name = "ScreenTurn")
public class ScreenTurnPlugin extends Plugin {

    @PluginMethod
    public void turn(PluginCall call) {
        boolean portrait = "portrait".equals(call.getString("to"));
        getActivity().runOnUiThread(() -> {
            // 横は AndroidManifest.xml と同じ。左右どちらの横持ちでもよい
            getActivity().setRequestedOrientation(
                portrait ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            );
            call.resolve();
        });
    }
}
