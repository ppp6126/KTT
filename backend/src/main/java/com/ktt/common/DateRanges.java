package com.ktt.common;

import java.time.LocalDate;

/** ตรวจช่วงวันที่ในคำขอ */
public final class DateRanges {

    private DateRanges() {
    }

    /**
     * วันสิ้นสุดต้องไม่ก่อนวันเริ่ม ไม่เช่นนั้นโยน 400 ด้วย code/message ที่ให้
     * ถ้าวันใดวันหนึ่งเป็น null ถือว่าไม่ต้องตรวจ
     */
    public static void requireNotBefore(LocalDate start, LocalDate end, String code, String message) {
        if (start != null && end != null && end.isBefore(start)) {
            throw ApiException.badRequest(code, message);
        }
    }
}
