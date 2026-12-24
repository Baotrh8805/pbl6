import type { Deck, FolderNode } from "@/types/api.types";
// Đuôi .ts: scripts/selfCheck.ts chạy bằng node
import { collectSubtreeFolderIds, findFolder } from "./components/folderTree.ts";

/**
 * Bộ thẻ trong cả nhánh của một thư mục cá nhân, lọc từ danh sách bộ thẻ của mình (useShell().decks) thay vì gọi lại /decks.
 * null = thư mục người khác chia sẻ (hoặc không có trong cây): bộ thẻ không nằm trong danh sách của mình -> gọi
 * fetchDecks(folderId), API trả sẵn cả nhánh.
 */
export function ownFolderDecks(folderId: string, tree: FolderNode[], allDecks: Deck[]): Deck[] | null {
  const folder = findFolder(tree, folderId);
  if (!folder || folder.access === "viewer") return null;
  const ids = collectSubtreeFolderIds(tree, folderId);
  return allDecks.filter((deck) => deck.folderId && ids.has(deck.folderId));
}
