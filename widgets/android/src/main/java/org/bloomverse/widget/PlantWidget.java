package org.bloomverse.widget;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Bundle;
import android.util.Log;
import android.util.LruCache;
import android.view.View;
import android.widget.RemoteViews;
import java.io.IOException;
import java.io.InputStream;

public final class PlantWidget extends AppWidgetProvider {
    private static final String TICK = "org.bloomverse.widget.TICK";
    private static final LruCache<String, Bitmap> ART = new LruCache<>(8);

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (TICK.equals(action) || Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_LOCALE_CHANGED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            refresh(context);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        refresh(context);
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        for (int id : ids) {
            WidgetState.delete(context, id);
            LinkStore.delete(context, id);
        }
        refresh(context);
    }

    @Override
    public void onDisabled(Context context) {
        cancel(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        refresh(context);
    }

    static int[] ids(Context context) {
        return AppWidgetManager.getInstance(context)
            .getAppWidgetIds(new ComponentName(context, PlantWidget.class));
    }

    static boolean owns(Context context, int id) {
        for (int widgetId : ids(context)) {
            if (id == widgetId) {
                return true;
            }
        }
        return false;
    }

    // Broadcasts and settings writes run on the main thread. A delayed alarm only reads
    // current preferences, so it cannot publish a phrase from an earlier revision.
    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        long now = System.currentTimeMillis();
        long next = Long.MAX_VALUE;
        for (int id : ids(context)) {
            WidgetState state = WidgetState.load(context, id);
            boolean linked = LinkStore.usesLink(context, id);
            LinkStore.Link link = linked ? LinkStore.load(context, id) : null;
            if (linked && !LinkStore.canRender(context, id, link, now)) {
                renderPlaceholder(context, manager, id, R.string.link_neutral);
                continue;
            }
            if (link != null) {
                next = Math.min(next, link.checkedAt + LinkRules.MAX_AGE_MS);
            }
            String avatar = link != null ? link.avatar : state == null ? null : state.plant();
            Catalog.Plant plant = avatar == null ? null : Catalog.find(context, avatar);
            if (plant == null) {
                if (state != null) {
                    renderPlaceholder(context, manager, id, R.string.unknown);
                }
                continue;
            }

            String phrase = "";
            if (state != null && state.phrases() && !plant.lines().isEmpty()) {
                long period = Hourly.period(now, state.anchor(), state.lastPeriod());
                if (period != state.lastPeriod()) {
                    state.at(period).save(context, id);
                }
                phrase = plant.lines().get(Hourly.index(period, plant.lines().size()));
                next = Math.min(next, Hourly.next(state.anchor(), period));
            }
            render(context, manager, id, plant, phrase, link != null);
        }

        if (next == Long.MAX_VALUE) {
            cancel(context);
        } else {
            context.getSystemService(AlarmManager.class).set(AlarmManager.RTC, next, tick(context));
        }
    }

    private static void render(Context context, AppWidgetManager manager, int id,
                               Catalog.Plant plant, String phrase, boolean linked) {
        int width = manager.getAppWidgetOptions(id)
            .getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        int layout = width >= 220 ? R.layout.widget_wide : R.layout.widget_compact;
        RemoteViews view = new RemoteViews(context.getPackageName(), layout);
        view.setImageViewBitmap(R.id.room, bitmap(context, "art/room_" + plant.id() + ".jpg"));
        view.setImageViewBitmap(R.id.plant, bitmap(context, "art/" + plant.id() + ".png"));
        view.setContentDescription(R.id.plant, context.getString(linked ? R.string.link_profile_accessibility : R.string.plant_accessibility, plant.name()));
        view.setTextViewText(R.id.phrase, phrase);
        view.setContentDescription(R.id.phrase, null);
        view.setViewVisibility(R.id.phrase, phrase.isEmpty() ? View.GONE : View.VISIBLE);

        PendingIntent settings = settings(context, id);
        view.setOnClickPendingIntent(R.id.plant, settings);
        view.setOnClickPendingIntent(R.id.widget_root, settings);
        manager.updateAppWidget(id, view);
    }

    private static void renderPlaceholder(Context context, AppWidgetManager manager, int id, int label) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.widget_loading);
        view.setTextViewText(R.id.widget_loading, context.getString(label));
        view.setOnClickPendingIntent(R.id.widget_loading, settings(context, id));
        manager.updateAppWidget(id, view);
    }

    private static PendingIntent settings(Context context, int id) {
        Intent intent = new Intent(context, WidgetTapActivity.class);
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        return PendingIntent.getActivity(context, id, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static Bitmap bitmap(Context context, String path) {
        Bitmap cached = ART.get(path);
        if (cached != null) {
            return cached;
        }
        try (InputStream stream = context.getAssets().open(path)) {
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inSampleSize = path.endsWith(".jpg") ? 2 : 1;
            Bitmap result = BitmapFactory.decodeStream(stream, null, options);
            if (result != null) {
                ART.put(path, result);
            }
            return result;
        } catch (IOException exception) {
            Log.e("BloomverseWidget", "Unable to read bundled plant art", exception);
            return null;
        }
    }

    private static PendingIntent tick(Context context) {
        Intent intent = new Intent(context, PlantWidget.class).setAction(TICK);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE);
    }

    private static void cancel(Context context) {
        context.getSystemService(AlarmManager.class).cancel(tick(context));
    }
}
