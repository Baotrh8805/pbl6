import React from "react";
import { Modal } from "@/components/ui/Modal";

const kbd = "px-1.5 py-0.5 rounded bg-surface-container-high text-on-surface font-label-sm whitespace-nowrap";

const DEEP_ROWS: { keys: string[]; action: string }[] = [
    { keys: ["Space", "Enter"], action: "Lật thẻ / lật về mặt trước" },
    { keys: ["1", "2", "3", "4"], action: "Chấm Lại / Khó / Tốt / Dễ (chỉ khi đã lật thẻ)" },
    { keys: ["Z", "Ctrl+Z"], action: "Hoàn tác lượt chấm vừa rồi" },
    { keys: ["S"], action: "Bật / tắt xáo trộn thứ tự thẻ" },
    { keys: ["R"], action: "Nghe phát âm từ vựng / nghe lại" },
    { keys: ["?", "/"], action: "Mở / đóng bảng này" },
];

const SWIPE_ROWS: { keys: string[]; action: string }[] = [
    { keys: ["Space", "↑", "↓"], action: "Lật thẻ để xem nghĩa / lật lại mặt trước" },
    { keys: ["1", "←"], action: "Đánh dấu thẻ là \"Chưa thuộc\"" },
    { keys: ["2", "→"], action: "Đánh dấu thẻ là \"Thuộc rồi\"" },
    { keys: ["Z", "Ctrl+Z"], action: "Hoàn tác thẻ vừa lướt" },
    { keys: ["S"], action: "Bật / tắt xáo trộn thứ tự thẻ" },
    { keys: ["R"], action: "Nghe phát âm từ vựng" },
    { keys: ["?", "/"], action: "Mở / đóng bảng này" },
];

const TABLE_ROWS: { keys: string[]; action: string }[] = [
    { keys: ["S"], action: "Bật / tắt xáo trộn thứ tự các dòng trong bảng" },
    { keys: ["?", "/"], action: "Mở / đóng bảng hướng dẫn này" },
];

/** Bảng phím tắt trang học (spec 25/10 §3.2). Hỗ trợ cả chế độ Học sâu, Lướt thẻ và Dạng bảng. */
export const ShortcutHelpModal: React.FC<{ isOpen: boolean; onClose: () => void; studyMode?: "deep" | "swipe" | "table" }> = ({
    isOpen,
    onClose,
    studyMode = "deep",
}) => {
    const rows = studyMode === "swipe" ? SWIPE_ROWS : studyMode === "table" ? TABLE_ROWS : DEEP_ROWS;
    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            icon="keyboard"
            title={
                studyMode === "swipe"
                    ? "Phím tắt (Lướt thẻ)"
                    : studyMode === "table"
                      ? "Hướng dẫn & Phím tắt (Dạng bảng)"
                      : "Phím tắt khi học"
            }
            size="md"
        >
            <table className="w-full text-body-md">
                <tbody>
                    {rows.map((r) => (
                        <tr key={r.action} className="border-b border-surface-container-high last:border-0">
                            <td className="py-2 pr-3 align-top">
                                <span className="flex flex-wrap gap-1">
                                    {r.keys.map((k) => (
                                        <kbd key={k} className={kbd}>
                                            {k}
                                        </kbd>
                                    ))}
                                </span>
                            </td>
                            <td className="py-2 text-on-surface-variant">{r.action}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="mt-3 text-label-md text-on-surface-variant">
                {studyMode === "swipe"
                    ? "Chạm / bấm vào thẻ để lật qua lại. Trên điện thoại: vuốt trái = Chưa thuộc, vuốt phải = Thuộc rồi."
                    : studyMode === "table"
                      ? "Tick ô đầu cột để ẩn cột rồi bấm từng ô để lật xem; nhấn kéo vạch ⋮ giữa các cột để chỉnh độ rộng; bấm '...' để ghép thẻ hoặc xếp A-Z."
                      : "Chạm / bấm vào thẻ để lật qua lại. Trên điện thoại, khi đã lật: vuốt trái = Lại, vuốt phải = Tốt."}
            </p>
        </Modal>
    );
};
