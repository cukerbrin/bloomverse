package org.bloomverse.widget;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.Switch;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;

public final class SettingsActivity extends Activity {
    private LinearLayout content;

    @Override
    protected void onResume() {
        super.onResume();
        boolean configuring = AppWidgetManager.ACTION_APPWIDGET_CONFIGURE.equals(getIntent().getAction());
        int requestedId = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID);
        if (configuring) {
            setResult(RESULT_CANCELED, result(requestedId));
            if (!PlantWidget.owns(this, requestedId)) {
                finish();
                return;
            }
        }

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.rgb(247, 245, 233));
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(20), dp(20), dp(20), dp(20));
        scroll.addView(content);
        scroll.setOnApplyWindowInsetsListener((view, insets) -> {
            // System bar accessors also support the app's API 26 minimum.
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(scroll);

        addText(content, getString(R.string.demo_title), 24);
        addText(content, getString(R.string.hint), 16);
        addText(content, getString(R.string.timing), 14);
        if (PlantWidget.owns(this, requestedId)) {
            addEditor(requestedId, configuring);
        } else {
            int[] ids = PlantWidget.ids(this);
            if (ids.length == 0) {
                addText(content, getString(R.string.empty), 16);
            }
            for (int id : ids) {
                addEditor(id, false);
            }
        }
        PlantWidget.refresh(this);
    }

    private void addEditor(int id, boolean configuring) {
        LinearLayout editor = new LinearLayout(this);
        editor.setOrientation(LinearLayout.VERTICAL);
        editor.setPadding(0, dp(16), 0, 0);
        content.addView(editor);
        addText(editor, getString(R.string.widget_instance, id), 18);

        List<Catalog.Plant> plants = Catalog.load(this);
        if (plants.isEmpty()) {
            addText(editor, getString(R.string.unknown), 16);
            return;
        }
        WidgetState state = WidgetState.load(this, id);
        ArrayList<String> names = new ArrayList<>();
        int selected = 0;
        for (Catalog.Plant plant : plants) {
            if (state != null && plant.id().equals(state.plant())) {
                selected = names.size();
            }
            names.add(plant.name());
        }
        Spinner spinner = new Spinner(this);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this,
            android.R.layout.simple_spinner_dropdown_item, names);
        spinner.setAdapter(adapter);
        spinner.setSelection(selected);
        spinner.setMinimumHeight(dp(48));
        editor.addView(spinner);

        Switch phrases = new Switch(this);
        phrases.setText(R.string.hourly);
        phrases.setChecked(state == null || state.phrases());
        phrases.setMinimumHeight(dp(48));
        editor.addView(phrases);

        if (!configuring && state != null) {
            phrases.setOnCheckedChangeListener((button, enabled) -> {
                WidgetState current = WidgetState.load(this, id);
                if (current != null) {
                    save(id, current.plant(), enabled);
                }
            });
        }

        Button save = new Button(this);
        save.setText(R.string.save);
        save.setOnClickListener(view -> {
            if (save(id, plants.get(spinner.getSelectedItemPosition()).id(), phrases.isChecked())) {
                if (configuring) {
                    setResult(RESULT_OK, result(id));
                }
                if (configuring || getIntent().hasExtra(AppWidgetManager.EXTRA_APPWIDGET_ID)) {
                    finish();
                }
            }
        });
        editor.addView(save);
    }

    private boolean save(int id, String plant, boolean phrases) {
        if (!PlantWidget.owns(this, id)) {
            return false;
        }
        WidgetState.configure(this, id, plant, phrases, System.currentTimeMillis()).save(this, id);
        PlantWidget.refresh(this);
        return true;
    }

    private void addText(LinearLayout layout, String text, int size) {
        TextView label = new TextView(this);
        label.setText(text);
        label.setTextSize(size);
        label.setTextColor(Color.rgb(37, 54, 40));
        label.setPadding(0, dp(4), 0, dp(4));
        layout.addView(label, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    private Intent result(int id) {
        return new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
