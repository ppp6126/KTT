package com.ktt;

import com.ktt.auth.TestTotp;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * ทดสอบการแก้ช่องโหว่ตามรายงานความปลอดภัย (H1, H2, M2, M4, M5, M6, L5) กับ PostgreSQL จริง:
 * owner สร้างผู้ใช้บทบาท admin และ foreman แล้วยืนยันว่าแต่ละบทบาททำสิ่งที่ไม่ควรทำไม่ได้
 * รันแยก JVM และฐานข้อมูลของตัวเอง: mvn test -Dtest=SecurityIT
 */
@QuarkusTest
class SecurityIT {

    private static final ZoneId BKK = ZoneId.of("Asia/Bangkok");
    private static final String ADMIN_EMAIL = "secadmin@ktt.local";
    private static final String ADMIN_PASSWORD = "Ktt-Sec-Adm-2026";
    private static final String FOREMAN_EMAIL = "secforeman@ktt.local";
    private static final String FOREMAN_PASSWORD = "Ktt-Sec-Frm-2026";

    /** ผลการ login ผู้ใช้ใหม่ครั้งแรก: token ที่ใช้งานได้เต็ม, secret ของ 2FA (null ถ้าระบบไม่บังคับ), restriction หลังเปลี่ยนรหัส */
    private record Session(String token, String mfaSecret, String restrictionAfterPasswordChange) {
    }

    private static Response get(String token, String url) {
        return given().auth().oauth2(token).get(url);
    }

    private static Response post(String token, String url, Object body) {
        return given().auth().oauth2(token).contentType(ContentType.JSON).body(body).post(url);
    }

    private static Response put(String token, String url, Object body) {
        return given().auth().oauth2(token).contentType(ContentType.JSON).body(body).put(url);
    }

    private static Map<String, Object> m(Object... kv) {
        Map<String, Object> out = new HashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            if (kv[i + 1] != null) {
                out.put((String) kv[i], kv[i + 1]);
            }
        }
        return out;
    }

    /** login ครั้งแรก → เปลี่ยนรหัสผ่าน → ตั้ง 2FA ถ้าระบบบังคับ */
    private static Session firstLogin(String email, String temp, String newPassword) {
        Response login = given().contentType(ContentType.JSON).body(Map.of("email", email, "password", temp)).post("/api/auth/login");
        login.then().statusCode(200).body("user.restriction", equalTo("password_change"));
        Response changed = post(login.path("accessToken"), "/api/auth/password/change",
                Map.of("currentPassword", temp, "newPassword", newPassword));
        changed.then().statusCode(200);
        String restriction = changed.path("user.restriction");
        String token = changed.path("accessToken");
        if (!"mfa_setup".equals(restriction)) {
            return new Session(token, null, restriction);
        }
        String secret = post(token, "/api/auth/mfa/setup", Map.of()).then().statusCode(200).extract().path("secret");
        Response enabled = post(token, "/api/auth/mfa/enable", Map.of("code", TestTotp.code(secret)));
        enabled.then().statusCode(200);
        return new Session(enabled.path("auth.accessToken"), secret, restriction);
    }

    @Test
    void securityFixes() {
        io.restassured.RestAssured.enableLoggingOfRequestAndResponseIfValidationFails();
        LocalDate today = LocalDate.now(BKK);

        // ---------------------------------------------------------------- owner (ผู้ใช้คนแรกของระบบ)
        String owner = firstLogin("admin@ktt.local", "Admin@12345", "Ktt-Sec-Own-2026").token();
        String ownerUserId = get(owner, "/api/auth/me").then().statusCode(200).extract().path("id");

        List<Map<String, Object>> roles = get(owner, "/api/roles").then().statusCode(200).extract().jsonPath().getList("$");
        Map<String, Map<String, Object>> byCode = new HashMap<>();
        roles.forEach(r -> byCode.put((String) r.get("code"), r));
        String ownerRoleId = (String) byCode.get("owner").get("id");
        String adminRoleId = (String) byCode.get("admin").get("id");
        String foremanRoleId = (String) byCode.get("foreman").get("id");
        @SuppressWarnings("unchecked")
        List<String> adminPerms = new ArrayList<>((List<String>) byCode.get("admin").get("permissions"));
        assertFalse(adminPerms.contains("cost.view"), "บทบาท admin ตั้งต้นต้องไม่เห็นต้นทุน");

        // owner ให้ admin ดูแดชบอร์ดได้ (ยังไม่มี cost.view) เพื่อตรวจว่าแดชบอร์ดไม่ส่งต้นทุน (M4)
        List<String> adminWithDashboard = new ArrayList<>(adminPerms);
        adminWithDashboard.add("dashboard.view");
        put(owner, "/api/roles/" + adminRoleId, m("code", "admin", "name", byCode.get("admin").get("name"),
                "description", byCode.get("admin").get("description"), "permissions", adminWithDashboard)).then().statusCode(200);

        String adminTemp = post(owner, "/api/users", m("email", ADMIN_EMAIL, "name", "ผู้ดูแลทดสอบ", "roleId", adminRoleId,
                "temporaryPassword", "Ktt-Temp-2026-a")).then().statusCode(201).extract().path("temporaryPassword");
        Response foremanCreated = post(owner, "/api/users", m("email", FOREMAN_EMAIL, "name", "โฟร์แมนทดสอบ", "roleId", foremanRoleId,
                "temporaryPassword", "Ktt-Temp-2026-b"));
        foremanCreated.then().statusCode(201);
        String foremanUserId = foremanCreated.path("user.id");

        Session adminSession = firstLogin(ADMIN_EMAIL, adminTemp, ADMIN_PASSWORD);
        assertEquals("mfa_setup", adminSession.restrictionAfterPasswordChange(), "admin มีสิทธิ์ผู้ดูแลระบบ ต้องตั้ง 2FA");
        String admin = adminSession.token();
        Session foremanSession = firstLogin(FOREMAN_EMAIL, "Ktt-Temp-2026-b", FOREMAN_PASSWORD);
        assertNull(foremanSession.restrictionAfterPasswordChange(), "foreman ไม่มีสิทธิ์อนุมัติหรือผู้ดูแล จึงไม่ถูกบังคับ 2FA");
        String foreman = foremanSession.token();

        // ---------------------------------------------------------------- H1: admin ยกระดับเป็น owner ไม่ได้
        post(admin, "/api/users", m("email", "evil-owner@ktt.local", "name", "x", "roleId", ownerRoleId,
                "temporaryPassword", "Ktt-Temp-2026-c")).then().statusCode(403).body("code", equalTo("owner_only"));
        post(admin, "/api/users/" + ownerUserId + "/reset-password", Map.of()).then().statusCode(403).body("code", equalTo("owner_only"));
        given().auth().oauth2(admin).post("/api/users/" + ownerUserId + "/reset-mfa").then().statusCode(403).body("code", equalTo("owner_only"));
        given().auth().oauth2(admin).post("/api/users/" + ownerUserId + "/revoke-sessions").then().statusCode(403).body("code", equalTo("owner_only"));
        put(admin, "/api/users/" + ownerUserId, m("name", "ถูกแก้", "roleId", ownerRoleId, "active", false))
                .then().statusCode(403).body("code", equalTo("owner_only"));
        put(admin, "/api/users/" + foremanUserId, m("name", "โฟร์แมนทดสอบ", "roleId", ownerRoleId, "active", true))
                .then().statusCode(403).body("code", equalTo("owner_only"));

        // H1: admin ให้สิทธิ์เกินสิทธิ์ตัวเองไม่ได้
        List<String> escalated = new ArrayList<>(adminWithDashboard);
        escalated.add("cost.view");
        put(admin, "/api/roles/" + adminRoleId, m("code", "admin", "name", "ผู้ดูแลระบบ", "permissions", escalated))
                .then().statusCode(403).body("code", equalTo("permission_escalation"));
        post(admin, "/api/roles", m("code", "shadow_admin", "name", "เงา", "permissions", List.of("user.read", "cost.view", "ap.approve")))
                .then().statusCode(403).body("code", equalTo("permission_escalation"));
        // บทบาท foreman มีแต่สิทธิ์ทั่วไป (ไม่มีต้นทุน/อนุมัติ/จ่ายเงิน/ผู้ดูแล) admin จึงสร้างผู้ใช้ให้ได้ตามปกติ
        String newForemanId = post(admin, "/api/users", m("email", "new-foreman@ktt.local", "name", "y", "roleId", foremanRoleId,
                "temporaryPassword", "Ktt-Temp-2026-d")).then().statusCode(201).extract().path("user.id");
        // บทบาทบัญชีมีสิทธิ์จ่ายค่าแรง (labor.pay) ที่ admin ไม่มี: มอบไม่ได้ และรีเซ็ตรหัส/2FA ของคนในบทบาทนั้นไม่ได้ (กันยึดบัญชี)
        String accountantRoleId = (String) byCode.get("accountant").get("id");
        post(admin, "/api/users", m("email", "new-accountant@ktt.local", "name", "z", "roleId", accountantRoleId,
                "temporaryPassword", "Ktt-Temp-2026-e")).then().statusCode(403).body("code", equalTo("permission_escalation"));
        String accountantUserId = post(owner, "/api/users", m("email", "secaccountant@ktt.local", "name", "บัญชีทดสอบ",
                "roleId", accountantRoleId, "temporaryPassword", "Ktt-Temp-2026-f")).then().statusCode(201).extract().path("user.id");
        post(admin, "/api/users/" + accountantUserId + "/reset-password", Map.of())
                .then().statusCode(403).body("code", equalTo("permission_escalation"));
        given().auth().oauth2(admin).post("/api/users/" + accountantUserId + "/reset-mfa")
                .then().statusCode(403).body("code", equalTo("permission_escalation"));
        // บัญชีทั่วไป admin ยังรีเซ็ตรหัสให้ได้
        post(admin, "/api/users/" + newForemanId + "/reset-password", m("temporaryPassword", "Ktt-Temp-2026-g")).then().statusCode(200);
        // แก้บทบาทที่ตัวเองสังกัดไม่ได้ แม้ไม่ได้เพิ่มสิทธิ์
        put(admin, "/api/roles/" + adminRoleId, m("code", "admin", "name", "ผู้ดูแลระบบ (แก้)", "permissions", adminWithDashboard))
                .then().statusCode(403).body("code", equalTo("cannot_modify_own_role"));
        // สร้างบทบาทที่อยู่ในสิทธิ์ตัวเองได้ตามปกติ
        post(admin, "/api/roles", m("code", "helpdesk", "name", "ช่วยเหลือผู้ใช้", "permissions", List.of("user.read", "audit.read")))
                .then().statusCode(201);
        get(owner, "/api/auth/me").then().statusCode(200).body("role.code", equalTo("owner"));

        // ---------------------------------------------------------------- M4: แดชบอร์ดของ admin ไม่มีต้นทุน
        get(admin, "/api/dashboard").then().statusCode(200)
                .body("kpis.billedYtd", notNullValue())
                .body("kpis.costMtd", nullValue()).body("kpis.costYtd", nullValue()).body("kpis.grossMarginYtdPct", nullValue())
                .body("months.size()", equalTo(12)).body("months[0].cost", nullValue()).body("months[11].cost", nullValue());
        get(owner, "/api/dashboard").then().statusCode(200).body("kpis.costYtd", notNullValue()).body("months[11].cost", notNullValue());

        // ---------------------------------------------------------------- M5: admin สำรองข้อมูลไม่ได้ (ไม่มี cost.view)
        post(admin, "/api/backups", Map.of()).then().statusCode(403);
        get(admin, "/api/backups").then().statusCode(403);
        get(owner, "/api/backups").then().statusCode(200);

        // ---------------------------------------------------------------- ข้อมูลของโครงการที่ foreman ไม่ได้เป็นสมาชิก
        String customerId = post(owner, "/api/customers", m("type", "person", "name", "คุณลูกค้า ความปลอดภัย", "phone", "0810000001"))
                .then().statusCode(201).extract().path("id");
        String projectId = post(owner, "/api/projects", m("name", "บ้านโครงการลับ", "customerId", customerId, "status", "active",
                "plannedStart", today.minusDays(10).toString(), "plannedEnd", today.plusDays(60).toString(), "budgetCost", 100000))
                .then().statusCode(201).extract().path("id");

        // ---------------------------------------------------------------- H2: ใบจ่ายค่าแรงของโครงการอื่น
        String workerId = post(owner, "/api/labor/workers", m("name", "ช่างทดสอบ", "dailyWage", 500, "otRate", 80, "active", true))
                .then().statusCode(201).extract().path("id");
        put(owner, "/api/labor/timesheets", m("projectId", projectId, "entries",
                List.of(m("workerId", workerId, "workDate", today.minusDays(1).toString(), "days", 1, "otHours", 0)))).then().statusCode(200);
        Response wage = post(owner, "/api/labor/wage-payments", m("from", today.minusDays(7).toString(), "to", today.toString(), "projectId", projectId));
        wage.then().statusCode(201).body("total", equalTo(500.0f));
        String wageId = wage.path("id");

        String foremanList = get(foreman, "/api/labor/wage-payments").then().statusCode(200).extract().asString();
        assertFalse(foremanList.contains(wageId), "foreman ต้องไม่เห็นใบจ่ายค่าแรงของโครงการที่ไม่ได้เป็นสมาชิก");
        assertFalse(foremanList.contains("ช่างทดสอบ"), "foreman ต้องไม่เห็นรายชื่อแรงงานในใบของโครงการอื่น");
        post(foreman, "/api/labor/wage-payments/" + wageId + "/void", Map.of()).then().statusCode(404);
        // ทำจ่ายต้องใช้สิทธิ์ labor.pay ที่ foreman ไม่มี
        post(foreman, "/api/labor/wage-payments/" + wageId + "/pay", m("paidDate", today.toString())).then().statusCode(403);

        post(owner, "/api/labor/wage-payments/" + wageId + "/pay", m("paidDate", today.toString())).then().statusCode(200)
                .body("status", equalTo("paid"));
        post(owner, "/api/labor/wage-payments/" + wageId + "/void", Map.of()).then().statusCode(409).body("code", equalTo("already_paid"));
        // วันที่จ่ายแล้วยังผูกกับใบเดิม จึงทำใบจ่ายซ้ำไม่ได้
        post(owner, "/api/labor/wage-payments", m("from", today.minusDays(7).toString(), "to", today.toString(), "projectId", projectId))
                .then().statusCode(400).body("code", equalTo("nothing_to_pay"));

        // ---------------------------------------------------------------- M6: ใบอนุญาตของโครงการอื่นเปิดไม่ได้
        String permitId = post(owner, "/api/permits", m("kind", "building_permit", "name", "ใบอนุญาตโครงการลับ", "projectId", projectId,
                "issueDate", today.minusDays(10).toString(), "expiryDate", today.plusDays(300).toString(), "notifyDays", 30))
                .then().statusCode(201).extract().path("id");
        String companyPermitId = post(owner, "/api/permits", m("kind", "other", "name", "ใบทะเบียนบริษัท",
                "issueDate", today.minusDays(10).toString(), "expiryDate", today.plusDays(300).toString(), "notifyDays", 30))
                .then().statusCode(201).extract().path("id");
        get(foreman, "/api/permits/" + permitId).then().statusCode(404);
        String permits = get(foreman, "/api/permits").then().statusCode(200).extract().asString();
        assertFalse(permits.contains(permitId), "รายการใบอนุญาตของ foreman ต้องไม่มีของโครงการอื่น");
        assertTrue(permits.contains(companyPermitId), "เอกสารของบริษัท (ไม่ผูกโครงการ) ยังเห็นได้ตามสิทธิ์ permit.read");
        get(foreman, "/api/attachments?ownerType=permit&ownerId=" + permitId).then().statusCode(404);
        get(foreman, "/api/permits/" + companyPermitId).then().statusCode(200);

        // M6: งานแจ้งซ่อมของโครงการอื่น
        String ticketId = post(owner, "/api/service/tickets", m("projectId", projectId, "title", "ประตูฝืด", "category", "other",
                "priority", "normal", "channel", "phone")).then().statusCode(201).extract().path("id");
        get(foreman, "/api/service/tickets/" + ticketId).then().statusCode(404);
        assertFalse(get(foreman, "/api/service/tickets").then().statusCode(200).extract().asString().contains(ticketId));
        get(foreman, "/api/attachments?ownerType=service_ticket&ownerId=" + ticketId).then().statusCode(404);
        put(foreman, "/api/service/warranties/" + projectId, m("warrantyUntil", today.plusYears(10).toString())).then().statusCode(404);

        // L5: งานซ่อมที่ไม่ผูกโครงการ foreman เห็นได้ แต่ไม่เห็นต้นทุน
        String openTicket = post(owner, "/api/service/tickets", m("customerId", customerId, "title", "ไฟดับ", "category", "electrical",
                "priority", "normal", "channel", "phone")).then().statusCode(201).extract().path("id");
        post(owner, "/api/service/tickets/" + openTicket + "/resolve", m("resolution", "เปลี่ยนเบรกเกอร์", "laborCost", 300, "materialCost", 120,
                "chargeAmount", 500)).then().statusCode(200).body("laborCost", equalTo(300.0f));
        get(foreman, "/api/service/tickets/" + openTicket).then().statusCode(200)
                .body("laborCost", nullValue()).body("materialCost", nullValue());
        get(foreman, "/api/service/tickets/stats").then().statusCode(200).body("warrantyCostYtd", nullValue());

        // ---------------------------------------------------------------- M2: เดารหัส 2FA ผิดเกินกำหนด → บัญชีถูกล็อก
        String wrong = TestTotp.wrongCode(adminSession.mfaSecret());
        Response c1 = given().contentType(ContentType.JSON).body(Map.of("email", ADMIN_EMAIL, "password", ADMIN_PASSWORD)).post("/api/auth/login");
        c1.then().statusCode(200).body("mfaRequired", equalTo(true));
        for (int i = 0; i < 3; i++) {
            given().contentType(ContentType.JSON).body(Map.of("mfaToken", c1.path("mfaToken"), "code", wrong))
                    .post("/api/auth/mfa/verify").then().statusCode(401).body("code", equalTo("invalid_mfa_code"));
        }
        // ขอ challenge ใหม่ (รหัสผ่านถูก) ต้องไม่รีเซ็ตตัวนับ และ challenge เก่าใช้ต่อไม่ได้
        Response c2 = given().contentType(ContentType.JSON).body(Map.of("email", ADMIN_EMAIL, "password", ADMIN_PASSWORD)).post("/api/auth/login");
        c2.then().statusCode(200).body("mfaRequired", equalTo(true));
        given().contentType(ContentType.JSON).body(Map.of("mfaToken", c1.path("mfaToken"), "code", wrong))
                .post("/api/auth/mfa/verify").then().statusCode(401).body("code", equalTo("mfa_expired"));
        for (int i = 0; i < 2; i++) {
            given().contentType(ContentType.JSON).body(Map.of("mfaToken", c2.path("mfaToken"), "code", wrong))
                    .post("/api/auth/mfa/verify").then().statusCode(401);
        }
        given().contentType(ContentType.JSON).body(Map.of("email", ADMIN_EMAIL, "password", ADMIN_PASSWORD)).post("/api/auth/login")
                .then().statusCode(423).body("code", equalTo("account_locked"));
    }
}
