import type { Deck, FolderNode } from "@/types/api.types";

// Tìm thư mục theo id trong cây (duyệt đệ quy).
export function findFolder(tree: FolderNode[], id: string): FolderNode | null {
  for (const f of tree) {
    if (f.id === id) return f;
    if (f.children?.length) {
      const found = findFolder(f.children, id);
      if (found) return found;
    }
  }
  return null;
}

// Đường dẫn từ gốc tới thư mục đích (dùng cho breadcrumb).
export function getBreadcrumbs(tree: FolderNode[], targetId: string): FolderNode[] {
  function search(nodes: FolderNode[], trail: FolderNode[]): FolderNode[] | null {
    for (const node of nodes) {
      const currentTrail = [...trail, node];
      if (node.id === targetId) return currentTrail;
      if (node.children?.length) {
        const found = search(node.children, currentTrail);
        if (found) return found;
      }
    }
    return null;
  }
  return search(tree, []) || [];
}

export type FolderMetrics = Record<string, { decks: number; cards: number }>;

// Đếm số bộ thẻ / số thẻ theo từng thư mục.
export function computeFolderMetrics(decks: Deck[] | null | undefined): FolderMetrics {
  const map: FolderMetrics = {};
  if (!decks) return map;
  for (const d of decks) {
    if (d.folderId) {
      if (!map[d.folderId]) map[d.folderId] = { decks: 0, cards: 0 };
      map[d.folderId].decks += 1;
      map[d.folderId].cards += d.cards?.length ?? 0;
    }
  }
  return map;
}

/** Cộng dồn số bộ thẻ và số thẻ từ tất cả thư mục con lên thư mục cha. */
export function computeRecursiveFolderMetrics(folders: FolderNode[], direct: FolderMetrics): FolderMetrics {
  const map: FolderMetrics = { ...direct };
  const visit = (node: FolderNode): { decks: number; cards: number } => {
    const base = direct[node.id] ?? { decks: 0, cards: 0 };
    let decks = base.decks;
    let cards = base.cards;
    for (const child of node.children ?? []) {
      const sub = visit(child);
      decks += sub.decks;
      cards += sub.cards;
    }
    map[node.id] = { decks, cards };
    return { decks, cards };
  };
  for (const root of folders) visit(root);
  return map;
}

export interface FlatFolder {
  id: string;
  title: string;
  /** 0 = thư mục gốc; dùng để thụt lề. */
  depth: number;
  /** "Cha / Con": nhãn đầy đủ khi hiện trong ô chọn. */
  path: string;
}

// Duỗi cây thư mục thành danh sách phẳng (thứ tự duyệt sâu) kèm độ sâu và đường dẫn.
export function flattenFolders(nodes: FolderNode[], depth = 0, prefix = ""): FlatFolder[] {
  const list: FlatFolder[] = [];
  for (const node of nodes) {
    const path = prefix ? `${prefix} / ${node.title}` : node.title;
    list.push({ id: node.id, title: node.title, depth, path });
    if (node.children?.length) list.push(...flattenFolders(node.children, depth + 1, path));
  }
  return list;
}

// Thu thập ID của một thư mục cùng toàn bộ thư mục con cháu bên trong nó.
export function collectSubtreeFolderIds(tree: FolderNode[], targetId: string): Set<string> {
  const ids = new Set<string>([targetId]);
  const root = findFolder(tree, targetId);
  if (!root) return ids;

  const walk = (nodes?: FolderNode[]) => {
    if (!nodes?.length) return;
    for (const node of nodes) {
      ids.add(node.id);
      walk(node.children);
    }
  };
  walk(root.children);
  return ids;
}

// Tạo bản đồ tra cứu tên và đường dẫn đầy đủ theo folderId.
export function buildFolderMap(nodes: FolderNode[]): Map<string, FlatFolder> {
  const map = new Map<string, FlatFolder>();
  for (const f of flattenFolders(nodes)) {
    map.set(f.id, f);
  }
  return map;
}
