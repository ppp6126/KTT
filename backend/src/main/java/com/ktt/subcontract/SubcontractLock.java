package com.ktt.subcontract;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/** M9: ฟิลด์ที่กระทบเงินของสัญญาจ้างช่วง แก้ได้เฉพาะตอนเป็นฉบับร่าง */
public final class SubcontractLock {

    private SubcontractLock() {
    }

    public record Terms(UUID projectId, UUID supplierId, BigDecimal amount, BigDecimal vatPct, BigDecimal retentionPct,
                        BigDecimal whtPct) {
    }

    /** ชื่อฟิลด์ที่ค่าต่างกัน (ตัวเลขเทียบด้วย compareTo ไม่สนใจ scale) */
    public static List<String> changedFields(Terms current, Terms requested) {
        List<String> out = new ArrayList<>();
        if (!Objects.equals(current.projectId(), requested.projectId())) {
            out.add("projectId");
        }
        if (!Objects.equals(current.supplierId(), requested.supplierId())) {
            out.add("supplierId");
        }
        if (differs(current.amount(), requested.amount())) {
            out.add("amount");
        }
        if (differs(current.vatPct(), requested.vatPct())) {
            out.add("vat");
        }
        if (differs(current.retentionPct(), requested.retentionPct())) {
            out.add("retentionPct");
        }
        if (differs(current.whtPct(), requested.whtPct())) {
            out.add("whtPct");
        }
        return out;
    }

    private static boolean differs(BigDecimal a, BigDecimal b) {
        BigDecimal x = a == null ? BigDecimal.ZERO : a;
        BigDecimal y = b == null ? BigDecimal.ZERO : b;
        return x.compareTo(y) != 0;
    }
}
