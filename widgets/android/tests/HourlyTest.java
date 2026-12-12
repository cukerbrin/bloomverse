package org.bloomverse.widget;

public final class HourlyTest {
    public static void main(String[] args) {
        long anchor = 100_000_000L;
        long hour = Hourly.HOUR;
        expect(0, Hourly.period(anchor, anchor, 0));
        expect(0, Hourly.period(anchor + hour - 1, anchor, 0));
        expect(1, Hourly.period(anchor + hour, anchor, 0));
        expect(5, Hourly.period(anchor + 5 * hour + 700, anchor, 1));
        expect(5, Hourly.period(anchor - hour, anchor, 5));
        expect(anchor + 6 * hour, Hourly.next(anchor, 5));
        expect(0, Hourly.index(0, 12));
        expect(11, Hourly.index(11, 12));
        expect(0, Hourly.index(12, 12));
        expect(-1, Hourly.index(4, 0));
        System.out.println("10 Android hourly assertions passed");
    }

    private static void expect(long expected, long actual) {
        if (expected != actual) {
            throw new AssertionError("Expected " + expected + ", got " + actual);
        }
    }
}
