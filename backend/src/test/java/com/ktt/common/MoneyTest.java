package com.ktt.common;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;

class MoneyTest {

    @Test
    void timesRoundsHalfUpToTwoDecimals() {
        assertEquals(new BigDecimal("1.01"), Money.times(new BigDecimal("3"), new BigDecimal("0.335")));
        assertEquals(new BigDecimal("2500.00"), Money.times(new BigDecimal("12.5"), new BigDecimal("200")));
        assertEquals(new BigDecimal("-150.00"), Money.times(new BigDecimal("-1"), new BigDecimal("150")));
    }

    @Test
    void timesTreatsNullAsZero() {
        assertEquals(new BigDecimal("0.00"), Money.times(null, new BigDecimal("99.99")));
        assertEquals(new BigDecimal("0.00"), Money.times(new BigDecimal("5"), null));
    }
}
