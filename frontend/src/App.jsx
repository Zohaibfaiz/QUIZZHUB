import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import AdminLayout from './layouts/AdminLayout';
import StudentLayout from './layouts/StudentLayout';
import AdminComingSoonPage from './pages/admin/AdminComingSoonPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import QuizBuilderPage from './pages/admin/QuizBuilderPage';
import QuizzesPage from './pages/admin/QuizzesPage';
import StudentsPage from './pages/admin/StudentsPage';
import LoginPage from './pages/auth/LoginPage';
import ExamRoomPage from './pages/student/ExamRoomPage';
import StudentDashboardPage from './pages/student/StudentDashboardPage';
import SystemStatusPage from './pages/SystemStatusPage';

function RootRedirect() {
  const { isAuthenticated, user, loading } = useAuth();
  if (loading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'admin' ? '/admin/dashboard' : '/student/dashboard'} replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<RootRedirect />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/status" element={<SystemStatusPage />} />

              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AdminLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="/admin/dashboard" replace />} />
                <Route path="dashboard" element={<AdminDashboardPage />} />
                <Route path="students" element={<StudentsPage />} />
                <Route path="quizzes" element={<QuizzesPage />} />
                <Route path="quizzes/:quizId/builder" element={<QuizBuilderPage />} />
                <Route
                  path="monitoring"
                  element={
                    <AdminComingSoonPage
                      title="Live Examination Monitoring"
                      phase="Phase 12"
                      description="Monitor active exam attempts in real time and inspect suspicious browser activity logs."
                    />
                  }
                />
                <Route
                  path="reapprovals"
                  element={
                    <AdminComingSoonPage
                      title="Suspension & Reapproval Queue"
                      phase="Phase 13"
                      description="Inspect suspended attempts, review student explanations, and approve exact-point exam resumes or disqualify."
                    />
                  }
                />
                <Route
                  path="warnings"
                  element={
                    <AdminComingSoonPage
                      title="Warning Management"
                      phase="Phase 14"
                      description="Issue manual Low/Medium/High warnings to students and audit warning history."
                    />
                  }
                />
                <Route
                  path="results"
                  element={
                    <AdminComingSoonPage
                      title="Results & Excel/CSV Export"
                      phase="Phase 15"
                      description="Automatic evaluation ledger, release/hide result visibility toggles, and Excel/CSV exports."
                    />
                  }
                />
                <Route
                  path="analytics"
                  element={
                    <AdminComingSoonPage
                      title="Deep Analytics & Reports"
                      phase="Phase 16"
                      description="Quiz-wise, student-wise, question-wise accuracy, and suspicious-activity statistical dashboards."
                    />
                  }
                />
              </Route>

              <Route
                path="/student"
                element={
                  <ProtectedRoute allowedRoles={['student']}>
                    <StudentLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="/student/dashboard" replace />} />
                <Route path="dashboard" element={<StudentDashboardPage />} />
              </Route>

              <Route
                path="/student/exam/:attemptId"
                element={
                  <ProtectedRoute allowedRoles={['student']}>
                    <ExamRoomPage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
