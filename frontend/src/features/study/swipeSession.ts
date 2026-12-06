export interface SwipeProgress {
    round: number;
    ids: string[];
    knownIds: string[];
    unknownIds: string[];
}

export interface SavedSwipeSession extends SwipeProgress {
    elapsedMs: number;
    resume: boolean;
}

export const swipeSessionKey = (email: string, scope: string): string =>
    `study:swipe:v1:${encodeURIComponent(email.trim().toLowerCase())}:${scope}`;

const isIdList = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((id) => typeof id === "string");

export function parseSavedSwipeSession(raw: string | null, availableIds: readonly string[]): SavedSwipeSession | null {
    if (raw === null) return null;

    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return null;
    }
    if (!parsed || typeof parsed !== "object") return null;
    const { round, ids, knownIds, unknownIds, elapsedMs, resume } = parsed as Partial<SavedSwipeSession>;
    if (typeof round !== "number" || !Number.isSafeInteger(round) || round < 1 ||
        typeof elapsedMs !== "number" || !Number.isFinite(elapsedMs) || elapsedMs < 0 ||
        typeof resume !== "boolean" || !isIdList(ids) || !isIdList(knownIds) || !isIdList(unknownIds)) return null;

    // Cards can be deleted or moved out of the range after a round was saved.
    const available = new Set(availableIds);
    const known = knownIds.filter((id) => available.delete(id));
    const unknown = unknownIds.filter((id) => available.delete(id));
    const remaining = ids.filter((id) => available.delete(id));
    if (known.length + unknown.length + remaining.length === 0) return null;

    return { round, ids: remaining, knownIds: known, unknownIds: unknown, elapsedMs, resume };
}

export function saveSwipeSession(key: string, session: SavedSwipeSession): boolean {
    try {
        localStorage.setItem(key, JSON.stringify(session));
        return true;
    } catch {
        return false;
    }
}
