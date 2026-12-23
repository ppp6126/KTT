package com.ktt.common;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class DateRangesTest {

    private static final LocalDate D1 = LocalDate.of(2026, 10, 1);
    private static final LocalDate D2 = LocalDate.of(2026, 10, 2);

    @Test
    void endBeforeStartIsBadRequestWithGivenCodeAndMessage() {
        ApiException e = assertThrows(ApiException.class,
                () -> DateRanges.requireNotBefore(D2, D1, "invalid_dates", "วันสิ้นสุดต้องไม่ก่อนวันเริ่ม"));
        assertEquals(400, e.status());
        assertEquals("invalid_dates", e.code());
        assertEquals("วันสิ้นสุดต้องไม่ก่อนวันเริ่ม", e.getMessage());
    }

    @Test
    void sameDayOrLaterEndIsAccepted() {
        assertDoesNotThrow(() -> DateRanges.requireNotBefore(D1, D1, "invalid_dates", "x"));
        assertDoesNotThrow(() -> DateRanges.requireNotBefore(D1, D2, "invalid_dates", "x"));
    }

    @Test
    void missingDateSkipsCheck() {
        assertDoesNotThrow(() -> DateRanges.requireNotBefore(null, D1, "invalid_dates", "x"));
        assertDoesNotThrow(() -> DateRanges.requireNotBefore(D2, null, "invalid_dates", "x"));
        assertDoesNotThrow(() -> DateRanges.requireNotBefore(null, null, "invalid_dates", "x"));
    }
}
