import { Navigate, useLocation } from 'react-router-dom';
import { Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading, isAuthenticated } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-alabaster-100 dark:bg-obsidian-950">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-obsidian-900 text-jade-400 shadow-glowJade">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <div className="mt-4 flex items-center gap-2 text-sm font-medium text-obsidian-700 dark:text-alabaster-300">
          <Loader2 className="h-4 w-4 animate-spin text-jade-600 dark:text-jade-400" />
          Verifying secure session...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const targetPath = `${location.pathname}${location.search || ''}`;
    const redirectParam =
      targetPath && targetPath !== '/' && targetPath !== '/login'
        ? `?redirect=${encodeURIComponent(targetPath)}`
        : '';
    return <Navigate to={`/login${redirectParam}`} state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const fallbackRoute = user.role === 'admin' ? '/admin/dashboard' : '/student/dashboard';
    return <Navigate to={fallbackRoute} replace />;
  }

  return children;
}
