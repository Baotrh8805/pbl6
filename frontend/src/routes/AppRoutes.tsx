import React, { Suspense } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { LoginPage } from "@/pages/LoginPage";
import { RegisterPage } from "@/pages/RegisterPage";
import { ForgotPasswordPage } from "@/pages/ForgotPasswordPage";
import { ResetPasswordPage } from "@/pages/ResetPasswordPage";
import { VerifyEmailPage } from "@/pages/VerifyEmailPage";
import { Spinner } from "@/components/ui/Spinner";
import { ProtectedRoute } from "./ProtectedRoute";
import { PublicRoute } from "./PublicRoute";

/** Helper tải lười (code-splitting) cho các trang đặt named export. */
function lazyNamed<K extends string, P = object>(
  loader: () => Promise<Record<K, React.ComponentType<P>>>,
  name: K
): React.LazyExoticComponent<React.ComponentType<P>> {
  return React.lazy(async () => ({ default: (await loader())[name] }));
}

// Learner pages (tải lười các màn nặng / phụ để giữ bundle khởi đầu gọn)
const AppLayout = lazyNamed(() => import("@/components/layout/AppLayout"), "AppLayout");
const DashboardPage = lazyNamed(() => import("@/pages/DashboardPage"), "DashboardPage");
const DecksPage = lazyNamed(() => import("@/pages/DecksPage"), "DecksPage");
const DeckDetailPage = lazyNamed(() => import("@/pages/DeckDetailPage"), "DeckDetailPage");
const DeckEditorPage = lazyNamed(() => import("@/pages/DeckEditorPage"), "DeckEditorPage");
const StudyPage = lazyNamed(() => import("@/pages/StudyPage"), "StudyPage");
const QuizPage = lazyNamed(() => import("@/pages/QuizPage"), "QuizPage");
const ProfilePage = lazyNamed(() => import("@/pages/ProfilePage"), "ProfilePage");
const RoadmapPage = lazyNamed(() => import("@/pages/RoadmapPage"), "RoadmapPage");
const WeaknessPage = lazyNamed(() => import("@/pages/WeaknessPage"), "WeaknessPage");
const RemedialPreviewPage = lazyNamed(() => import("@/pages/RemedialPreviewPage"), "RemedialPreviewPage");
const RoadmapDetailPage = lazyNamed(() => import("@/pages/RoadmapDetailPage"), "RoadmapDetailPage");
const QuizRoomPage = lazyNamed(() => import("@/pages/QuizRoomPage"), "QuizRoomPage");
const DeckLibraryPage = lazyNamed(() => import("@/pages/DeckLibraryPage"), "DeckLibraryPage");
const FoldersPage = lazyNamed(() => import("@/pages/FoldersPage"), "FoldersPage");
const ExtractionPage = lazyNamed(() => import("@/pages/ExtractionPage"), "ExtractionPage");
const ExtractionsPage = lazyNamed(() => import("@/pages/ExtractionsPage"), "ExtractionsPage");
const KanjiDiagramPage = lazyNamed(() => import("@/pages/KanjiDiagramPage"), "KanjiDiagramPage");
const ClassroomsPage = lazyNamed(() => import("@/pages/ClassroomsPage"), "ClassroomsPage");
const ClassroomDetailPage = lazyNamed(() => import("@/pages/ClassroomDetailPage"), "ClassroomDetailPage");
const ClassroomQuizPage = lazyNamed(() => import("@/pages/ClassroomQuizPage"), "ClassroomQuizPage");
const DictionaryPage = lazyNamed(() => import("@/pages/DictionaryPage"), "DictionaryPage");
const DataSourcesPage = lazyNamed(() => import("@/pages/DataSourcesPage"), "DataSourcesPage");
const SharedDeckLinkPage = lazyNamed(() => import("@/pages/SharedDeckLinkPage"), "SharedDeckLinkPage");
const SharedQuizLinkPage = lazyNamed(() => import("@/pages/SharedQuizLinkPage"), "SharedQuizLinkPage");
const DeckPrintPage = lazyNamed(() => import("@/pages/DeckPrintPage"), "DeckPrintPage");
const StaffSetupPage = lazyNamed(() => import("@/pages/StaffSetupPage"), "StaffSetupPage");

// Admin Panel (cô lập hoàn toàn khỏi bundle người học, gồm cả chart.js và gsap)
const AdminLayout = lazyNamed(() => import("@/components/layout/AdminLayout"), "AdminLayout");
const AdminDashboardPage = lazyNamed(() => import("@/pages/admin/AdminDashboardPage"), "AdminDashboardPage");
const AdminUsersPage = lazyNamed(() => import("@/pages/admin/AdminUsersPage"), "AdminUsersPage");
const AdminUserDetailPage = lazyNamed(() => import("@/pages/admin/AdminUserDetailPage"), "AdminUserDetailPage");
const AdminDecksPage = lazyNamed(() => import("@/pages/admin/AdminDecksPage"), "AdminDecksPage");
const AdminDeckDetailPage = lazyNamed(() => import("@/pages/admin/AdminDeckDetailPage"), "AdminDeckDetailPage");
const AdminReportsPage = lazyNamed(() => import("@/pages/admin/AdminReportsPage"), "AdminReportsPage");
const AdminAuditPage = lazyNamed(() => import("@/pages/admin/AdminAuditPage"), "AdminAuditPage");
const AdminSettingsPage = lazyNamed(() => import("@/pages/admin/AdminSettingsPage"), "AdminSettingsPage");
const AdminMnemonicsPage = lazyNamed(() => import("@/pages/admin/AdminMnemonicsPage"), "AdminMnemonicsPage");
const AdminQuestionsPage = lazyNamed(() => import("@/pages/admin/AdminQuestionsPage"), "AdminQuestionsPage");
const AdminKnowledgePage = lazyNamed(() => import("@/pages/admin/AdminKnowledgePage"), "AdminKnowledgePage");
const AdminKnowledgeDetailPage = lazyNamed(() => import("@/pages/admin/AdminKnowledgeDetailPage"), "AdminKnowledgeDetailPage");
const AdminAppealsPage = lazyNamed(() => import("@/pages/admin/AdminAppealsPage"), "AdminAppealsPage");
const AdminDictionaryPage = lazyNamed(() => import("@/pages/admin/AdminDictionaryPage"), "AdminDictionaryPage");
const AdminModerationPage = lazyNamed(() => import("@/pages/admin/AdminModerationPage"), "AdminModerationPage");
const AdminAccountPage = lazyNamed(() => import("@/pages/admin/AdminAccountPage"), "AdminAccountPage");

const PageFallback: React.FC = () => (
  <div className="min-h-[40vh] flex items-center justify-center text-primary">
    <Spinner size="md" />
  </div>
);

/** /kanji?tab=radicals&r=5&k=食 → /dictionary?tab=kanji&sub=radicals&r=5&k=食; /han-viet?reading=… → /dictionary?tab=hanviet&… */
const LegacyRedirect: React.FC<{ tab: "kanji" | "hanviet" }> = ({ tab }) => {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  if (tab === "kanji" && params.has("tab")) {
    params.set("sub", params.get("tab") ?? "");
    params.delete("tab");
  }
  params.set("tab", tab);
  return <Navigate to={`/dictionary?${params.toString()}`} replace />;
};

export const AppRoutes: React.FC = () => {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        {/* Public Routes */}
        <Route
          path="/login"
          element={
            <PublicRoute>
              <LoginPage />
            </PublicRoute>
          }
        />
        <Route
          path="/register"
          element={
            <PublicRoute>
              <RegisterPage />
            </PublicRoute>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <PublicRoute>
              <ForgotPasswordPage />
            </PublicRoute>
          }
        />

        {/* Mở từ link trong email: không bọc PublicRoute để người đang đăng nhập vẫn đặt lại được */}
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        {/* Link kích hoạt tài khoản trong email (?token=): cũng không bọc PublicRoute, người đang đăng nhập vẫn kích hoạt được */}
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        {/* Ghi nguồn dữ liệu / giấy phép (CC BY-SA): công khai */}
        <Route path="/about/data" element={<DataSourcesPage />} />

        {/* Protected Routes: layout lồng, Outlet giữ Header/Sidebar không remount */}
        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<DashboardPage />} />
          <Route path="/decks" element={<DecksPage />} />
          <Route path="/folders" element={<FoldersPage />} />
          <Route path="/library" element={<DeckLibraryPage />} />
          <Route path="/decks/new" element={<DeckEditorPage mode="create" />} />
          <Route path="/decks/:deckId" element={<DeckDetailPage />} />
          {/* Link riêng chia sẻ bộ thẻ (D9): nhận quyền xem rồi chuyển sang /decks/:id */}
          <Route path="/d/:token" element={<SharedDeckLinkPage />} />
          {/* Link riêng chia sẻ bài kiểm tra (V48): nhận quyền làm đề rồi chuyển sang /quiz/custom/:quizId */}
          <Route path="/q/:token" element={<SharedQuizLinkPage />} />
          <Route path="/decks/:deckId/edit" element={<DeckEditorPage mode="edit" />} />
          <Route path="/decks/:deckId/add-cards" element={<DeckEditorPage mode="add-cards" />} />
          <Route path="/extractions" element={<ExtractionsPage />} />
          <Route path="/extractions/:id" element={<ExtractionPage />} />
          <Route path="/roadmap" element={<RoadmapPage />} />
          <Route path="/roadmap/weaknesses" element={<WeaknessPage />} />
          <Route path="/roadmap/remedial/preview" element={<RemedialPreviewPage />} />
          <Route path="/roadmap/:id" element={<RoadmapDetailPage />} />
          <Route path="/classrooms" element={<ClassroomsPage />} />
          <Route path="/classrooms/:id" element={<ClassroomDetailPage />} />
          <Route path="/quiz" element={<QuizRoomPage />} />
          {/* Từ điển (spec 2026-10-26, D14): Từ vựng + Hán tự (/kanji cũ) + Hán-Việt (/han-viet cũ) + Sổ tay */}
          <Route path="/dictionary" element={<DictionaryPage />} />
          {/* Sơ đồ chữ Hán (spec 2026-10-30): ?q=&mode=&k= */}
          <Route path="/graph" element={<KanjiDiagramPage />} />
          {/* Route cũ chuyển sang tab tương ứng, giữ tham số (link trong thông báo, bộ thẻ, bookmark vẫn đúng) */}
          <Route path="/han-viet" element={<LegacyRedirect tab="hanviet" />} />
          <Route path="/kanji" element={<LegacyRedirect tab="kanji" />} />
          <Route path="/profile" element={<ProfilePage />} />
        </Route>

        {/* Staff mới: đổi mật khẩu seed; ProtectedRoute tự đưa về đây khi backend báo còn thiếu */}
        <Route
          path="/setup"
          element={
            <ProtectedRoute>
              <StaffSetupPage />
            </ProtectedRoute>
          }
        />

        {/* Admin Panel: staff (ADMIN / SUPER_ADMIN); người học bị đưa về "/" */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute minRole="ADMIN">
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<AdminDashboardPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="users/:id" element={<AdminUserDetailPage />} />
          <Route path="decks" element={<AdminDecksPage />} />
          <Route path="decks/:id" element={<AdminDeckDetailPage />} />
          <Route path="reports" element={<AdminReportsPage />} />
          <Route path="mnemonics" element={<AdminMnemonicsPage />} />
          {/* Chi tiết câu hỏi là modal mở bằng ?question=<id> (link chia sẻ được), không có route riêng */}
          <Route path="questions" element={<AdminQuestionsPage />} />
          <Route path="knowledge" element={<AdminKnowledgePage />} />
          <Route path="knowledge/:id" element={<AdminKnowledgeDetailPage />} />
          <Route path="appeals" element={<AdminAppealsPage />} />
          <Route path="audit" element={<AdminAuditPage />} />
          <Route path="settings" element={<AdminSettingsPage />} />
          {/* Hồ sơ của staff: đổi mật khẩu sau lần bắt buộc ở /setup (staff không dùng /profile của người học) */}
          <Route path="dictionary" element={<AdminDictionaryPage />} />
          <Route path="moderation" element={<AdminModerationPage />} />
          <Route path="account" element={<AdminAccountPage />} />
        </Route>

        {/* Ngoài layout: học và kiểm tra chiếm trọn màn hình */}
        <Route
          path="/decks/:deckId/print"
          element={
            <ProtectedRoute>
              <DeckPrintPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/classrooms/:classroomId/quizzes/:quizId"
          element={
            <ProtectedRoute>
              <ClassroomQuizPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/decks/:deckId/study"
          element={
            <ProtectedRoute>
              <StudyPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/decks/:deckId/quiz"
          element={
            <ProtectedRoute>
              <QuizPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/quiz/custom/:quizId"
          element={
            <ProtectedRoute>
              <QuizPage />
            </ProtectedRoute>
          }
        />
        {/* Lộ trình 2.0: phiên học hợp nhất (thẻ của nhiều bộ) — cùng StudyPage, chế độ ?session=&path= */}
        <Route
          path="/session"
          element={
            <ProtectedRoute>
              <StudyPage />
            </ProtectedRoute>
          }
        />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
};
