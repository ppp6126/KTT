package com.ktt.common;

/** ตัวช่วยจัดการข้อความ */
public final class Texts {

    private Texts() {
    }

    /** ต่อบรรทัดใหม่ท้ายหมายเหตุเดิม (หมายเหตุเดิมเป็น null → ได้บรรทัดใหม่อย่างเดียว) */
    public static String appendLine(String notes, String line) {
        return (notes == null ? "" : notes + "\n") + line;
    }
}
