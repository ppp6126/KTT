-- =====================================================================
-- V13: แก้ช่องโหว่ตามรายงานความปลอดภัย (เพิ่มเท่านั้น ไม่ลบ/แก้ข้อมูลเดิม)
--   H2  สิทธิ์ "ทำจ่ายค่าแรง" แยกจาก labor.write
--   M7  snapshot บัญชีธนาคารผู้รับเงินลงใบสำคัญจ่ายตอนอนุมัติ
--   M8  กันตั้งหนี้ซ้ำจากงวดผู้รับเหมาช่วงเดียวกัน
-- (M2 ใช้คอลัมน์ users.failed_login_count เดิมนับรหัส 2FA ผิดร่วมกับรหัสผ่านผิด จึงไม่ต้องเพิ่มคอลัมน์)
-- =====================================================================

-- ---------------------------------------------------------------- H2: labor.pay
INSERT INTO permissions (code, module, action, description, sort_order) VALUES
    ('labor.pay', 'labor', 'pay', 'บันทึกว่าจ่ายค่าแรงแล้ว (ทำจ่าย)', 162)
ON CONFLICT (code) DO NOTHING;

-- owner ได้ทุกสิทธิ์ (TokenService ให้ owner ทุกสิทธิ์อยู่แล้ว แต่ผูกไว้ให้หน้าบทบาทแสดงตรงกัน) และฝ่ายบัญชีเป็นผู้จ่ายเงิน
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code = 'labor.pay'
WHERE r.code IN ('owner', 'accountant') AND r.deleted_at IS NULL
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------- M7: snapshot บัญชีผู้รับเงิน
ALTER TABLE payment_vouchers ADD COLUMN payee_bank_name varchar(100);
ALTER TABLE payment_vouchers ADD COLUMN payee_bank_account varchar(50);

-- ใบที่อนุมัติ/จ่ายแล้วก่อนหน้านี้: เก็บบัญชีปัจจุบันของผู้ขายไว้ เพื่อไม่ให้การแก้ทะเบียนผู้ขายหลังจากนี้เปลี่ยนเอกสารเก่า
UPDATE payment_vouchers v SET payee_bank_name = s.bank_name, payee_bank_account = s.bank_account
FROM suppliers s
WHERE s.id = v.supplier_id AND v.status IN ('approved', 'paid')
  AND v.payee_bank_name IS NULL AND v.payee_bank_account IS NULL;

-- ---------------------------------------------------------------- M8: หนึ่งงวดเบิก = บิลที่ยังใช้งานได้ไม่เกินหนึ่งใบ
-- ถ้ามีข้อมูลซ้ำอยู่แล้ว (เกิดจาก race เดิม) จะไม่สร้างดัชนีและแจ้งเตือนใน log ของ Flyway ให้ตรวจแก้ด้วยมือ
-- (ไม่ลบหรือยกเลิกบิลให้อัตโนมัติ) — การล็อกแถวงวดใน SubcontractService ยังกันซ้ำได้ระหว่างนั้น
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM ap_bills
        WHERE subcontract_claim_id IS NOT NULL AND status <> 'void' AND deleted_at IS NULL
        GROUP BY subcontract_claim_id HAVING count(*) > 1
    ) THEN
        RAISE WARNING 'V13: พบบิลเจ้าหนี้ซ้ำของงวดผู้รับเหมาช่วงเดียวกัน ยังไม่สร้าง ux_ap_bills_claim กรุณายกเลิกบิลที่ซ้ำแล้วสร้างดัชนีเอง';
    ELSE
        CREATE UNIQUE INDEX ux_ap_bills_claim ON ap_bills (subcontract_claim_id)
            WHERE subcontract_claim_id IS NOT NULL AND status <> 'void' AND deleted_at IS NULL;
    END IF;
END $$;
