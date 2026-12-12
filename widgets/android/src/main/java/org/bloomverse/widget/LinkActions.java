package org.bloomverse.widget;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

final class LinkActions {
    private static final Executor THREADS = Executors.newSingleThreadExecutor();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final Set<Integer> BUSY = new HashSet<>();

    enum Status { CONNECTED, INVALID, UNAVAILABLE, LOCAL_ONLY, FORGOTTEN }

    static boolean busy(int id) {
        return BUSY.contains(id);
    }

    static void claim(Context context, int id, LinkRules.Invitation invitation, Consumer<Status> callback) {
        if (!PlantWidget.owns(context, id) || !BUSY.add(id)) return;
        Context app = context.getApplicationContext();
        THREADS.execute(() -> {
            LinkHttp.Result response = LinkHttp.exchange(invitation.origin, LinkHttp.Action.CLAIM, invitation.code);
            MAIN.post(() -> finish(app, id, true, response, callback));
        });
    }

    static void refresh(Context context, int id, Consumer<Status> callback) {
        LinkStore.Link link = LinkStore.load(context, id);
        if (link == null || !PlantWidget.owns(context, id) || !BUSY.add(id)) return;
        Context app = context.getApplicationContext();
        THREADS.execute(() -> {
            LinkHttp.Result response = LinkHttp.exchange(link.origin, LinkHttp.Action.REFRESH, link.token);
            MAIN.post(() -> finish(app, id, false, response, callback));
        });
    }

    static void forget(Context context, int id, Consumer<Status> callback) {
        if (!PlantWidget.owns(context, id) || !BUSY.add(id)) return;
        LinkStore.Link link = LinkStore.load(context, id);
        LinkStore.invalidate(context, id);
        PlantWidget.refresh(context);
        if (link == null) {
            BUSY.remove(id);
            callback.accept(Status.FORGOTTEN);
            return;
        }
        THREADS.execute(() -> {
            LinkHttp.Result response = LinkHttp.exchange(link.origin, LinkHttp.Action.UNLINK, link.token);
            MAIN.post(() -> {
                BUSY.remove(id);
                callback.accept(response.outcome() == LinkHttp.Outcome.UNAVAILABLE
                    ? Status.LOCAL_ONLY : Status.FORGOTTEN);
            });
        });
    }

    private static void finish(Context context, int id, boolean claim,
                               LinkHttp.Result response, Consumer<Status> callback) {
        BUSY.remove(id);
        if (!PlantWidget.owns(context, id)) {
            if (claim && response.link() != null) {
                LinkStore.Link orphan = response.link();
                THREADS.execute(() -> LinkHttp.exchange(orphan.origin, LinkHttp.Action.UNLINK, orphan.token));
            }
            return;
        }

        Status status;
        switch (response.outcome()) {
            case OK -> {
                boolean saved = LinkStore.store(context, id, response.link());
                if (claim && !saved) {
                    LinkStore.Link orphan = response.link();
                    THREADS.execute(() -> LinkHttp.exchange(orphan.origin, LinkHttp.Action.UNLINK, orphan.token));
                }
                status = saved ? Status.CONNECTED : Status.UNAVAILABLE;
            }
            case INVALID -> {
                if (!claim) LinkStore.invalidate(context, id);
                status = Status.INVALID;
            }
            default -> status = Status.UNAVAILABLE;
        }
        PlantWidget.refresh(context);
        callback.accept(status);
    }

    private LinkActions() {}
}
