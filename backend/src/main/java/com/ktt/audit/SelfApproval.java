package com.ktt.audit;

import java.util.LinkedHashMap;
import java.util.Map;

/** owner อนุมัติเอกสารที่ตัวเองสร้างได้ (บริษัทเล็ก) แต่ audit ต้องระบุ "selfApproved": true ให้ตรวจย้อนหลังได้ */
public final class SelfApproval {

    public static final String KEY = "selfApproved";

    private SelfApproval() {
    }

    /** คืนสำเนาของ after พร้อม selfApproved=true ถ้าผู้อนุมัติเป็นผู้สร้าง/ผู้ขอเอง */
    public static Map<String, Object> mark(Map<String, ?> after, boolean self) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (after != null) {
            out.putAll(after);
        }
        if (self) {
            out.put(KEY, true);
        }
        return out;
    }
}
