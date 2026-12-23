package com.ktt.user;

import com.ktt.auth.MfaPolicy;
import com.ktt.security.Perm;

import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * กฎกันยกระดับสิทธิ์ (H1): สิทธิ์อ่อนไหว (เห็นต้นทุน, อนุมัติ/จ่ายเงิน, ผู้ดูแลระบบ) มอบให้ผู้อื่นได้เฉพาะคนที่มีสิทธิ์นั้นเอง
 * สิทธิ์ทั่วไป (เช่น รายงานหน้างาน งานขาย) ผู้ดูแลระบบมอบได้ตามปกติ ; owner มีทุกสิทธิ์จึงทำได้หมด
 */
public final class RoleRules {

    /**
     * สิทธิ์ที่มอบต่อได้เฉพาะผู้ที่มีสิทธิ์นั้นเอง: สิทธิ์ที่บังคับ 2FA ทั้งหมด, การเห็นต้นทุน/กำไร
     * และสิทธิ์ที่ทำให้เงินออกได้โดยไม่ผ่านขั้นอนุมัติ (สั่งซื้อที่อนุมัติอัตโนมัติใต้วงเงิน, ยกเลิก/ลดหนี้เอกสารขาย)
     */
    public static final Set<String> PROTECTED_PERMISSIONS = Stream.concat(MfaPolicy.SENSITIVE_PERMISSIONS.stream(),
                    Stream.of(Perm.COST_VIEW, Perm.PURCHASE_WRITE, Perm.FINANCE_VOID))
            .collect(Collectors.toUnmodifiableSet());

    private RoleRules() {
    }

    /** สิทธิ์อ่อนไหวใน wanted ที่ actor ไม่มี (ใช้ตรวจการมอบบทบาท แก้บทบาท และการรีเซ็ตบัญชีผู้อื่น) */
    public static List<String> missingProtected(Set<String> actor, Collection<String> wanted) {
        if (wanted == null) {
            return List.of();
        }
        return missing(actor, wanted.stream().filter(PROTECTED_PERMISSIONS::contains).toList());
    }

    /** true ถ้าสิทธิ์ทุกข้อใน wanted อยู่ใน actor */
    public static boolean withinPermissions(Set<String> actor, Collection<String> wanted) {
        return missing(actor, wanted).isEmpty();
    }

    /** สิทธิ์ใน wanted ที่ actor ไม่มี (เรียงตามรหัส ไม่ซ้ำ) */
    public static List<String> missing(Set<String> actor, Collection<String> wanted) {
        if (wanted == null || wanted.isEmpty()) {
            return List.of();
        }
        Set<String> out = new TreeSet<>();
        for (String p : wanted) {
            if (p != null && (actor == null || !actor.contains(p))) {
                out.add(p);
            }
        }
        return List.copyOf(out);
    }
}
