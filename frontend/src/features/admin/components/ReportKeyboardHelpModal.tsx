import React from "react";
import { Modal } from "@/components/ui/Modal";

interface ReportKeyboardHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ReportKeyboardHelpModal: React.FC<ReportKeyboardHelpModalProps> = ({ isOpen, onClose }) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Phím tắt kiểm duyệt tốc độ cao (Triage Console)"
      icon="keyboard"
      size="md"
    >
      <div className="flex flex-col gap-3 text-body-sm">
        <p className="text-on-surface-variant">
          Các phím tắt hỗ trợ bạn duyệt hàng chục báo cáo mà không cần rời tay khỏi bàn phím:
        </p>
        <div className="flex flex-col divide-y divide-surface-container-high/60 rounded-xl border border-surface-container-high bg-surface-container-low/40 overflow-hidden">
          <div className="flex items-center justify-between p-2.5">
            <span className="font-medium text-on-surface">Di chuyển xuống báo cáo tiếp theo</span>
            <div className="flex items-center gap-1 font-mono text-label-sm">
              <kbd className="px-2 py-0.5 rounded bg-surface-container-lowest border border-surface-container-high">J</kbd>
              <span>hoặc</span>
              <kbd className="px-2 py-0.5 rounded bg-surface-container-lowest border border-surface-container-high">↓</kbd>
            </div>
          </div>
          <div className="flex items-center justify-between p-2.5">
            <span className="font-medium text-on-surface">Di chuyển lên báo cáo trước đó</span>
            <div className="flex items-center gap-1 font-mono text-label-sm">
              <kbd className="px-2 py-0.5 rounded bg-surface-container-lowest border border-surface-container-high">K</kbd>
              <span>hoặc</span>
              <kbd className="px-2 py-0.5 rounded bg-surface-container-lowest border border-surface-container-high">↑</kbd>
            </div>
          </div>
          <div className="flex items-center justify-between p-2.5">
            <span className="font-medium text-on-surface">Bỏ qua báo cáo (Dismiss)</span>
            <kbd className="px-2 py-0.5 rounded bg-surface-container-lowest border border-surface-container-high font-mono text-label-sm">
              1
            </kbd>
          </div>
          <div className="flex items-center justify-between p-2.5">
            <span className="font-medium text-on-surface">Đã duyệt (Không can thiệp vào bộ thẻ)</span>
            <kbd className="px-2 py-0.5 rounded bg-surface-container-lowest border border-surface-container-high font-mono text-label-sm">
              2
            </kbd>
          </div>
          <div className="flex items-center justify-between p-2.5">
            <span className="font-medium text-on-surface">Gỡ bộ thẻ khỏi Thư viện (Unpublish)</span>
            <kbd className="px-2 py-0.5 rounded bg-surface-container-lowest border border-surface-container-high font-mono text-label-sm">
              3
            </kbd>
          </div>
          <div className="flex items-center justify-between p-2.5">
            <span className="font-medium text-on-surface">Mở hoặc đóng bảng phím tắt này</span>
            <kbd className="px-2 py-0.5 rounded bg-surface-container-lowest border border-surface-container-high font-mono text-label-sm">
              ?
            </kbd>
          </div>
        </div>
      </div>
    </Modal>
  );
};
