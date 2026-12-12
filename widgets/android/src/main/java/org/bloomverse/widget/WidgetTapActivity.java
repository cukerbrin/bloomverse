package org.bloomverse.widget;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

public final class WidgetTapActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        int id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID);
        if (PlantWidget.owns(this, id)) {
            LinkStore.Link link = LinkStore.load(this, id);
            if (LinkStore.canRender(this, id, link, System.currentTimeMillis())) {
                Uri profile = Uri.parse(LinkRules.profile(link.origin, link.plantId).toString());
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, profile).addCategory(Intent.CATEGORY_BROWSABLE));
                    finish();
                    return;
                } catch (ActivityNotFoundException missingBrowser) {
                    // Give the owner access to the local widget settings instead.
                }
            }
            startActivity(new Intent(this, SettingsActivity.class)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id));
        }
        finish();
    }
}
