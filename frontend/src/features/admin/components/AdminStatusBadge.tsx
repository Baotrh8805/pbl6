import React from "react";
import { Badge, type BadgeProps, type BadgeTone } from "@/components/ui/Badge";
import { ROLE_LABELS, type Role } from "@/lib/roles";

export type { BadgeTone };
export type AdminStatusBadgeProps = BadgeProps;

/** Badge chuẩn hoá cho trang Admin (uỷ quyền trực tiếp về Badge dùng chung). */
export const AdminStatusBadge: React.FC<AdminStatusBadgeProps> = (props) => <Badge {...props} />;

export const RoleStatusBadge: React.FC<{ role: Role | string }> = ({ role }) => {
  const isSuper = role === "SUPER_ADMIN";
  const isAdmin = role === "ADMIN";
  const tone: BadgeTone = isSuper ? "warn" : isAdmin ? "success" : "neutral";
  const label = (role in ROLE_LABELS ? ROLE_LABELS[role as Role] : role) || "USER";
  return <Badge label={label} tone={tone} icon={isSuper ? "shield_person" : isAdmin ? "shield" : undefined} />;
};
