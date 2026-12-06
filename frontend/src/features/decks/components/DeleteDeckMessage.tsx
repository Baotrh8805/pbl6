import type { Deck } from "@/types/api.types";
import { useDeckLearningPath } from "@/features/roadmap/useDeckLearningPath";

/** Mở xác nhận ngay; thông tin lộ trình được tra sau khi nội dung đã hiển thị. */
export const DeleteDeckMessage = ({ deck }: { deck: Deck }) => {
  const pathLink = useDeckLearningPath(deck);
  if (deck.deckType === "reference") {
    return (
      <div className="flex flex-col gap-2.5 text-sm text-slate-600">
        <p>
          Bộ thẻ tham chiếu <strong>"{deck.title}"</strong> sẽ bị xoá khỏi danh sách của bạn.
        </p>
        <p className="text-xs text-slate-500">
          Toàn bộ thẻ từ vựng và tiến độ ôn tập SRS trong các bộ thẻ gốc vẫn được giữ nguyên vẹn.
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2.5 text-sm text-slate-600">
      <p>Bộ thẻ <strong>"{deck.title}"</strong> và toàn bộ thẻ từ vựng bên trong sẽ bị xoá vĩnh viễn.</p>
      {pathLink ? (
        <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex flex-col gap-1">
          <div className="font-bold flex items-center gap-1.5 text-amber-800">
            <span className="material-symbols-outlined text-[16px]">info</span>
            Lưu ý về lộ trình học:
          </div>
          <p>
            Bộ thẻ này thuộc lộ trình <strong>«{pathLink.pathTitle}»</strong>. Khi xoá bộ thẻ, hệ thống chỉ xoá các từ vựng thuộc bộ thẻ này khỏi lộ trình; toàn bộ từ vựng thuộc các bộ thẻ khác và lộ trình học vẫn được giữ nguyên vẹn.
          </p>
        </div>
      ) : (
        <p className="text-xs text-slate-500 italic">
          * Lưu ý: Nếu bộ thẻ này thuộc bất kỳ lộ trình học nào, chỉ các từ vựng của bộ thẻ này bị xoá khỏi lộ trình, các từ vựng thuộc các bộ thẻ khác và lộ trình vẫn được bảo lưu nguyên vẹn.
        </p>
      )}
    </div>
  );
};
