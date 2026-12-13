package org.bloomverse.widget;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.ViewGroup;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.text.InputFilter;
import android.text.InputType;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.Toast;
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
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        showEditors();
    }

    private void showEditors() {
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
        boolean usesLink = LinkStore.usesLink(this, id);
        LinkStore.Link link = usesLink ? LinkStore.load(this, id) : null;
        ArrayList<String> names = new ArrayList<>();
        int selected = 0;
        for (Catalog.Plant plant : plants) {
            if (state != null && plant.id().equals(state.plant())) {
                selected = names.size();
            }
            names.add(plant.name() + " · " + plant.species());
        }
        Spinner spinner = new Spinner(this);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this,
            android.R.layout.simple_spinner_dropdown_item, names);
        spinner.setAdapter(adapter);
        spinner.setSelection(selected);
        spinner.setMinimumHeight(dp(48));
        if (!usesLink) editor.addView(spinner);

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
        if (!usesLink) editor.addView(save);
        if (!configuring && state != null) addLinkEditor(editor, id, link, usesLink);
    }


    private void addLinkEditor(LinearLayout editor, int id, LinkStore.Link link, boolean usesLink) {
        if (link != null) {
            addText(editor, getString(R.string.link_connected, link.origin.toString()), 16);
            if (!LinkStore.canRender(this, id, link, System.currentTimeMillis())) {
                addText(editor, getString(R.string.link_expired), 14);
            }
            addAction(editor, R.string.link_refresh, !LinkActions.busy(id), () -> {
                LinkActions.refresh(this, id, this::linkResult);
                showEditors();
            });
            addAction(editor, R.string.link_forget, !LinkActions.busy(id), () ->
                new AlertDialog.Builder(this).setMessage(R.string.link_forget_confirm)
                    .setNegativeButton(android.R.string.cancel, null)
                    .setPositiveButton(R.string.link_forget, (dialog, which) -> {
                        LinkActions.forget(this, id, this::linkResult);
                        showEditors();
                    }).show());
            return;
        }

        if (usesLink) {
            addText(editor, getString(R.string.link_neutral), 16);
            addAction(editor, R.string.link_use_demo, !LinkActions.busy(id), () -> {
                LinkStore.delete(this, id);
                showEditors();
            });
        }

        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setSaveEnabled(false);
        input.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        input.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setFilters(new InputFilter[] { new InputFilter.LengthFilter(512) });
        input.setHint(R.string.link_hint);
        editor.addView(input);
        addAction(editor, R.string.link_review, !LinkActions.busy(id), () -> {
            LinkRules.Invitation invitation = LinkRules.parse(input.getText().toString());
            if (invitation == null) {
                input.setError(getString(R.string.link_input_invalid));
                return;
            }
            new AlertDialog.Builder(this).setTitle(R.string.link_connect_title)
                .setMessage(getString(R.string.link_confirm, invitation.origin.toString()))
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(R.string.link_connect, (dialog, which) -> {
                    input.getText().clear();
                    LinkActions.claim(this, id, invitation, this::linkResult);
                    showEditors();
                }).show();
        });
        if (LinkActions.busy(id)) addText(editor, getString(R.string.link_checking), 14);
    }

    private void addAction(LinearLayout parent, int label, boolean enabled, Runnable handler) {
        Button button = new Button(this);
        button.setText(label);
        button.setEnabled(enabled);
        button.setOnClickListener(view -> handler.run());
        parent.addView(button);
    }

    private void linkResult(LinkActions.Status status) {
        if (isFinishing() || isDestroyed()) return;
        int message = switch (status) {
            case CONNECTED -> R.string.link_updated;
            case INVALID -> R.string.link_invalid;
            case UNAVAILABLE -> R.string.link_unavailable;
            case LOCAL_ONLY -> R.string.link_local_only;
            case FORGOTTEN -> R.string.link_forgotten;
        };
        Toast.makeText(this, message, Toast.LENGTH_LONG).show();
        showEditors();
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
