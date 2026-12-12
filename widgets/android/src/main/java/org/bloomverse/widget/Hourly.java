package org.bloomverse.widget;

final class Hourly {
    static final long HOUR = 3_600_000L;

    private Hourly() {}

    static long period(long now, long anchor, long lastPeriod) {
        return Math.max(lastPeriod, Math.max(0, (now - anchor) / HOUR));
    }

    static long next(long anchor, long period) {
        return anchor + (period + 1) * HOUR;
    }

    static int index(long period, int lineCount) {
        return lineCount == 0 ? -1 : (int) (period % lineCount);
    }
}
