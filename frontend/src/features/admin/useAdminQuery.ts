import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Bộ lọc + trang nằm trong URL (useSearchParams của react-router): chia sẻ link được, nút Back hoạt động,
 * không cần state lib. Đổi bộ lọc thì về trang 0.
 */
export function useAdminQuery(defaults: Record<string, string> = {}) {
  const [params, setParams] = useSearchParams();
  // Trang gọi với object literal (mới mỗi lần render): giữ bản ổn định theo nội dung, để get / q không đổi mỗi render
  // (q đổi -> timer debounce ô tìm kiếm bị đặt lại).
  const defaultsKey = JSON.stringify(defaults);
  const stableDefaults = useMemo<Record<string, string>>(() => JSON.parse(defaultsKey), [defaultsKey]);
  const get = useCallback((key: string): string => params.get(key) ?? stableDefaults[key] ?? "", [params, stableDefaults]);
  const page = Number(params.get("page") ?? 0) || 0;
  const size = Number(params.get("size") ?? stableDefaults["size"] ?? 10) || 10;

  const set = useCallback(
    (patch: Record<string, string | number | undefined>, keepPage = false) => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v === undefined || v === "" || v === null) next.delete(k);
          else next.set(k, String(v));
        }
        if (!keepPage) next.delete("page");
        return next;
      });
    },
    [setParams]
  );

  const setPage = useCallback((p: number) => set({ page: p > 0 ? p : undefined }, true), [set]);
  const setSize = useCallback((s: number) => set({ size: s > 0 ? s : undefined, page: undefined }), [set]);

  /** Khoá để useAsync nhận ra thay đổi (chuỗi query đã sắp xếp). */
  const key = params.toString();
  return useMemo(() => ({ get, page, size, set, setPage, setSize, key }), [get, page, size, set, setPage, setSize, key]);
}

/** Đồng bộ ô tìm kiếm với URL query param và debounce trước khi cập nhật URL. */
export function useDebouncedQueryParam(
  q: ReturnType<typeof useAdminQuery>,
  key = "q",
  delayMs = 350
): [string, (value: string) => void] {
  const urlVal = q.get(key);
  const [state, setState] = useState({ synced: urlVal, draft: urlVal });
  const draft = state.synced === urlVal ? state.draft : urlVal;

  useEffect(() => {
    const trimmed = draft.trim();
    if (trimmed === urlVal) return;
    const timer = setTimeout(() => {
      q.set({ [key]: trimmed || undefined });
    }, delayMs);
    return () => clearTimeout(timer);
  }, [draft, urlVal, q, key, delayMs]);

  const setDraft = useCallback((next: string) => setState({ synced: urlVal, draft: next }), [urlVal]);
  return [draft, setDraft];
}
