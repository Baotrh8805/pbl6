/**
 * Kiểm tra xem chuỗi có phải toàn chữ in hoa (đặc trưng của âm Hán-Việt đứng riêng: TRÓC, THỦ TỔ, NHẤT TẾ...).
 * Chấp nhận chữ in hoa (kể cả tiếng Việt có dấu) và khoảng trắng.
 */
export function isAllUppercaseOrHanViet(str: string): boolean {
    const trimmed = str.trim();
    if (!trimmed || trimmed.length > 35) return false;
    // Không chứa bất kỳ chữ thường Latin hoặc tiếng Việt nào
    const hasLowercase = /[a-zàáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/u.test(trimmed);
    const hasUppercase = /[A-ZÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ]/u.test(trimmed);
    return !hasLowercase && hasUppercase;
}

/**
 * Kiểm tra xem một dòng có phải là dòng bắt đầu ví dụ, dịch nghĩa ví dụ, hoặc ghi chú phụ.
 */
export function isExampleOrNoteLine(line: string): boolean {
    const trimmed = line.trim();
    if (!trimmed) return false;
    // Ký tự đánh dấu đầu dòng ví dụ / bullet: ❖, ◆, ●, ■, ・, *, ※, ~, -
    if (/^[❖◆●■・*※~-]/.test(trimmed)) return true;
    // Nhãn bắt đầu ví dụ hoặc ghi chú
    if (/^(Ví dụ|Vi du|VD|Vd|Eg|Ex|Ghi chú|Note)\b/i.test(trimmed)) return true;
    // Chứa ký tự Kana tiếng Nhật (Hiragana hoặc Katakana) - đặc trưng của câu ví dụ tiếng Nhật
    if (/[ぁ-んァ-ヶ]/.test(trimmed)) return true;
    // Dòng dịch ví dụ nằm trọn trong ngoặc đơn hoặc ngoặc vuông
    if (/^[([（【].*[)\]）】]$/.test(trimmed)) return true;
    return false;
}

/**
 * Nội dung thẻ nhiều dòng: tách phần định nghĩa chính (head) và phần phụ/ví dụ (rest).
 * - Nếu dòng 1 là âm Hán-Việt in hoa độc lập (TRÓC, THỦ TỔ) và các dòng sau là nghĩa tiếng Việt:
 *   Gộp cả âm Hán-Việt lẫn các dòng nghĩa tiếng Việt vào head để in đậm/nổi bật!
 * - Các dòng ví dụ (bắt đầu bằng ❖, ◆, câu tiếng Nhật, dòng dịch trong ngoặc...) được xếp vào rest (in thường, nhỏ hơn).
 */
export function splitContent(content: string): { head: string; rest: string } {
    if (!content) return { head: "", rest: "" };
    const rawLines = content.split(/\r?\n/);
    const lines = rawLines.map((l) => l.trim()).filter((l) => l.length > 0);
    if (lines.length === 0) return { head: "", rest: "" };
    if (lines.length === 1) return { head: lines[0], rest: "" };

    const first = lines[0];

    // Nếu dòng 1 là âm Hán-Việt in hoa độc lập (TRÓC, THỦ TỔ)
    if (
        isAllUppercaseOrHanViet(first) &&
        !first.includes(" - ") &&
        !first.includes(":")
    ) {
        // Thu thập tất cả các dòng nghĩa tiếng Việt trước khi gặp dòng ví dụ/ghi chú đầu tiên
        let splitIdx = 1;
        while (splitIdx < lines.length && !isExampleOrNoteLine(lines[splitIdx])) {
            splitIdx++;
        }
        if (splitIdx > 1) {
            return {
                head: lines.slice(0, splitIdx).join("\n"),
                rest: lines.slice(splitIdx).join("\n"),
            };
        }
    }

    // Mặc định: Dòng 1 là head, các dòng sau là rest
    return {
        head: first,
        rest: lines.slice(1).join("\n"),
    };
}

/**
 * Trích xuất định nghĩa ngắn gọn để hiển thị trên 1 dòng trong danh sách tóm tắt (StudySummary):
 * - Nếu dòng 1 chỉ là âm Hán-Việt in hoa (TRÓC, THỦ TỔ) và có dòng 2 -> ghép thành: "TRÓC - [Nghĩa dòng 2]"
 * - Ngược lại: trả về dòng đầu tiên (head) như bình thường.
 */
export function formatSummaryMeaning(content: string): string {
    if (!content) return "";
    const lines = content.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
    if (lines.length === 0) return "";
    if (lines.length === 1) return lines[0];

    const first = lines[0];
    if (
        isAllUppercaseOrHanViet(first) &&
        !first.includes(" - ") &&
        !first.includes(":")
    ) {
        const defLine = lines.slice(1).find((l) => !isExampleOrNoteLine(l));
        if (defLine) {
            return `${first} - ${defLine}`;
        }
    }

    return first;
}
