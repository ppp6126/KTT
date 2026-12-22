package com.ktt.audit;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/** H1(จ): owner อนุมัติของตัวเองได้ แต่ audit ต้องระบุ selfApproved */
class SelfApprovalTest {

    @Test
    void marksSelfApprovedAndKeepsOtherFields() {
        Map<String, Object> m = SelfApproval.mark(Map.of("status", "approved"), true);
        assertEquals("approved", m.get("status"));
        assertEquals(Boolean.TRUE, m.get("selfApproved"));
    }

    @Test
    void leavesMapUnchangedWhenApproverIsSomeoneElse() {
        Map<String, Object> m = SelfApproval.mark(Map.of("status", "approved"), false);
        assertEquals(Map.of("status", "approved"), m);
        assertFalse(m.containsKey("selfApproved"));
    }

    @Test
    void handlesNullAfterMap() {
        assertEquals(Map.of("selfApproved", true), SelfApproval.mark(null, true));
        assertEquals(Map.of(), SelfApproval.mark(null, false));
    }
}
