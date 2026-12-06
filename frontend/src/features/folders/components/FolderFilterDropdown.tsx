import { FilterDropdown, type FilterDropdownProps, type FilterOption } from "@/components/ui/FilterDropdown";
import type { FolderNode } from "@/types/api.types";

interface FolderFilterDropdownProps extends Omit<FilterDropdownProps, "options"> {
  folders: readonly FolderNode[];
  beforeFolders?: readonly FilterOption[];
  afterFolders?: readonly FilterOption[];
  folderLabel?: (folder: FolderNode) => string;
}

export function FolderFilterDropdown({
  folders,
  beforeFolders = [],
  afterFolders = [],
  folderLabel = (folder) => folder.title,
  ...props
}: FolderFilterDropdownProps) {
  const toOption = (folder: FolderNode): FilterOption => ({
    value: folder.id,
    label: folderLabel(folder),
    icon: "folder",
    children: folder.children?.map(toOption),
  });

  return <FilterDropdown {...props} options={[...beforeFolders, ...folders.map(toOption), ...afterFolders]} />;
}
