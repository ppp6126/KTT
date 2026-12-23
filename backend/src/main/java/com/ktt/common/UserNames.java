package com.ktt.common;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/** ดึงชื่อผู้ใช้หลายคนในคิวรีเดียว (ไว้แสดงผู้สร้าง/ผู้รับผิดชอบในรายการ) */
public final class UserNames {

    private UserNames() {
    }

    public static Map<UUID, String> of(Collection<UUID> ids) {
        return IdNames.load("select id, name from users where id in (:ids)", ids);
    }

    public static String one(UUID id) {
        return id == null ? null : of(java.util.Collections.singletonList(id)).get(id);
    }

    public static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
