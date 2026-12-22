package com.ktt.common;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class TextsTest {

    @Test
    void appendLineStartsFreshWhenNotesAreNull() {
        assertEquals("ยกเลิก: ซ้ำ", Texts.appendLine(null, "ยกเลิก: ซ้ำ"));
    }

    @Test
    void appendLineAddsNewLineAfterExistingNotes() {
        assertEquals("เดิม\nยกเลิก: ซ้ำ", Texts.appendLine("เดิม", "ยกเลิก: ซ้ำ"));
        // ข้อความว่างก็ยังขึ้นบรรทัดใหม่ เหมือนโค้ดเดิม
        assertEquals("\nยกเลิก: ", Texts.appendLine("", "ยกเลิก: "));
    }
}
