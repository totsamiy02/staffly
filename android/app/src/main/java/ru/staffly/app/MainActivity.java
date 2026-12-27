package ru.staffly.app;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle state) {
        registerPlugin(StafflyPlugin.class);
        super.onCreate(state);
    }
}
