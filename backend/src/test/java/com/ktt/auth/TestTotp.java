package com.ktt.auth;

import java.util.Set;

/** ให้ integration test นอกแพ็กเกจ auth สร้างรหัส TOTP ได้ */
public final class TestTotp {

    private TestTotp() {
    }

    public static String code(String base32Secret) {
        return new TotpService().generate(Base32.decode(base32Secret), java.time.Instant.now().getEpochSecond() / 30);
    }

    /** รหัส 6 หลักที่รับประกันว่าผิด (ไม่ตรงกับรหัสในช่วงเวลา ±1 ที่ระบบยอมรับ) */
    public static String wrongCode(String base32Secret) {
        TotpService totp = new TotpService();
        byte[] key = Base32.decode(base32Secret);
        long now = java.time.Instant.now().getEpochSecond() / 30;
        Set<String> valid = new java.util.HashSet<>();
        for (long s = now - 2; s <= now + 2; s++) {
            valid.add(totp.generate(key, s));
        }
        for (int i = 0; ; i++) {
            String c = String.format("%06d", (i * 111111) % 1000000);
            if (!valid.contains(c)) {
                return c;
            }
        }
    }
}
