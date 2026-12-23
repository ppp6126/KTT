package com.ktt.user;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** H1: มอบ/แก้บทบาทได้เฉพาะสิทธิ์ที่ผู้กระทำมีอยู่แล้ว */
class RoleRulesTest {

    private static final Set<String> ADMIN = Set.of("user.read", "user.manage", "role.manage", "audit.read", "settings.manage", "backup.manage");

    @Test
    void subsetOfOwnPermissionsIsAllowed() {
        assertTrue(RoleRules.withinPermissions(ADMIN, List.of("user.read", "audit.read")));
        assertTrue(RoleRules.withinPermissions(ADMIN, List.of()));
        assertTrue(RoleRules.withinPermissions(ADMIN, null));
    }

    @Test
    void permissionActorDoesNotHaveIsEscalation() {
        assertFalse(RoleRules.withinPermissions(ADMIN, List.of("user.read", "cost.view")));
        assertFalse(RoleRules.withinPermissions(ADMIN, List.of("ap.approve")));
    }

    @Test
    void missingListsOnlyPermissionsActorLacksSorted() {
        assertEquals(List.of("ap.approve", "cost.view"), RoleRules.missing(ADMIN, List.of("cost.view", "user.read", "ap.approve", "cost.view")));
        assertEquals(List.of(), RoleRules.missing(ADMIN, List.of("user.manage")));
    }

    @Test
    void actorWithNoPermissionsCanOnlyGrantEmptySet() {
        assertTrue(RoleRules.withinPermissions(Set.of(), List.of()));
        assertFalse(RoleRules.withinPermissions(null, List.of("user.read")));
    }

    @Test
    void onlyProtectedPermissionsNeedToBeHeldToGrant() {
        // admin มอบสิทธิ์ทั่วไปที่ตัวเองไม่มีได้ แต่สิทธิ์อ่อนไหว (ต้นทุน/อนุมัติ/จ่ายเงิน) ต้องมีเองก่อน
        assertEquals(List.of(), RoleRules.missingProtected(ADMIN, List.of("site.report", "labor.write", "lead.read")));
        assertEquals(List.of("ap.approve", "cost.view", "labor.pay"),
                RoleRules.missingProtected(ADMIN, List.of("site.report", "cost.view", "labor.pay", "ap.approve")));
        assertEquals(List.of(), RoleRules.missingProtected(ADMIN, null));
        assertEquals(List.of("finance.void", "purchase.write"),
                RoleRules.missingProtected(ADMIN, List.of("purchase.request", "purchase.write", "finance.void")));
    }
}
