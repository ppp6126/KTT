package com.ktt.backup;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** L6: กัน CSV/formula injection ในช่องข้อความ */
class CsvFormulaTest {

    @Test
    void prefixesFormulaLikeText() {
        assertEquals("'=HYPERLINK(\"https://evil\",\"x\")", CsvWriter.text("=HYPERLINK(\"https://evil\",\"x\")"));
        assertEquals("'+cmd|' /C calc'!A0", CsvWriter.text("+cmd|' /C calc'!A0"));
        assertEquals("'-2+3", CsvWriter.text("-2+3"));
        assertEquals("'@SUM(A1)", CsvWriter.text("@SUM(A1)"));
        assertEquals("'\tx", CsvWriter.text("\tx"));
        assertEquals("'\rx", CsvWriter.text("\rx"));
    }

    @Test
    void leavesPlainTextAndRealNumbersAlone() {
        assertEquals("บริษัท ทดสอบ", CsvWriter.text("บริษัท ทดสอบ"));
        assertEquals("-150.25", CsvWriter.text("-150.25"));
        assertEquals("+66", CsvWriter.text("+66"));
        assertEquals("", CsvWriter.text(""));
        assertNull(CsvWriter.text(null));
    }

    @Test
    void neutralizedValueIsStillQuotedWhenNeeded() {
        assertEquals("\"'=1+1,2\"", CsvWriter.cell(CsvWriter.text("=1+1,2")));
    }
}
