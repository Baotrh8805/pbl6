import { useMemo } from "react";
import { useShell } from "@/components/layout/shellContext";
import { useAsync } from "@/lib/useAsync";
import { fetchDecks } from "@/services/deckService";
import type { Deck, FolderNode } from "@/types/api.types";
import { ownFolderDecks } from "./folderDecks";

const NO_DECKS: Deck[] = [];

/**
 * Bộ thẻ để hiển thị / chọn: folderId null = mọi bộ thẻ của mình, "" = chưa chọn thư mục, còn lại = cả nhánh thư mục đó.
 * Bộ thẻ của mình lấy từ shell (AppLayout đã tải, tự tải lại sau mỗi thao tác ghi); chỉ thư mục được chia sẻ mới gọi /decks.
 */
export function useFolderDecks(folderId: string | null, tree: FolderNode[], waitingForFolders: boolean, reload = 0) {
  const { decks: myDecks, statsLoading, statsError } = useShell();
  const localDecks = useMemo(() => {
    if (folderId === null) return myDecks;
    if (!folderId || waitingForFolders) return NO_DECKS;
    return ownFolderDecks(folderId, tree, myDecks);
  }, [folderId, waitingForFolders, tree, myDecks]);
  const sharedFolderId = localDecks ? "" : (folderId ?? "");
  const shared = useAsync(() => (sharedFolderId ? fetchDecks(sharedFolderId) : Promise.resolve(NO_DECKS)), [sharedFolderId], reload);
  return sharedFolderId
    ? { decks: shared.data, loading: shared.loading, error: shared.error, isShared: true }
    : { decks: localDecks ?? NO_DECKS, loading: statsLoading || waitingForFolders, error: statsError, isShared: false };
}
