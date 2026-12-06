import type { ReactNode } from "react";
import { DeckCardSkeleton } from "./DeckCard";

export function DeckGrid({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label={label}>
      {children}
    </ul>
  );
}

export function DeckGridSkeleton({ count }: { count: number }) {
  return (
    <DeckGrid label="Đang tải danh sách bộ thẻ">
      {Array.from({ length: count }, (_, index) => <DeckCardSkeleton key={index} />)}
    </DeckGrid>
  );
}
