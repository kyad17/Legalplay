package bo.legalplay.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import android.graphics.Color;
import android.view.Window;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window window = getWindow();
        window.setStatusBarColor(Color.rgb(20, 40, 64));
        window.setNavigationBarColor(Color.rgb(20, 40, 64));
        window.getDecorView().setSystemUiVisibility(0);
    }

    @Override
    public void onPause() {
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().evaluateJavascript(
                "window.dispatchEvent(new Event('legalplay:background'))", null);
        }
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().evaluateJavascript(
                "window.dispatchEvent(new Event('legalplay:foreground'))", null);
        }
    }
}
