import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { useAuth } from './hooks/useAuth';
import { ProtectedRoute } from './components/ProtectedRoute';
import Layout from './components/Layout';

// Cada página se descarga como un archivo JS aparte, solo cuando se visita
// (code splitting). El Suspense de las rutas protegidas está en Layout, para que
// la barra lateral no desaparezca mientras carga la página.
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const Characters = lazy(() => import('./pages/Characters'));
const ChatView = lazy(() => import('./pages/ChatView'));
const Lorebooks = lazy(() => import('./pages/Lorebooks'));
const Settings = lazy(() => import('./pages/Settings'));
const Feed = lazy(() => import('./pages/Feed'));
const Scenarios = lazy(() => import('./pages/Scenarios'));
const Lobby = lazy(() => import('./pages/Lobby'));
const MissionRun = lazy(() => import('./pages/MissionRun'));
const MissionLibrary = lazy(() => import('./pages/Scenarios').then(module => ({ default: module.MissionLibrary })));

/** /scenarios/:id/lobby era la ruta anterior del lobby: conserva el id y los parámetros. */
function LegacyLobbyRedirect() {
  const { scenarioId } = useParams();
  const { search } = useLocation();
  return <Navigate to={`/missions/${scenarioId}/lobby${search}`} replace />;
}

const FullScreenLoader = () => (
  <div className="min-h-screen bg-base flex items-center justify-center text-foreground">Cargando...</div>
);

function App() {
  useAuth(); // Mantiene sincronizado Zustand con el estado real del backend

  return (
    <Suspense fallback={<FullScreenLoader />}>
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      
      {/* Rutas Protegidas envueltas en Layout */}
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/characters" element={<Characters />} />
          <Route path="/feed" element={<Feed />} />
          <Route path="/chats/:chatId" element={<ChatView />} />
          <Route path="/lorebooks" element={<Lorebooks />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/missions" element={<Scenarios />} />
          <Route path="/missions/:scenarioId/lobby" element={<Lobby />} />
          <Route path="/missions/runs" element={<MissionLibrary />} />
          <Route path="/missions/runs/:chatId" element={<MissionRun />} />
          {/* Rutas anteriores de Misiones */}
          <Route path="/scenarios" element={<Navigate to="/missions" replace />} />
          <Route path="/scenarios/:scenarioId/lobby" element={<LegacyLobbyRedirect />} />
          {/* Default redirect dentro del área protegida */}
          <Route path="*" element={<Navigate to="/characters" replace />} />
        </Route>
      </Route>

      {/* Redirect global para raíz o rutas desconocidas no logueadas */}
      <Route path="/" element={<Navigate to="/characters" replace />} />
    </Routes>
    </Suspense>
  );
}

export default App;
