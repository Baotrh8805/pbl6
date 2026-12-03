import { SelectDropdown } from "@/components/ui/SelectDropdown";
import React, { useState } from "react";
import { MODERATION_STATUS_LABELS } from "@/lib/moderation";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { useAsync } from "@/lib/useAsync";
import { AdminPageHeader } from "@/features/admin/components/AdminPageHeader";
import { Pager } from "@/features/admin/components/Pager";
import { DictEntryEditor } from "@/features/admin/components/DictEntryEditor";
import { StatCard } from "@/features/admin/components/StatCard";
import { useAdminQuery, useDebouncedQueryParam } from "@/features/admin/useAdminQuery";
import { headOf } from "@/features/dictionary/dictUtils";
import {
  fetchDictAdminComments,
  fetchDictHistoryAdmin,
  fetchDictQueue,
  fetchDictStats,
  searchDictAdmin,
  syncDictToAi,
  type DictQueueFilter,
} from "@/services/adminDictionaryService";
import { extractErrorMessage } from "@/services/apiClient";
import type { DictKey, DictQueueGroup } from "@/types/dictionary.types";

type Tab = "queue" | "search" | "comments" | "history";
const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "queue", label: "Hàng chờ", icon: "pending_actions" },
  { key: "search", label: "Tìm & sửa", icon: "search" },
  { key: "comments", label: "Bình luận", icon: "forum" },
  { key: "history", label: "Lịch sử", icon: "history" },
];
const GROUP_LABELS: Record<DictQueueGroup, { label: string; cls: string }> = {
  reported: { label: "Bị báo cáo", cls: "bg-error/10 text-error" },
  en_only: { label: "Chỉ có nghĩa Anh", cls: "bg-warning/10 text-on-surface" },
  machine: { label: "Nghĩa máy chưa kiểm", cls: "bg-primary/10 text-primary" },
  verified: { label: "Đã kiểm", cls: "bg-secondary/10 text-secondary" },
};
const FILTERS: { key: DictQueueFilter; label: string }[] = [
  { key: "pending", label: "Cần kiểm (mặc định)" },
  { key: "reported", label: "Bị báo cáo" },
  { key: "en_only", label: "Chỉ có nghĩa Anh" },
  { key: "machine", label: "Nghĩa máy chưa kiểm" },
  { key: "verified", label: "Đã kiểm" },
  { key: "all", label: "Tất cả" },
];
const time = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "";
const select =
  "rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 text-body-sm text-on-surface focus:outline-none focus:border-primary transition-colors";

export const AdminDictionaryPage: React.FC = () => {
  // Mặc định 10 mục / trang
  const q = useAdminQuery({ tab: "queue", group: "pending", size: "10" });
  const tab = (TABS.some((t) => t.key === q.get("tab")) ? q.get("tab") : "queue") as Tab;
  const [open, setOpen] = useState<DictKey | null>(null);
  const [reload, setReload] = useState(0);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const stats = useAsync(fetchDictStats, [reload]);

  const sync = async () => {
    try {
      const r = await syncDictToAi();
      setSyncMsg(
        r.ok
          ? `Đã đồng bộ ai-service (phiên bản ${r.backendVersion}).`
          : "Chưa đồng bộ được ai-service (ai-service tắt hoặc lỗi)."
      );
    } catch (e) {
      setSyncMsg(extractErrorMessage(e));
    }
  };

  return (
    <section className="flex flex-col gap-space-lg pb-space-xl">
      <AdminPageHeader
        title="Từ điển"
        description="Kiểm và sửa từ điển gốc: nghĩa tiếng Việt, cách đọc, âm Hán-Việt, câu ví dụ. Bản sửa có hiệu lực cho mọi người và cho cả bóc tách tài liệu."
        actions={
          <Button variant="outline" size="sm" onClick={() => void sync()}>
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">sync</span>
            Đồng bộ ai-service
          </Button>
        }
      />
      {syncMsg && (
        <p role="status" className="p-3 rounded-lg bg-surface-container border border-surface-container-high text-body-sm text-on-surface">
          {syncMsg}
        </p>
      )}

      {/* 6 Thẻ KPI Thống kê Từ điển */}
      {stats.loading && !stats.data && <DictStatsSkeleton />}
      {stats.data && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
          <StatCard
            label="Có nghĩa Việt"
            value={stats.data.entriesVi}
            sub="Mục từ hoàn chỉnh"
            icon="translate"
            tone="success"
          />
          <StatCard
            label="Đã kiểm định"
            value={stats.data.verified}
            sub="Chuyên gia xác nhận"
            icon="verified"
            tone="default"
          />
          <button
            type="button"
            onClick={() => q.set({ tab: "queue", group: "machine" })}
            className="text-left rounded-2xl cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            title="Xem các mục chưa kiểm định"
          >
            <StatCard
              label="Chưa kiểm"
              value={stats.data.machine}
              sub="Cần duyệt thủ công"
              icon="pending"
              tone={stats.data.machine > 0 ? "warn" : "default"}
            />
          </button>
          <button
            type="button"
            onClick={() => q.set({ tab: "queue", group: "reported" })}
            className="text-left rounded-2xl cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            title="Xem các mục bị báo cáo"
          >
            <StatCard
              label="Báo cáo mở"
              value={stats.data.openReports}
              sub="Người học báo lỗi"
              icon="report"
              tone={stats.data.openReports > 0 ? "warn" : "default"}
            />
          </button>
          <StatCard
            label="Lượt tra (7 ngày)"
            value={stats.data.lookups7d}
            sub="Tần suất sử dụng"
            icon="query_stats"
            tone="default"
          />
          <StatCard
            label="Bình luận (7 ngày)"
            value={stats.data.comments7d}
            sub="Thảo luận cộng đồng"
            icon="forum"
            tone="default"
          />
        </div>
      )}

      {/* Dải Tabs điều hướng */}
      <nav aria-label="Mục quản lý từ điển" className="flex flex-wrap gap-1.5 p-1 bg-surface-container-low rounded-xl border border-surface-container-high w-fit">
        {TABS.map((t) => (
          <Link
            key={t.key}
            to={`/admin/dictionary?tab=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors ${
              tab === t.key
                ? "bg-surface-container-lowest text-primary shadow-xs"
                : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
            }`}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">{t.icon}</span>
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "queue" && <QueueTab q={q} reload={reload} onOpen={setOpen} />}
      {tab === "search" && <SearchTab onOpen={setOpen} />}
      {tab === "comments" && <CommentsTab q={q} reload={reload} onOpen={setOpen} />}
      {tab === "history" && <HistoryTab q={q} reload={reload} onOpen={setOpen} />}

      {open && (
        <DictEntryEditor
          entryKey={open}
          onClose={() => setOpen(null)}
          onChanged={() => setReload((n) => n + 1)}
        />
      )}
    </section>
  );
};

type Q = ReturnType<typeof useAdminQuery>;

const speakJapanese = (text: string, e?: React.MouseEvent) => {
  if (e) {
    e.stopPropagation();
    e.preventDefault();
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    const ut = new SpeechSynthesisUtterance(text);
    ut.lang = "ja-JP";
    ut.rate = 0.9;
    window.speechSynthesis.speak(ut);
  }
};

const QueueTab: React.FC<{ q: Q; reload: number; onOpen: (k: DictKey) => void }> = ({ q, reload, onOpen }) => {
  const pageSize = q.size || 10;
  const group = (FILTERS.some((f) => f.key === q.get("group")) ? q.get("group") : "pending") as DictQueueFilter;
  const [search, setSearch] = useDebouncedQueryParam(q, "q");

  const { data, loading, error } = useAsync(
    () =>
      fetchDictQueue({
        group,
        level: q.get("level"),
        kind: q.get("kind") as "word" | "kanji" | "",
        q: q.get("q"),
        page: q.page,
        size: pageSize,
      }),
    [q.key, pageSize],
    reload
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Bộ lọc Hàng chờ Từ điển */}
      <form
        className="flex flex-wrap gap-2.5 items-end p-space-md rounded-2xl border border-surface-container-high bg-surface-container-lowest shadow-xs"
        onSubmit={(e) => {
          e.preventDefault();
          q.set({ q: search.trim() || undefined });
        }}
      >
        <label className="flex flex-col gap-1 text-label-sm text-outline font-semibold">
          Nhóm hàng chờ
          <SelectDropdown
            className={select}
            value={group}
            onValueChange={(nextValue) => q.set({ group: nextValue })}
          >
            {FILTERS.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </SelectDropdown>
        </label>

        <label className="flex flex-col gap-1 text-label-sm text-outline font-semibold">
          Cấp JLPT
          <SelectDropdown
            className={select}
            value={q.get("level")}
            onValueChange={(nextValue) => q.set({ level: nextValue || undefined })}
          >
            <option value="">Mọi cấp độ</option>
            {["N5", "N4", "N3", "N2", "N1"].map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </SelectDropdown>
        </label>

        <label className="flex flex-col gap-1 text-label-sm text-outline font-semibold">
          Phân loại
          <SelectDropdown
            className={select}
            value={q.get("kind")}
            onValueChange={(nextValue) => q.set({ kind: nextValue || undefined })}
          >
            <option value="">Từ vựng + Kanji</option>
            <option value="word">Từ vựng</option>
            <option value="kanji">Chữ Hán</option>
          </SelectDropdown>
        </label>

        <div className="flex flex-col gap-1 grow min-w-48">
          <label className="text-label-sm text-outline font-semibold">Tìm kiếm</label>
          <div className="relative">
            <span
              aria-hidden="true"
              className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-[18px] text-outline select-none pointer-events-none"
            >
              search
            </span>
            <input
              className={`${select} w-full pl-8 pr-8`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Từ, cách đọc, nghĩa..."
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  q.set({ q: undefined });
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface cursor-pointer p-0.5 rounded"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">close</span>
              </button>
            )}
          </div>
        </div>

        {(search || q.get("level") || q.get("kind")) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              q.set({ q: undefined, level: undefined, kind: undefined });
            }}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">restart_alt</span>
            Đặt lại
          </Button>
        )}
      </form>

      {error && <p role="alert" className="p-3 rounded-lg bg-error/10 border border-error/20 text-error text-body-sm">{error}</p>}
      {loading && !data && <DictQueueSkeleton />}
      {data && data.items.length === 0 && (
        <div className="p-8 text-center text-outline bg-surface-container-lowest rounded-2xl border border-surface-container-high">
          Không có mục nào trong hàng chờ này.
        </div>
      )}

      {/* Danh sách mục từ điển */}
      <ul className="flex flex-col gap-2">
        {(data?.items ?? []).map((r) => {
          const head = headOf({
            key: r.entryKey,
            headKanji: r.headKanji ?? r.term,
            headKana: r.headKana ?? r.reading,
            reading: r.headKana ?? r.reading,
          });
          const g = GROUP_LABELS[r.group];
          return (
            <li key={r.entryKey}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => onOpen(r.entryKey)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpen(r.entryKey);
                  }
                }}
                className="w-full text-left rounded-2xl border border-surface-container-high bg-surface-container-lowest hover:border-primary hover:shadow-xs p-4 flex flex-col gap-2.5 transition-colors duration-150 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-container-high/40 pb-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Ruby Typography: Hiragana over Kanji */}
                    {head.reading && head.main !== head.reading ? (
                      <ruby className="font-bold text-title-md text-on-surface" lang="ja">
                        {head.main}
                        <rp>(</rp>
                        <rt className="text-primary text-[12px] font-semibold">{head.reading}</rt>
                        <rp>)</rp>
                      </ruby>
                    ) : (
                      <span lang="ja" className="font-bold text-title-md text-on-surface">
                        {head.main}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={(e) => speakJapanese(head.reading || head.main, e)}
                      className="p-1 rounded-lg hover:bg-surface-container text-outline hover:text-primary transition-colors cursor-pointer"
                      title="Nghe phát âm tiếng Nhật"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[18px]">volume_up</span>
                    </button>

                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${g.cls}`}>
                      {g.label}
                    </span>
                    {r.openReports > 0 && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold bg-error/10 text-error">
                        {r.openReports} báo cáo
                      </span>
                    )}
                    {r.level && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold bg-primary-fixed text-on-primary-fixed-variant font-mono">
                        {r.level}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-outline">
                    {r.lookups30d > 0 && (
                      <span>{r.lookups30d} lượt tra / 30 ngày</span>
                    )}
                    <span className="font-mono text-outline/80">#{r.entryKey}</span>
                  </div>
                </div>

                {/* Side-by-side Diff View khi có cả nghĩa Anh và đề xuất Việt */}
                {r.glossShort && r.meaningVi ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-body-sm">
                    <div className="bg-surface-container-low/50 p-2.5 rounded-xl border border-surface-container-high/60">
                      <div className="text-xs font-semibold text-outline mb-0.5">
                        Nghĩa gốc (English):
                      </div>
                      <div className="italic text-on-surface-variant line-clamp-2" lang="en">
                        {r.glossShort}
                      </div>
                    </div>
                    <div className="bg-primary/5 p-2.5 rounded-xl border border-primary/20">
                      <div className="text-xs font-semibold text-primary mb-0.5">
                        Đề xuất tiếng Việt:
                      </div>
                      <div className="font-medium text-on-surface line-clamp-2">
                        {r.meaningVi}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-body-sm text-on-surface line-clamp-2">
                    {r.meaningVi ?? (
                      <span className="text-on-surface-variant italic" lang="en">
                        {r.glossShort ?? "(chưa có nghĩa)"}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Phân trang: Mặc định 10 dòng, chọn 10/20/50 */}
      {data && (
        <Pager
          page={q.page}
          size={data.size}
          total={data.total}
          onPage={q.setPage}
          onSizeChange={q.setSize}
          sizeOptions={[10, 20, 50]}
          itemLabel="mục từ điển"
        />
      )}
    </div>
  );
};

const SearchTab: React.FC<{ onOpen: (k: DictKey) => void }> = ({ onOpen }) => {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const { data, error, loading } = useAsync(
    () => (query ? searchDictAdmin(query) : Promise.resolve(null)),
    [query]
  );
  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(input.trim());
        }}
      >
        <input
          className={`${select} grow`}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Từ, kana, nghĩa Việt / Anh, hoặc k:食 / w:1358280"
          aria-label="Tìm mục từ điển"
        />
        <Button type="submit" size="sm">
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">search</span>
          Tìm
        </Button>
      </form>
      {/^(w:|k:)/.test(input.trim()) && (
        <Button size="sm" variant="outline" className="self-start" onClick={() => onOpen(input.trim())}>
          Mở khoá {input.trim()}
        </Button>
      )}
      {error && <p role="alert" className="text-error text-body-sm">{error}</p>}
      {loading && query && <DictSearchSkeleton />}
      {!loading && (
        <ul className="flex flex-col gap-1.5">
          {(data?.items ?? []).map((it) => {
            const head = headOf(it);
            return (
              <li key={it.key}>
                <button
                  type="button"
                  onClick={() => onOpen(it.key)}
                  className="w-full text-left rounded-xl hover:bg-surface-container px-3.5 py-2.5 transition-colors border border-surface-container-high/60 cursor-pointer flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      {head.reading && head.main !== head.reading ? (
                        <ruby className="font-bold text-title-sm text-on-surface" lang="ja">
                          {head.main}
                          <rp>(</rp>
                          <rt className="text-primary text-[11px] font-semibold">{head.reading}</rt>
                          <rp>)</rp>
                        </ruby>
                      ) : (
                        <span lang="ja" className="font-bold text-title-sm text-on-surface">
                          {head.main}
                        </span>
                      )}
                    </div>
                    <span className="block text-body-sm text-on-surface-variant mt-0.5">
                      {it.meaningVi ?? it.glossShort}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => speakJapanese(head.reading || head.main, e)}
                    className="p-1 rounded-lg hover:bg-surface-container-high text-outline hover:text-primary transition-colors cursor-pointer shrink-0"
                    title="Nghe phát âm"
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">volume_up</span>
                  </button>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

const CommentsTab: React.FC<{ q: Q; reload: number; onOpen: (k: DictKey) => void }> = ({ q, reload, onOpen }) => {
  const pageSize = q.size || 10;
  const hidden = q.get("hidden");
  const { data, error, loading } = useAsync(
    () =>
      fetchDictAdminComments({
        q: q.get("q") || undefined,
        hidden: hidden === "" ? undefined : hidden === "true",
        page: q.page,
        size: pageSize,
      }),
    [q.key, pageSize],
    reload
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <SelectDropdown
          className={select}
          value={hidden}
          onValueChange={(nextValue) => q.set({ hidden: nextValue || undefined })}
          aria-label="Trạng thái"
        >
          <option value="">Mọi bình luận</option>
          <option value="false">Đang hiện</option>
          <option value="true">Đã ẩn</option>
        </SelectDropdown>
      </div>
      {error && <p role="alert" className="text-error text-body-sm">{error}</p>}
      {loading && !data && <DictCommentsSkeleton />}
      {data && data.items.length === 0 && (
        <div className="p-8 text-center text-outline bg-surface-container-lowest rounded-2xl border border-surface-container-high">
          Chưa có bình luận nào.
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {(data?.items ?? []).map((c) => (
          <li
            key={c.id}
            className={`rounded-2xl border p-3.5 text-body-sm bg-surface-container-lowest ${
              c.hidden ? "border-error/40 bg-error/5" : "border-surface-container-high"
            }`}
          >
            <p className="text-xs text-on-surface-variant">
              <strong className="text-on-surface">{c.displayName}</strong> ({c.email}) · {time(c.createdAt)} · 👍 {c.helpfulCount}
              {c.hidden ? ` · đã ẩn: ${c.hiddenNote ?? ""}` : ""}
              {c.modStatus && c.modStatus !== "CLEAN" && c.modStatus !== "REVIEWED"
                ? ` · AI: ${MODERATION_STATUS_LABELS[c.modStatus]}${c.modSpans?.length ? ` (${c.modSpans.join(", ")})` : ""}`
                : ""}
            </p>
            <p className="whitespace-pre-line mt-1 text-on-surface leading-relaxed">{c.content}</p>
            <button
              type="button"
              onClick={() => onOpen(c.entryKey)}
              className="text-xs font-semibold text-primary hover:underline mt-2 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Mở mục {c.entryKey}</span>
              <span aria-hidden="true" className="material-symbols-outlined text-[14px]">open_in_new</span>
            </button>
          </li>
        ))}
      </ul>
      {data && (
        <Pager
          page={q.page}
          size={data.size}
          total={data.total}
          onPage={q.setPage}
          onSizeChange={q.setSize}
          sizeOptions={[10, 20, 50]}
          itemLabel="bình luận"
        />
      )}
    </div>
  );
};

const HistoryTab: React.FC<{ q: Q; reload: number; onOpen: (k: DictKey) => void }> = ({ q, reload, onOpen }) => {
  const pageSize = q.size || 10;
  const { data, error, loading } = useAsync(
    () => fetchDictHistoryAdmin({ field: q.get("field") || undefined, page: q.page, size: pageSize }),
    [q.key, pageSize],
    reload
  );
  return (
    <div className="flex flex-col gap-3">
      {error && <p role="alert" className="text-error text-body-sm">{error}</p>}
      {loading && !data && <DictHistorySkeleton />}
      {data && data.items.length === 0 && (
        <div className="p-8 text-center text-outline bg-surface-container-lowest rounded-2xl border border-surface-container-high">
          Chưa có lịch sử chỉnh sửa nào.
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {(data?.items ?? []).map((h) => (
          <li key={h.id} className="rounded-2xl border border-surface-container-high bg-surface-container-lowest p-3.5 text-body-sm">
            <p className="text-on-surface">
              <strong className="text-primary">{h.field}</strong>
              {h.subKey ? ` (${h.subKey})` : ""}:{" "}
              <span className="line-through text-outline font-mono">{h.oldValue ?? "∅"}</span> →{" "}
              <span className="font-semibold text-secondary font-mono">{h.newValue ?? "∅"}</span>
            </p>
            <p className="text-xs text-on-surface-variant mt-1">
              {h.actorEmail} · {time(h.createdAt)}
              {h.reason ? ` · Lý do: "${h.reason}"` : ""}
            </p>
            <button
              type="button"
              onClick={() => onOpen(h.entryKey)}
              className="text-xs font-semibold text-primary hover:underline mt-2 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Mở mục {h.entryKey}</span>
              <span aria-hidden="true" className="material-symbols-outlined text-[14px]">open_in_new</span>
            </button>
          </li>
        ))}
      </ul>
      {data && (
        <Pager
          page={q.page}
          size={data.size}
          total={data.total}
          onPage={q.setPage}
          onSizeChange={q.setSize}
          sizeOptions={[10, 20, 50]}
          itemLabel="lịch sử sửa"
        />
      )}
    </div>
  );
};

export const DictStatsSkeleton: React.FC = () => (
  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3 motion-safe:animate-pulse" aria-busy="true" aria-label="Đang tải số liệu thống kê">
    {[...Array(6)].map((_, i) => (
      <div
        key={i}
        className="rounded-2xl border border-surface-container-high p-space-md bg-surface-container-lowest shadow-xs flex flex-col justify-between h-[108px]"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="h-3.5 w-16 bg-surface-container-high rounded" />
          <div className="w-5 h-5 rounded-full bg-surface-container-high/70" />
        </div>
        <div className="flex flex-col gap-1.5 mt-2">
          <div className="h-6 w-12 bg-surface-container-high rounded" />
          <div className="h-3 w-20 bg-surface-container-low rounded" />
        </div>
      </div>
    ))}
  </div>
);

export const DictQueueSkeleton: React.FC = () => (
  <div className="flex flex-col gap-2 motion-safe:animate-pulse" aria-busy="true" aria-label="Đang tải danh sách hàng chờ">
    {[...Array(6)].map((_, i) => (
      <div
        key={i}
        className="w-full rounded-2xl border border-surface-container-high bg-surface-container-lowest p-4 flex flex-col gap-3 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-container-high/40 pb-2">
          <div className="flex items-center gap-2">
            <div className="h-6 w-24 bg-surface-container-high rounded-md" />
            <div className="w-6 h-6 rounded-lg bg-surface-container-high/60" />
            <div className="h-5 w-20 rounded-full bg-surface-container-high/70" />
            <div className="h-5 w-10 rounded-full bg-surface-container-high/50" />
          </div>
          <div className="flex items-center gap-3">
            <div className="h-4 w-28 bg-surface-container-high/40 rounded" />
            <div className="h-4 w-16 bg-surface-container-high/30 rounded" />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="bg-surface-container-low/50 p-2.5 rounded-xl border border-surface-container-high/60 flex flex-col gap-1.5">
            <div className="h-3 w-28 bg-surface-container-high/60 rounded" />
            <div className="h-4 w-4/5 bg-surface-container-high/80 rounded" />
          </div>
          <div className="bg-surface-container-low/50 p-2.5 rounded-xl border border-surface-container-high/60 flex flex-col gap-1.5">
            <div className="h-3 w-28 bg-surface-container-high/60 rounded" />
            <div className="h-4 w-3/4 bg-surface-container-high/80 rounded" />
          </div>
        </div>
      </div>
    ))}
  </div>
);

export const DictSearchSkeleton: React.FC = () => (
  <div className="flex flex-col gap-1.5 motion-safe:animate-pulse" aria-busy="true" aria-label="Đang tìm kiếm">
    {[...Array(5)].map((_, i) => (
      <div
        key={i}
        className="w-full rounded-xl border border-surface-container-high/60 px-3.5 py-2.5 bg-surface-container-lowest flex items-center justify-between gap-3"
      >
        <div className="flex flex-col gap-2 flex-1">
          <div className="h-5 w-28 bg-surface-container-high rounded" />
          <div className="h-4 w-3/5 bg-surface-container-low rounded" />
        </div>
        <div className="w-8 h-8 rounded-lg bg-surface-container-high/50 shrink-0" />
      </div>
    ))}
  </div>
);

export const DictCommentsSkeleton: React.FC = () => (
  <div className="flex flex-col gap-2 motion-safe:animate-pulse" aria-busy="true" aria-label="Đang tải bình luận">
    {[...Array(4)].map((_, i) => (
      <div
        key={i}
        className="rounded-2xl border border-surface-container-high bg-surface-container-lowest p-3.5 flex flex-col gap-2 shadow-xs"
      >
        <div className="h-3.5 w-64 max-w-full bg-surface-container-high/70 rounded" />
        <div className="h-4 w-5/6 max-w-full bg-surface-container-high/90 rounded mt-1" />
        <div className="h-4 w-2/3 max-w-full bg-surface-container-high/60 rounded" />
        <div className="h-3.5 w-24 bg-surface-container-high/50 rounded mt-1" />
      </div>
    ))}
  </div>
);

export const DictHistorySkeleton: React.FC = () => (
  <div className="flex flex-col gap-2 animate-pulse" aria-busy="true" aria-label="Đang tải lịch sử">
    {[...Array(4)].map((_, i) => (
      <div
        key={i}
        className="rounded-2xl border border-surface-container-high bg-surface-container-lowest p-3.5 flex flex-col gap-2 shadow-xs"
      >
        <div className="h-4 w-64 max-w-full bg-surface-container-high rounded" />
        <div className="h-3.5 w-48 max-w-full bg-surface-container-low rounded" />
        <div className="h-3.5 w-24 bg-surface-container-high/50 rounded mt-1" />
      </div>
    ))}
  </div>
);

export default AdminDictionaryPage;
