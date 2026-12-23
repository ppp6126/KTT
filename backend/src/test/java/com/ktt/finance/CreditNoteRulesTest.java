package com.ktt.finance;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** L12: ตอนออกใบลดหนี้ ยอดลดหนี้สะสม (ที่ออกแล้ว) + ใบนี้ ต้องไม่เกินมูลค่าของเอกสารอ้างอิง */
class CreditNoteRulesTest {

    private static BigDecimal d(String s) {
        return new BigDecimal(s);
    }

    @Test
    void withinOriginalIsAllowed() {
        assertFalse(FinanceCalculator.creditExceeds(d("1000"), d("0"), d("400")));
        assertFalse(FinanceCalculator.creditExceeds(d("1000"), d("600"), d("400")));
    }

    @Test
    void twoConcurrentDraftsTogetherOverOriginalAreRejectedOnSecondIssue() {
        // ใบแรกออกไปแล้ว 700 ใบที่สองร่างไว้ 700 จากมูลค่าเดิม 1000 เดียวกัน
        assertTrue(FinanceCalculator.creditExceeds(d("1000"), d("700"), d("700")));
        assertTrue(FinanceCalculator.creditExceeds(d("1000"), d("0"), d("1000.01")));
    }
}
