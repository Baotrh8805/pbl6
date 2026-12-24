import React from "react";
import { SelectDropdown } from "@/components/ui/SelectDropdown";
import { FolderFilterDropdown } from "@/features/folders/components/FolderFilterDropdown";
import type { Deck, FolderNode } from "@/types/api.types";
import {
    CLASSROOM_FOLDER_OPTIONS,
    type DeckFilterOptions,
    type DeckSortKey,
} from "../classroomFormUtils";

const LEVEL_PILLS = ["ALL", "N5", "N4", "N3", "N2", "N1"];

interface ClassroomDeckFilterBarProps {
    filter: DeckFilterOptions;
    onChange: React.Dispatch<React.SetStateAction<DeckFilterOptions>>;
    folders: FolderNode[];
    /** Cỡ nhỏ cho ô chọn bộ thẻ trong từng buổi học. */
    compact?: boolean;
    /** Có thì hiện nút "Chọn tất cả" (các bộ đang lọc) / "Bỏ chọn hết" bên phải hàng cấp độ. */
    selectAll?: { decks: Deck[]; onSelect: (deckIds: string[]) => void };
}

type SelectAllProps = NonNullable<ClassroomDeckFilterBarProps["selectAll"]>;

const SelectAllButtons: React.FC<SelectAllProps> = ({ decks, onSelect }) => (
    <div className="flex items-center gap-2">
        <button
            type="button"
            onClick={() => onSelect(decks.map((d) => d.id))}
            className="text-[11px] text-blue-600 hover:underline font-semibold cursor-pointer"
        >
            Chọn tất cả ({decks.length})
        </button>
        <span className="text-slate-300">|</span>
        <button
            type="button"
            onClick={() => onSelect([])}
            className="text-[11px] text-slate-500 hover:underline cursor-pointer"
        >
            Bỏ chọn hết
        </button>
    </div>
);

export const ClassroomDeckFilterBar: React.FC<ClassroomDeckFilterBarProps> = ({ filter, onChange, folders, compact = false, selectAll }) => {
    const set = (patch: Partial<DeckFilterOptions>) => onChange((prev) => ({ ...prev, ...patch }));
    const px = compact ? "px-2" : "px-2.5";

    return (
        <>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-6 relative">
                    <span className={`material-symbols-outlined absolute top-2 text-slate-400 ${compact ? "left-2 text-[15px]" : "left-2.5 text-[16px]"}`}>
                        search
                    </span>
                    <input
                        type="text"
                        autoFocus={compact}
                        value={filter.search}
                        onChange={(e) => set({ search: e.target.value })}
                        placeholder="Tìm kiếm theo tên bộ thẻ..."
                        className={`w-full ${compact ? "pl-7" : "pl-8"} pr-3 py-1.5 rounded-lg border border-slate-200 text-xs bg-white focus:border-blue-500 outline-none`}
                    />
                </div>

                <div className="sm:col-span-3">
                    <FolderFilterDropdown
                        ariaLabel="Lọc bộ thẻ theo thư mục"
                        value={filter.folder}
                        folders={folders}
                        beforeFolders={CLASSROOM_FOLDER_OPTIONS}
                        onChange={(folder) => set({ folder })}
                        fieldClassName={`w-full ${px} py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-700 truncate`}
                    />
                </div>

                <div className="sm:col-span-3">
                    <SelectDropdown
                        value={filter.sortBy}
                        onValueChange={(sortBy) => set({ sortBy: sortBy as DeckSortKey })}
                        className={`w-full ${px} py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-700`}
                    >
                        <option value="newest">Mới tạo nhất</option>
                        <option value="oldest">Cũ nhất</option>
                        <option value="cards_desc">Nhiều thẻ nhất</option>
                        <option value="cards_asc">Ít thẻ nhất</option>
                        <option value="title_asc">Tên A-Z</option>
                    </SelectDropdown>
                </div>
            </div>

            <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                    <span className={`${compact ? "text-[10px]" : "text-[11px]"} text-slate-500 font-semibold mr-1`}>Cấp độ:</span>
                    {LEVEL_PILLS.map((lvl) => (
                        <button
                            key={lvl}
                            type="button"
                            onClick={() => set({ level: lvl })}
                            className={`${compact ? "px-2 text-[10px]" : "px-2.5 text-[11px]"} py-0.5 rounded-md font-semibold transition-all cursor-pointer ${
                                filter.level === lvl
                                    ? "bg-blue-600 text-white shadow-2xs"
                                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                            }`}
                        >
                            {lvl === "ALL" ? "Tất cả" : lvl}
                        </button>
                    ))}
                </div>
                {selectAll && <SelectAllButtons {...selectAll} />}
            </div>
        </>
    );
};
