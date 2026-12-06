import type { CreateRemedialDto, RemedialPreview } from "../../types/api.types.ts";
import { previewPlacements } from "./remedialPreview.ts";

export interface RemedialDraft {
  request: CreateRemedialDto;
  preview: RemedialPreview;
  returnTo: string;
  returnState: Record<string, unknown>;
}

/** A browser draft only; backend rechecks ownership, eligibility and Pro access at final confirmation. */
export function readRemedialDraft(raw: unknown): RemedialDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as RemedialDraft;
  const r = d.request, p = d.preview;
  if (!r || !p || !["level","kind","kanji","deck"].includes(r.groupBy) || !Number.isInteger(r.days) || r.days < 3 || r.days > 30 || p.days !== r.days ||
    !/^\d{4}-\d{2}-\d{2}$/.test(p.startDate) || !Number.isFinite(Date.parse(p.startDate)) || !Array.isArray(r.cardIds) || !r.cardIds.length || r.cardIds.length > 150 || !Array.isArray(p.chapters)) return null;
  if (p.chapters.some(c => !c || typeof c.key !== "string" || typeof c.title !== "string" || !Array.isArray(c.cards) || c.cards.some(card => !card?.source || typeof card.source.cardId !== "string" || typeof card.source.term !== "string" || typeof card.source.meaning !== "string" || !Number.isInteger(card.day) || card.day < 1 || card.day > p.days))) return null;
  const placements = previewPlacements(p);
  if (placements.length !== r.cardIds.length || new Set(placements.map(c => c.cardId)).size !== placements.length || placements.some(c => !r.cardIds!.includes(c.cardId))) return null;
  return { request:r, preview:p, returnTo: typeof d.returnTo === "string" && ["/roadmap","/roadmap/weaknesses"].includes(d.returnTo.split("?")[0]) ? d.returnTo : "/roadmap",
    returnState: d.returnState && typeof d.returnState === "object" ? d.returnState : {} };
}
