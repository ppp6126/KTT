package com.ktt.common;

import io.quarkus.hibernate.orm.panache.Panache;

import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** แปลง id หลายตัวเป็นชื่อ/รหัสในคิวรีเดียว (ไว้แสดงในรายการ) */
public final class IdNames {

    private IdNames() {
    }

    /**
     * รัน native query ที่คืน (id, ข้อความ) โดยส่ง id ที่ไม่ซ้ำและไม่ใช่ null เป็นพารามิเตอร์ {@code :ids}
     * เช่น {@code "select id, code from projects where id in (:ids)"} ; ไม่มี id เลยจะไม่คิวรี
     */
    public static Map<UUID, String> load(String sql, Collection<UUID> ids) {
        Map<UUID, String> out = new HashMap<>();
        Set<UUID> unique = new HashSet<>(ids);
        unique.remove(null);
        if (unique.isEmpty()) {
            return out;
        }
        @SuppressWarnings("unchecked")
        List<Object[]> rows = Panache.getEntityManager().createNativeQuery(sql).setParameter("ids", unique).getResultList();
        rows.forEach(r -> out.put(SqlValues.uuid(r[0]), (String) r[1]));
        return out;
    }
}
