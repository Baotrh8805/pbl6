import { emptyWeaknessFilters, normalizeWeaknessFilters, REASON_ORDER, type WeaknessFilters } from "../../lib/insightUtils.ts";

export interface WeaknessViewState { filters: WeaknessFilters; selected: string[]; mergePaths: string[]; scope: "selected" | "filtered"; page: number }
const ids = (v: unknown): string[] => Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === "string"))].slice(0, 500) : [];
export function readWeaknessViewState(raw: unknown): WeaknessViewState {
  const state = raw && typeof raw === "object" ? raw as Partial<WeaknessViewState> : {};
  const input = state.filters;
  const filters = input && typeof input === "object" ? normalizeWeaknessFilters({ ...emptyWeaknessFilters(), ...input,
    query: typeof input.query === "string" ? input.query : "", reasons: ids(input.reasons).filter((s): s is WeaknessFilters["reasons"][number] => REASON_ORDER.includes(s as WeaknessFilters["reasons"][number])) }) : emptyWeaknessFilters();
  return { filters, selected: ids(state.selected), mergePaths: ids(state.mergePaths), scope: state.scope === "selected" ? "selected" : "filtered", page: Number.isInteger(state.page) && state.page! > 0 ? state.page! : 1 };
}
export function weaknessPage(total: number, requested: number, size = 12) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.max(1, Math.min(pages, requested));
  return { page, pages, from: (page - 1) * size, to: Math.min(total, page * size) };
}
