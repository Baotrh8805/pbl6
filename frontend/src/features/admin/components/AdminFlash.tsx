import React from "react";
import { Alert } from "@/components/ui/Alert";

export interface AdminFlashMessage {
  ok: boolean;
  text: string;
}

interface AdminFlashProps {
  message: AdminFlashMessage | null;
  onClose: () => void;
}

/** Dải kết quả thao tác dùng Alert dùng chung. */
export const AdminFlash: React.FC<AdminFlashProps> = ({ message, onClose }) => {
  if (!message) return null;
  return (
    <Alert variant={message.ok ? "success" : "error"} onClose={onClose} className="p-space-sm shadow-xs">
      {message.text}
    </Alert>
  );
};
