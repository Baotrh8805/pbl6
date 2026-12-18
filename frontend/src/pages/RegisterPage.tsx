import React from "react";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { RegisterForm } from "@/features/auth/components/RegisterForm";

export const RegisterPage: React.FC = () => {
  return (
    <AuthLayout title="Tạo tài khoản mới">
      <RegisterForm />
    </AuthLayout>
  );
};
