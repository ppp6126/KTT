package com.ktt.auth;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** H1(ง): บังคับ 2FA ตามสิทธิ์ ไม่ใช่แค่ตามรหัสบทบาทใน settings */
class MfaPolicyTest {

    private static final List<String> SETTING = List.of("owner", "admin");

    @Test
    void roleListedInSettingsRequiresMfa() {
        assertTrue(MfaPolicy.required("admin", Set.of(), SETTING));
        assertTrue(MfaPolicy.required("owner", Set.of(), SETTING));
    }

    @Test
    void customRoleWithAdminPermissionRequiresMfa() {
        for (String p : List.of("user.manage", "role.manage", "settings.manage", "backup.manage")) {
            assertTrue(MfaPolicy.required("it_helper", Set.of("customer.read", p), SETTING), p);
        }
    }

    @Test
    void approvalAndPaymentPermissionsRequireMfa() {
        for (String p : List.of("ap.approve", "purchase.approve", "quotation.approve", "contract.approve", "labor.pay")) {
            assertTrue(MfaPolicy.required("pm", Set.of(p), SETTING), p);
        }
    }

    @Test
    void ordinaryRoleDoesNotRequireMfa() {
        assertFalse(MfaPolicy.required("foreman", Set.of("project.read", "labor.read", "labor.write", "site.report"), SETTING));
        assertFalse(MfaPolicy.required("sales", Set.of(), null));
        assertFalse(MfaPolicy.required(null, null, null));
    }
}
