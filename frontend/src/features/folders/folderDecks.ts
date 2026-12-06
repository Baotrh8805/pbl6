import { fetchDecks } from "@/services/deckService";
import type { FolderNode } from "@/types/api.types";
import { collectSubtreeFolderIds, findFolder } from "./components/folderTree";

/** API thư mục chia sẻ đã trả cả nhánh. Với thư mục cá nhân, lọc nhánh trong danh sách bộ thẻ của mình. */
export async function fetchFolderDecks(folderId: string, tree: FolderNode[]) {
  const folder = findFolder(tree, folderId);
  if (!folder?.children?.length || folder.access === "viewer") return fetchDecks(folderId);

  const ids = collectSubtreeFolderIds(tree, folderId);
  return (await fetchDecks()).filter((deck) => deck.folderId && ids.has(deck.folderId));
}
