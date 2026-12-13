import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { FolderFilterDropdown } from "@/features/folders/components/FolderFilterDropdown";
import { buildFolderMap, getBreadcrumbs } from "@/features/folders/components/folderTree";
import { useAsync } from "@/lib/useAsync";
import { extractErrorMessage } from "@/services/apiClient";
import { moveDeckToFolder } from "@/services/deckService";
import { fetchFolders } from "@/services/folderService";
import type { Deck, FolderNode } from "@/types/api.types";

const ROOT_LABEL = "Không thuộc thư mục nào";

function hasSharedAccess(path: FolderNode[]) {
  return path.some((folder) => folder.accessType === "shared" || folder.accessType === "public");
}

interface MoveDeckModalProps {
  deck: Pick<Deck, "id" | "title" | "folderId">;
  onClose: () => void;
  onMoved: (folderId: string | null, path: string) => void;
}

export function MoveDeckModal({ deck, onClose, onMoved }: MoveDeckModalProps) {
  const formId = useId();
  const currentFolderId = deck.folderId ?? "";
  const [selectedFolderId, setSelectedFolderId] = useState(currentFolderId);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const { data: folders, loading, error: loadError } = useAsync(fetchFolders, [loadAttempt]);

  const folderMap = buildFolderMap(folders ?? []);
  const currentPath = currentFolderId
    ? folderMap.get(currentFolderId)?.path ?? "Thư mục hiện tại"
    : ROOT_LABEL;
  const targetPath = selectedFolderId
    ? folderMap.get(selectedFolderId)?.path
    : ROOT_LABEL;
  const canMove = Boolean(folders && targetPath && selectedFolderId !== currentFolderId);
  const sharingMayChange = canMove && folders && (
    hasSharedAccess(getBreadcrumbs(folders, currentFolderId)) ||
    hasSharedAccess(getBreadcrumbs(folders, selectedFolderId))
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canMove || !targetPath || saving) return;
    const folderId = selectedFolderId || null;
    setSaving(true);
    setSaveError(undefined);
    try {
      await moveDeckToFolder(deck.id, folderId);
    } catch (error) {
      setSaveError(extractErrorMessage(error));
      setSaving(false);
      return;
    }
    onMoved(folderId, targetPath);
  };

  return (
    <Modal
      isOpen
      title="Chuyển sang thư mục…"
      subtitle={deck.title}
      icon="drive_file_move"
      onClose={() => { if (!saving) onClose(); }}
      closeOnBackdrop={!saving}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Hủy</Button>
          <Button type="submit" form={formId} disabled={!canMove} isLoading={saving}>Di chuyển</Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-4">
        {loading && <p role="status" className="text-sm text-on-surface-variant">Đang tải thư mục…</p>}
        {loadError && (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-error">{loadError}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => setLoadAttempt((n) => n + 1)}>
              Tải lại thư mục
            </Button>
          </div>
        )}
        {folders && (
          <>
            <p className="break-words text-sm text-on-surface-variant">Vị trí hiện tại: <strong>{currentPath}</strong></p>
            <div>
              <label htmlFor={`${formId}-target`} className="mb-1 block text-sm font-semibold">Vị trí đích</label>
              <FolderFilterDropdown
                id={`${formId}-target`}
                ariaLabel="Vị trí đích"
                fieldClassName="w-full rounded-xl border border-surface-container-high bg-surface-container-low px-3 py-2.5 text-sm"
                folders={folders}
                beforeFolders={[{ value: "", label: ROOT_LABEL, icon: "folder_open" }]}
                folderLabel={(folder) => folderMap.get(folder.id)?.path ?? folder.title}
                value={selectedFolderId}
                onChange={(value) => {
                  setSelectedFolderId(value);
                  setSaveError(undefined);
                }}
                disabled={saving}
              />
            </div>
          </>
        )}
        {sharingMayChange && (
          <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Việc di chuyển có thể thay đổi ai xem được bộ thẻ thông qua thư mục được chia sẻ.
          </p>
        )}
        {saveError && <p role="alert" className="text-sm text-error">{saveError}</p>}
      </form>
    </Modal>
  );
}
