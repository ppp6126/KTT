package com.ktt.auth;

import com.ktt.security.Perm;

import java.util.Collection;
import java.util.Set;

/**
 * ใครต้องใช้ 2FA (H1 ง): บทบาทที่อยู่ในค่าตั้ง auth.mfa_required_roles หรือบทบาทที่มีสิทธิ์ผู้ดูแลระบบ
 * หรือสิทธิ์อนุมัติ/จ่ายเงิน (ไม่ว่ารหัสบทบาทจะเป็นอะไร). ใช้ทั้งตอนออก token (ต้องตั้ง 2FA) และตอนปิด 2FA
 */
public final class MfaPolicy {

    /** สิทธิ์ที่ถ้ามีข้อใดข้อหนึ่ง ต้องใช้ 2FA เสมอ */
    public static final Set<String> SENSITIVE_PERMISSIONS = Set.of(
            // ผู้ดูแลระบบ
            Perm.USER_MANAGE, Perm.ROLE_MANAGE, Perm.SETTINGS_MANAGE, Perm.BACKUP_MANAGE,
            // อนุมัติ/จ่ายเงิน
            Perm.AP_APPROVE, Perm.PURCHASE_APPROVE, Perm.QUOTATION_APPROVE, Perm.CONTRACT_APPROVE, Perm.LABOR_PAY);

    private MfaPolicy() {
    }

    public static boolean required(String roleCode, Collection<String> permissions, Collection<String> requiredRoles) {
        if (roleCode != null && requiredRoles != null && requiredRoles.contains(roleCode)) {
            return true;
        }
        if (permissions == null) {
            return false;
        }
        for (String p : permissions) {
            if (SENSITIVE_PERMISSIONS.contains(p)) {
                return true;
            }
        }
        return false;
    }
}
