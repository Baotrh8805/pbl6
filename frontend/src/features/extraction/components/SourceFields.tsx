import React, { useId, useState } from "react";
import { fieldClass, labelClass } from "@/components/ui/formStyles";
import { TEXT_MAX_CHARS, UPLOAD_ACCEPT, UPLOAD_MAX_BYTES, formatBytes } from "../extractionUtils";

export type UploadSource = "file" | "text";

interface SourceFieldsProps {
  showSourceTabs?: boolean;
  source: UploadSource;
  onSourceChange: (source: UploadSource) => void;
  file: File | null;
  onFileChange: (file: File | null) => void;
  text: string;
  onTextChange: (text: string) => void;
  /** Báo lỗi (vd. tệp quá lớn); nơi gọi tự xoá lỗi ở lần đổi kế tiếp. */
  onError: (message: string) => void;
}

const tabClass = (active: boolean) =>
  `px-3 py-1.5 rounded-md text-label-md font-semibold transition-colors cursor-pointer ${
    active ? "bg-surface-container-lowest text-primary shadow-xs" : "text-on-surface-variant hover:text-on-surface"
  }`;

// Tab "Tải file" / "Dán văn bản" + dropzone / textarea. Không giữ state: nơi gọi giữ source/file/text.
export const SourceFields: React.FC<SourceFieldsProps> = ({
  showSourceTabs = true,
  source,
  onSourceChange,
  file,
  onFileChange,
  text,
  onTextChange,
  onError,
}) => {
  const fileId = useId();
  const textId = useId();
  const [dragging, setDragging] = useState(false);

  const handleFile = (f: File | null) => {
    if (f && f.size > UPLOAD_MAX_BYTES) {
      onFileChange(null);
      onError(`Tệp ${formatBytes(f.size)} vượt giới hạn ${formatBytes(UPLOAD_MAX_BYTES)}.`);
      return;
    }
    onFileChange(f);
  };

  return (
    <>
      {showSourceTabs && <div role="tablist" aria-label="Nguồn tài liệu" className="flex gap-1 p-1 rounded-lg bg-surface-container-low w-fit">
        <button type="button" role="tab" aria-selected={source === "file"} onClick={() => onSourceChange("file")} className={tabClass(source === "file")}>
          Tải file
        </button>
        <button type="button" role="tab" aria-selected={source === "text"} onClick={() => onSourceChange("text")} className={tabClass(source === "text")}>
          Dán văn bản
        </button>
      </div>}

      {source === "file" ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFile(e.dataTransfer.files?.[0] ?? null);
          }}
          className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
            dragging
              ? "border-ai bg-ai-soft/70"
              : "border-outline-variant/80 bg-surface-container-low/40 hover:border-primary/50 hover:bg-surface-container-low/70"
          }`}
        >
          <input
            id={fileId}
            type="file"
            accept={UPLOAD_ACCEPT}
            onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
            className="sr-only"
          />
          <label htmlFor={fileId} className="flex flex-col items-center gap-2.5 cursor-pointer">
            <span className="w-11 h-11 rounded-xl bg-ai-soft text-ai flex items-center justify-center">
              <span aria-hidden="true" className="material-symbols-outlined text-[24px]">
                cloud_upload
              </span>
            </span>
            <span className="font-label-md text-on-surface font-semibold">
              Kéo thả hoặc chọn ảnh giáo trình, PDF, Word
            </span>
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-primary shadow-2xs hover:bg-slate-50 transition-colors">
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">folder_open</span>
              {file ? "Đổi tệp khác" : "Chọn tệp từ máy"}
            </span>
            <span className="text-xs text-outline">
              Hỗ trợ TXT, MD, DOCX, PDF, PNG, JPG, WEBP · tối đa {formatBytes(UPLOAD_MAX_BYTES)}
            </span>
          </label>
          {file && (
            <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-ai-border text-xs text-on-surface shadow-2xs max-w-full">
              <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-ai shrink-0">description</span>
              <span className="font-medium truncate max-w-[240px]">{file.name}</span>
              <span className="text-outline shrink-0">({formatBytes(file.size)})</span>
              <button
                type="button"
                onClick={() => onFileChange(null)}
                aria-label="Xóa tệp đã chọn"
                className="p-0.5 rounded text-outline hover:text-error cursor-pointer shrink-0"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[15px]">close</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          <label htmlFor={textId} className={labelClass}>
            Văn bản tiếng Nhật
          </label>
          <textarea
            id={textId}
            lang="ja"
            rows={8}
            maxLength={TEXT_MAX_CHARS}
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            placeholder="日本語の文章をここに貼り付けてください…"
            className={`${fieldClass} font-japanese resize-y`}
          />
          <p className="text-xs text-outline text-right tabular-nums">
            {text.length.toLocaleString("vi-VN")} / {TEXT_MAX_CHARS.toLocaleString("vi-VN")} ký tự
          </p>
        </div>
      )}
    </>
  );
};
