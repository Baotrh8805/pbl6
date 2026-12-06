import { useState } from "react";
import type { FuriganaStyle } from "@/lib/jaUtils";

export type StudyFrontSide = "term" | "meaning" | "reading";
export type StudyFlipMode = "expand" | "flip";

const KEY_PREFIX = "nihongen_study_";
const frontSides = ["term", "meaning", "reading"] as const;
const alignments = ["center", "left"] as const;
const flipModes = ["expand", "flip"] as const;
const furiganaStyles = ["ruby", "stacked"] as const;

function readPreference(key: string): string | null {
    try {
        return localStorage.getItem(KEY_PREFIX + key);
    } catch {
        return null;
    }
}

function writePreference(key: string, value: string | boolean) {
    try {
        localStorage.setItem(KEY_PREFIX + key, String(value));
    } catch {
        // Trình duyệt có thể chặn lưu trữ. Tùy chọn vẫn có hiệu lực trong phiên.
    }
}

function usePreference<T extends string | boolean>(key: string, initialValue: () => T) {
    const [value, setValue] = useState(initialValue);
    return [value, (next: T) => {
        setValue(next);
        writePreference(key, next);
    }] as const;
}

export function useStudyPreferences(queryFront: string | null) {
    const [frontSide, setFrontSide] = usePreference<StudyFrontSide>("front_side", () => {
        const fromUrl = frontSides.find((side) => side === queryFront);
        if (fromUrl) return fromUrl;
        const saved = readPreference("front_side");
        return frontSides.find((side) => side === saved) ?? "term";
    });
    const [textAlign, setTextAlign] = usePreference("text_align", () => {
        const saved = readPreference("text_align");
        return alignments.find((align) => align === saved) ?? "center";
    });
    const [flipMode, setFlipMode] = usePreference<StudyFlipMode>("flip_mode", () => {
        const saved = readPreference("flip_mode");
        return flipModes.find((mode) => mode === saved) ?? "expand";
    });
    const [furiganaStyle, setFuriganaStyle] = usePreference<FuriganaStyle>("furigana_style", () => {
        const saved = readPreference("furigana_style");
        return furiganaStyles.find((style) => style === saved) ?? "ruby";
    });
    const [speakReading, setSpeakReading] = usePreference("speak_reading", () =>
        (readPreference("speak_reading") ?? "true") === "true"
    );
    const [speakMeaning, setSpeakMeaning] = usePreference("speak_meaning", () =>
        (readPreference("speak_meaning") ?? "true") === "true"
    );
    const [isShuffled, saveShuffle] = usePreference("shuffled", () =>
        (readPreference("shuffled") ?? readPreference("auto_shuffle")) === "true"
    );
    const setIsShuffled = (next: boolean) => {
        saveShuffle(next);
        writePreference("auto_shuffle", next);
    };

    return {
        frontSide, setFrontSide, textAlign, setTextAlign, flipMode, setFlipMode,
        furiganaStyle, setFuriganaStyle, speakReading, setSpeakReading, speakMeaning, setSpeakMeaning,
        isShuffled, setIsShuffled,
    };
}
