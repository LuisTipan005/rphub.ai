import { Navigate, Outlet } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';

export const ProtectedRoute = () => {
  const status = useAuthStore((state) => state.status);

  if (status === 'loading') {
    return <div className="min-h-screen bg-background flex items-center justify-center text-textWarm">Cargando perfil...</div>;
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
};
