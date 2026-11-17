import React, { useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { fieldClass, labelClass } from "@/components/ui/formStyles";
import { extractErrorMessage } from "@/services/apiClient";
import { createExtraction } from "@/services/extractionService";
import { useAuth } from "@/context/useAuth";
import type { ExtractionOptions } from "@/types/api.types";
import { loadSavedOptions, saveOptions } from "@/features/extraction/extractionUtils";
import { SourceFields, type UploadSource } from "@/features/extraction/components/SourceFields";
import { ExtractionOptionsFields } from "@/features/extraction/components/ExtractionOptionsFields";

interface QuickAiUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
}

// Tải tệp / dán văn bản + tuỳ chọn -> POST /extractions -> sang trang duyệt kết quả.
// Thư mục đích chọn sau (lúc tạo bộ thẻ) nên modal này không cần danh sách thư mục.
export const QuickAiUploadModal: React.FC<QuickAiUploadModalProps> = ({ isOpen, onClose }) => {
  const formId = useId();
  const [saving, setSaving] = useState(false);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      icon="upload_file"
      size="2xl"
      title="Tải tài liệu & bóc tách AI"
      subtitle="OCR tiếng Nhật (chữ dọc/ngang), tách từ vựng, Furigana, Hán-Việt, cấp JLPT và tạo Flashcard"
      closeOnBackdrop={!saving}
      footer={
        <>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={saving}>
            Hủy
          </Button>
          <Button type="submit" form={formId} size="sm" isLoading={saving}>
            {saving ? "Đang gửi..." : "Bắt đầu bóc tách"}
          </Button>
        </>
      }
    >
      {/* Form mount lại mỗi lần mở -> state về mặc định, tuỳ chọn đọc lại từ localStorage. */}
      <UploadForm formId={formId} onSavingChange={setSaving} />
    </Modal>
  );
};

const UploadForm: React.FC<{ formId: string; onSavingChange: (saving: boolean) => void }> = ({ formId, onSavingChange }) => {
  const navigate = useNavigate();
  const { userProfile } = useAuth();
  const [source, setSource] = useState<UploadSource>("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [options, setOptions] = useState<ExtractionOptions>(() => loadSavedOptions(userProfile?.jlptLevel));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof ExtractionOptions>(key: K, value: ExtractionOptions[K]) =>
    setOptions((o) => ({ ...o, [key]: value }));
  const isPdf = source === "file" && !!file && (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"));

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving) return;
    if (source === "file" && !file) {
      setError("Hãy chọn tệp cần bóc tách.");
      return;
    }
    if (source === "text" && !text.trim()) {
      setError("Hãy dán văn bản tiếng Nhật.");
      return;
    }
    if (isPdf && options.endPage !== undefined && options.endPage < (options.startPage ?? 1)) {
      setError("Trang kết thúc phải lớn hơn hoặc bằng trang bắt đầu.");
      return;
    }
    setError(null);
    setSaving(true);
    onSavingChange(true);
    try {
      saveOptions(options);
      const job = await createExtraction(
        source === "file"
          ? { file, options: { ...options, includeGrammar: false,
              startPage: isPdf ? options.startPage : undefined, endPage: isPdf ? options.endPage : undefined } }
          : { text: text.trim(), options: { ...options, includeGrammar: false, startPage: undefined, endPage: undefined } }
      );
      navigate(`/extractions/${encodeURIComponent(job.id)}`);
    } catch (err) {
      setError(extractErrorMessage(err));
      setSaving(false);
      onSavingChange(false);
    }
  };

  return (
    <form id={formId} onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <p role="alert" className="p-3 rounded-lg bg-error/10 border border-error/20 text-error text-body-sm">
          {error}
        </p>
      )}

      <SourceFields
        source={source}
        onSourceChange={setSource}
        file={file}
        onFileChange={(f) => {
          setError(null);
          setFile(f);
          setOptions((o) => ({ ...o, startPage: undefined, endPage: undefined }));
        }}
        text={text}
        onTextChange={setText}
        onError={setError}
      />

      <ExtractionOptionsFields options={options} onChange={set} file={source === "file" ? file : null} />
      {isPdf && (
        <fieldset className="p-3.5 rounded-xl border border-surface-container-high space-y-3">
          <legend className={labelClass}>Chọn trang bóc tách</legend>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1.5 text-xs font-semibold text-on-surface">
              <span>Từ trang</span>
              <input type="number" min={1} step={1} value={options.startPage ?? ""} placeholder="1"
                onChange={(e) => set("startPage", e.target.value === "" ? undefined : e.target.valueAsNumber)} className={fieldClass} />
            </label>
            <label className="space-y-1.5 text-xs font-semibold text-on-surface">
              <span>Đến trang</span>
              <input type="number" min={options.startPage ?? 1} step={1} value={options.endPage ?? ""} placeholder="Trang cuối"
                onChange={(e) => set("endPage", e.target.value === "" ? undefined : e.target.valueAsNumber)} className={fieldClass} />
            </label>
          </div>
          <p className="text-xs text-on-surface-variant">Số trang tính từ trang đầu của tệp PDF, bắt đầu từ 1. Để trống để dùng phạm vi mặc định của hệ thống.</p>
        </fieldset>
      )}
    </form>
  );
};
