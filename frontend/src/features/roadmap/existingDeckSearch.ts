const searchKey = (text: string): string => text.normalize("NFKC").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").normalize("NFC")
  .toLocaleLowerCase().replace(/[_\s]+/g, " ").trim();

/** Tìm chuỗi con trong tên: 2 khớp N2, 214, ２日目; hỗ trợ tiếng Việt không dấu. */
export function filterExistingDecks<T extends { title: string }>(decks: T[], query: string): T[] {
  const key = searchKey(query);
  return key ? decks.filter(deck => searchKey(deck.title).includes(key)) : decks;
}

/** Loại bỏ lựa chọn nằm ngoài kết quả khi đổi nội dung tìm kiếm. */
export function retainVisibleDeckSelection(selected: ReadonlySet<string>, visible: { id: string }[]): Set<string> {
  return new Set(visible.filter(deck => selected.has(deck.id)).map(deck => deck.id));
}

/** Thao tác hàng loạt chỉ chọn các kết quả đang hiện. */
export function toggleVisibleDeckSelection(selected: ReadonlySet<string>, visible: { id: string }[]): Set<string> {
  const clear = visible.length > 0 && visible.every(deck => selected.has(deck.id));
  return new Set(clear ? [] : visible.map(deck => deck.id));
}
