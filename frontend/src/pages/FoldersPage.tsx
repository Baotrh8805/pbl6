import React, { useState, useMemo } from "react";
import { useSearchParams, useLocation } from "react-router-dom";
import { parseCreatedDeckIds, prioritizeCreatedDecks } from "@/features/decks/deckCreationFeedback";
import { CreatedDeckNotice } from "@/features/decks/components/CreatedDeckNotice";
import { deleteDeck, moveDeckToFolder } from "@/services/deckService";
import { useFolderDecks } from "@/features/folders/useFolderDecks";
import {
  fetchFolders,
  fetchFolder,
  fetchSharedFolders,
  createFolder,
  updateFolder,
  deleteFolder,
} from "@/services/folderService";
import { moveTargets } from "@/lib/deckUtils";
import type { FolderNode, Deck, FolderDto } from "@/types/api.types";
import { useAsync } from "@/lib/useAsync";
import { useDialog, type ConfirmOptions } from "@/components/ui/dialogContext";
import { FolderModal } from "@/features/decks/components/DeckModals";
import { AddExistingDeckModal } from "@/features/decks/components/AddExistingDeckModal";
import { ShareFolderModal } from "@/features/folders/components/ShareFolderModal";
import { FoldersRootHeader } from "@/features/folders/components/FoldersRootHeader";
import { FolderDetailHeader } from "@/features/folders/components/FolderDetailHeader";
import { DeckFilterBar } from "@/features/decks/components/DeckFilterBar";
import { filterStudyItems, isDeckPeriod, isDeckSort, sortStudyItems } from "@/features/decks/deckListUtils";
import { FolderGrid, FoldersEmptyState } from "@/features/folders/components/FolderGrid";
import { FolderCardSkeleton } from "@/features/folders/components/FolderCard";
import { FolderDeckList } from "@/features/folders/components/FolderDeckList";
import {
  computeFolderMetrics,
  computeRecursiveFolderMetrics,
  findFolder,
  getBreadcrumbs,
} from "@/features/folders/components/folderTree";
import { DeleteDeckMessage } from "@/features/decks/components/DeleteDeckMessage";
import { useShell } from "@/components/layout/shellContext";

type FolderRef = { id: string; title: string; accessType?: string | null };

export const FoldersPage: React.FC = () => {
  const location = useLocation();
  const createdIds = useMemo(() => new Set(parseCreatedDeckIds(location.state)), [location.state]);
  const [params, setParams] = useSearchParams();
  const dialog = useDialog();
  const folderId = params.get("folderId") ?? "";
  const levelParam = params.get("level") ?? "";
  const qParam = params.get("q") ?? "";
  const periodParam = params.get("period");
  const period = isDeckPeriod(periodParam) ? periodParam : "";
  const sortParam = params.get("sort");
  const sort = isDeckSort(sortParam) && (folderId || sortParam !== "cards") ? sortParam : "created";
  const isFiltered = Boolean(qParam.trim() || levelParam || period);

  // Tăng để tải lại dữ liệu
  const { reviews, statsLoading, statsError } = useShell();
  const [refreshIndex, setRefreshIndex] = useState(0);
  const refresh = () => setRefreshIndex((n) => n + 1);

  const { data: folderTree, loading: foldersLoading, error: foldersError } = useAsync(
    fetchFolders,
    [refreshIndex]
  );
  const { data: sharedFolders } = useAsync(fetchSharedFolders, [refreshIndex]);

  const tree = useMemo(() => folderTree || [], [folderTree]);
  const ownFolder = useMemo(() => (folderId ? findFolder(tree, folderId) : null), [tree, folderId]);
  // Không nằm trong cây của mình -> thư mục được chia sẻ / public (mở từ link): tải riêng, server kiểm quyền
  const foreignId = folderId && !foldersLoading && !ownFolder ? folderId : "";
  const foreign = useAsync(
    () => (foreignId ? fetchFolder(foreignId) : Promise.resolve(null)),
    [foreignId, refreshIndex]
  );

  // Thư mục của mình: dùng danh sách bộ thẻ cá nhân shell đã tải (đủ để đếm cho cả thư mục con).
  // Thư mục được chia sẻ: server trả bộ thẻ của cả cây con (để đếm số liệu thư mục con).
  const { decks: allDecksData, loading: decksLoading, error: decksError } = useFolderDecks(foreignId || null, tree, false, refreshIndex);

  // Trạng thái modal
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<FolderNode | null>(null);
  const [parentFolderForCreate, setParentFolderForCreate] = useState<FolderNode | null>(null);
  const [shareModalFolder, setShareModalFolder] = useState<FolderRef | null>(null);
  const [addExistingFolder, setAddExistingFolder] = useState<FolderRef | null>(null);

  const currentFolder = ownFolder ?? foreign.data ?? null;
  const readOnly = currentFolder?.access === "viewer";
  const breadcrumbs = useMemo(
    () => (ownFolder ? getBreadcrumbs(tree, ownFolder.id) : foreign.data ? [foreign.data] : []),
    [tree, ownFolder, foreign.data]
  );
  const subfolders = useMemo(
    () => (currentFolder ? currentFolder.children || [] : tree),
    [currentFolder, tree]
  );

  const [tab, setTab] = useState<"all" | "mine" | "shared">("all");

  // Ghi tham số lọc lên URL
  const setParam = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  };

  const directFolderMetrics = useMemo(() => computeFolderMetrics(allDecksData), [allDecksData]);
  const folderMetrics = useMemo(
    () => computeRecursiveFolderMetrics([...tree, ...(sharedFolders ?? [])], directFolderMetrics),
    [tree, sharedFolders, directFolderMetrics]
  );

  const [filteredSubfolders, filteredSharedFolders, filteredDecks] = useMemo(() => {
    const filters = { q: qParam, level: levelParam, period };
    const now = new Date();
    const directDecks = currentFolder ? (allDecksData ?? []).filter((deck) => deck.folderId === currentFolder.id) : [];
    return [
      sortStudyItems(filterStudyItems(subfolders, filters, now), sort, (folder) => folderMetrics[folder.id]?.cards ?? 0),
      sortStudyItems(filterStudyItems(sharedFolders ?? [], filters, now), sort),
      prioritizeCreatedDecks(sortStudyItems(filterStudyItems(directDecks, filters, now), sort), createdIds),
    ] as const;
  }, [subfolders, sharedFolders, currentFolder, allDecksData, qParam, levelParam, period, sort, folderMetrics, createdIds]);

  // Thao tác thư mục
  const openFolder = (id: string) => {
    if (id === folderId) return;
    const next = new URLSearchParams(params);
    for (const key of ["q", "level", "period"]) next.delete(key);
    if (id) next.set("folderId", id);
    else {
      next.delete("folderId");
      if (sort === "cards") next.delete("sort");
    }
    setParams(next, { replace: true });
  };
  const openShare = (f: FolderRef) => setShareModalFolder({ id: f.id, title: f.title, accessType: f.accessType });
  const openAddExisting = (f: FolderRef) => setAddExistingFolder({ id: f.id, title: f.title });

  const handleOpenCreateFolder = (parent: FolderNode | null = null) => {
    setEditingFolder(null);
    setParentFolderForCreate(parent);
    setIsFolderModalOpen(true);
  };

  const handleEditFolder = (folder: FolderNode) => {
    setParentFolderForCreate(null);
    setEditingFolder(folder);
    setIsFolderModalOpen(true);
  };

  const handleSaveFolder = async (dto: FolderDto) => {
    if (editingFolder) await updateFolder(editingFolder.id, dto);
    else await createFolder(dto);
    refresh();
  };

  // Hỏi xác nhận -> chạy thao tác ngay trong hộp thoại (lỗi hiện tại chỗ) -> thành công thì tải lại.
  const runConfirmed = async (options: ConfirmOptions) => {
    if (await dialog.confirm({ tone: "danger", ...options })) refresh();
  };

  const handleDeleteFolder = (folder: FolderNode) =>
    runConfirmed({
      title: "Xoá thư mục?",
      message: `Thư mục "${folder.title}" sẽ bị xoá.
Thư mục con và các bộ thẻ bên trong sẽ được chuyển ra ngoài cùng, không bị xoá.`,
      confirmLabel: "Xoá thư mục",
      action: async () => {
        await deleteFolder(folder.id);
        if (folderId === folder.id) setParam("folderId", folder.parentId ?? "");
      },
    });

  const handleDeleteDeck = async (deck: Deck) => {
    const message = <DeleteDeckMessage deck={deck} />;
    runConfirmed({
      title: "Xoá bộ thẻ?",
      message,
      confirmLabel: "Xoá bộ thẻ",
      action: () => deleteDeck(deck.id),
    });
  };

  const handleRemoveDeckFromFolder = (deck: Deck) =>
    runConfirmed({
      title: "Đưa bộ thẻ ra khỏi thư mục?",
      message: `Bộ thẻ "${deck.title}" sẽ được chuyển từ thư mục "${currentFolder?.title}" về danh sách ngoài cùng.`,
      confirmLabel: "Chuyển ra ngoài",
      tone: "warning",
      action: () => moveDeckToFolder(deck.id, null),
    });

  const error = foldersError || foreign.error || decksError;

  return (
    <div className="flex flex-col w-full gap-6 pb-12">
      <CreatedDeckNotice count={createdIds.size} />
      {!currentFolder ? (
        <FoldersRootHeader onCreateFolder={() => handleOpenCreateFolder(null)} />
      ) : (
        <FolderDetailHeader
          folder={currentFolder}
          breadcrumbs={breadcrumbs}
          decksCount={folderMetrics[currentFolder.id]?.decks ?? 0}
          cardsCount={folderMetrics[currentFolder.id]?.cards ?? 0}
          subfoldersCount={subfolders.length}
          onNavigate={openFolder}
          onAddExistingDeck={openAddExisting}
          onShare={openShare}
          onCreateSubfolder={handleOpenCreateFolder}
          onEdit={handleEditFolder}
        />
      )}

      <DeckFilterBar
        query={qParam}
        level={levelParam}
        period={period}
        sort={sort}
        foldersOnly={!folderId}
        placeholder={
          currentFolder
            ? `Tìm bộ thẻ, từ vựng hoặc thư mục con trong "${currentFolder.title}"...`
            : "Tìm theo tên hoặc mô tả thư mục..."
        }
        onQueryChange={(q) => setParam("q", q)}
        onLevelChange={(lvl) => setParam("level", lvl)}
        onPeriodChange={(value) => setParam("period", value)}
        onSortChange={(value) => setParam("sort", value === "updated" ? "" : value)}
      />

      {/* Tabs phân biệt Thư mục của tôi / Được chia sẻ khi ở màn hình gốc */}
      {!currentFolder && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 pb-2">
          <button
            type="button"
            onClick={() => setTab("all")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              tab === "all"
                ? "bg-slate-900 text-white shadow-xs font-bold"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
            }`}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
              folder_special
            </span>
            <span>Tất cả ({tree.length + (sharedFolders?.length ?? 0)})</span>
          </button>

          <button
            type="button"
            onClick={() => setTab("mine")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              tab === "mine"
                ? "bg-blue-600 text-white shadow-xs font-bold"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
            }`}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
              folder
            </span>
            <span>Thư mục của tôi ({tree.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setTab("shared")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              tab === "shared"
                ? "bg-emerald-600 text-white shadow-xs font-bold"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
            }`}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
              folder_shared
            </span>
            <span>Được chia sẻ với tôi ({sharedFolders?.length ?? 0})</span>
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-2"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
            error
          </span>
          <span>{error}</span>
        </div>
      )}

      {foldersLoading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" aria-label="Đang tải danh sách thư mục">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <FolderCardSkeleton key={i} />
          ))}
        </div>
      )}

      {(currentFolder || tab === "all" || tab === "mine") &&
        filteredSubfolders.length > 0 &&
        (readOnly ? (
          <FolderGrid folders={filteredSubfolders} metrics={folderMetrics} isNested onOpen={(f) => openFolder(f.id)} />
        ) : (
          <FolderGrid
            folders={filteredSubfolders}
            metrics={folderMetrics}
            isNested={!!currentFolder}
            onAddFolder={() => handleOpenCreateFolder(currentFolder)}
            onOpen={(f) => openFolder(f.id)}
            onAddDeck={openAddExisting}
            onShare={openShare}
            onEdit={handleEditFolder}
            onDelete={handleDeleteFolder}
          />
        ))}

      {currentFolder && (
        <FolderDeckList
          folder={currentFolder}
          decks={filteredDecks}
          isFiltered={isFiltered && (directFolderMetrics[currentFolder.id]?.decks ?? 0) > 0}
          reviews={statsLoading || statsError ? undefined : reviews}
          newDeckIds={createdIds}
          loading={decksLoading}
          onAddExistingDeck={openAddExisting}
          onRemoveFromFolder={handleRemoveDeckFromFolder}
          onDeleteDeck={handleDeleteDeck}
        />
      )}

      {!folderId && tab !== "shared" && !foldersLoading && filteredSubfolders.length === 0 &&
        (tab === "mine" || filteredSharedFolders.length === 0) && (
        <FoldersEmptyState
          isFiltered={isFiltered}
          onCreate={() => handleOpenCreateFolder(null)}
        />
      )}

      {/* Thư mục người khác chia sẻ cho mình: chỉ xem & học */}
      {!folderId && tab !== "mine" && filteredSharedFolders.length > 0 && (
        <FolderGrid
          title={tab === "shared" ? undefined : "Được chia sẻ với tôi"}
          folders={filteredSharedFolders}
          metrics={{}}
          isNested={false}
          onOpen={(f) => openFolder(f.id)}
        />
      )}
      {!folderId && tab === "shared" && sharedFolders && filteredSharedFolders.length === 0 && (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          {isFiltered ? "Không tìm thấy thư mục được chia sẻ phù hợp." : "Chưa có thư mục nào được chia sẻ với bạn."}
        </p>
      )}

      <FolderModal
        isOpen={isFolderModalOpen}
        onClose={() => setIsFolderModalOpen(false)}
        parentFolder={parentFolderForCreate}
        folder={editingFolder}
        moveTargets={editingFolder ? moveTargets(tree, editingFolder.id) : []}
        onSave={handleSaveFolder}
      />

      <ShareFolderModal
        isOpen={!!shareModalFolder}
        onClose={() => setShareModalFolder(null)}
        folder={shareModalFolder}
        onChanged={refresh}
      />

      {addExistingFolder && (
        <AddExistingDeckModal
          isOpen={!!addExistingFolder}
          onClose={() => setAddExistingFolder(null)}
          targetFolder={addExistingFolder}
          onSuccess={refresh}
        />
      )}
    </div>
  );
};

export default FoldersPage;
