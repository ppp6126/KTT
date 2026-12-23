package com.ktt.subcontract;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** M9: สัญญาจ้างช่วงที่เริ่มแล้วแก้ฟิลด์ที่กระทบเงินไม่ได้ */
class SubcontractLockTest {

    private static final UUID P = UUID.randomUUID();
    private static final UUID S = UUID.randomUUID();

    private static SubcontractLock.Terms base() {
        return new SubcontractLock.Terms(P, S, new BigDecimal("100000.00"), new BigDecimal("7.00"), new BigDecimal("5"), new BigDecimal("3"));
    }

    @Test
    void sameValuesWithDifferentScaleAreNotChanges() {
        SubcontractLock.Terms req = new SubcontractLock.Terms(P, S, new BigDecimal("100000"), new BigDecimal("7"), new BigDecimal("5.00"), new BigDecimal("3.0"));
        assertEquals(List.of(), SubcontractLock.changedFields(base(), req));
    }

    @Test
    void reportsEveryMoneyFieldThatChanged() {
        SubcontractLock.Terms req = new SubcontractLock.Terms(UUID.randomUUID(), UUID.randomUUID(), new BigDecimal("150000"),
                BigDecimal.ZERO, new BigDecimal("10"), new BigDecimal("1"));
        assertEquals(List.of("projectId", "supplierId", "amount", "vat", "retentionPct", "whtPct"), SubcontractLock.changedFields(base(), req));
    }

    @Test
    void onlyAmountChanged() {
        SubcontractLock.Terms req = new SubcontractLock.Terms(P, S, new BigDecimal("100000.01"), new BigDecimal("7"), new BigDecimal("5"), new BigDecimal("3"));
        assertEquals(List.of("amount"), SubcontractLock.changedFields(base(), req));
    }
}
