import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './hooks/useAuth';
import { ProtectedRoute } from './components/ProtectedRoute';

// Layout & Pages
import Layout from './components/Layout';
import Login from './pages/Login';
import Register from './pages/Register';
import Characters from './pages/Characters';
import ChatView from './pages/ChatView';
import Lorebooks from './pages/Lorebooks';
import Settings from './pages/Settings';
import Feed from './pages/Feed';
import Scenarios from './pages/Scenarios';
import Lobby from './pages/Lobby';

function App() {
  useAuth(); // Mantiene sincronizado Zustand con el estado real del backend

  return (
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
          <Route path="/scenarios" element={<Scenarios />} />
          <Route path="/scenarios/:scenarioId/lobby" element={<Lobby />} />
          {/* Default redirect dentro del área protegida */}
          <Route path="*" element={<Navigate to="/characters" replace />} />
        </Route>
      </Route>

      {/* Redirect global para raíz o rutas desconocidas no logueadas */}
      <Route path="/" element={<Navigate to="/characters" replace />} />
    </Routes>
  );
}

export default App;
