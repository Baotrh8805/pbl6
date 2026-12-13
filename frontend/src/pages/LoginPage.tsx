import React from "react";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { LoginForm } from "@/features/auth/components/LoginForm";

export const LoginPage: React.FC = () => {
  return (
    <AuthLayout title="Chào mừng trở lại!">
      <LoginForm />
    </AuthLayout>
  );
};
