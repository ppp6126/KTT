package com.ktt.attachment;

import com.ktt.common.BaseEntity;
import com.ktt.common.SqlValues;
import io.quarkus.hibernate.orm.panache.Panache;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import org.hibernate.annotations.SQLRestriction;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** ไฟล์แนบที่ผูกกับข้อมูลใดก็ได้ (ownerType + ownerId) เช่น lead, customer, project, daily_report */
@Entity
@Table(name = "attachments")
@SQLRestriction("deleted_at is null")
public class Attachment extends BaseEntity {

    public String ownerType;
    public UUID ownerId;
    public String fileName;
    public String fileKey;
    public String mime;
    public String category;
    public long sizeBytes;

    public static List<Attachment> listFor(String ownerType, UUID ownerId) {
        return list("ownerType = ?1 and ownerId = ?2 order by createdAt desc", ownerType, ownerId);
    }

    public static long countFor(String ownerType, UUID ownerId) {
        return count("ownerType = ?1 and ownerId = ?2", ownerType, ownerId);
    }

    /** จำนวนไฟล์แนบ (ที่ไม่ถูกลบ) ของเจ้าของหลายรายการในคิวรีเดียว ; เจ้าของที่ไม่มีไฟล์จะไม่อยู่ใน map */
    public static Map<UUID, Long> countsFor(String ownerType, Collection<UUID> ownerIds) {
        Map<UUID, Long> out = new HashMap<>();
        if (ownerIds.isEmpty()) {
            return out;
        }
        @SuppressWarnings("unchecked")
        List<Object[]> rows = Panache.getEntityManager().createNativeQuery("""
                        select owner_id, count(*) from attachments where owner_type = :type and owner_id in (:ids)
                        and deleted_at is null group by owner_id""")
                .setParameter("type", ownerType).setParameter("ids", ownerIds).getResultList();
        rows.forEach(r -> out.put(SqlValues.uuid(r[0]), SqlValues.count(r[1])));
        return out;
    }
}
