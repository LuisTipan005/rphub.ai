import { Navigate, useParams } from 'react-router-dom';
import { useChat } from '../hooks/useChats';
import { ChatSession } from './ChatView';

/**
 * Pantalla de una partida de misión: el mismo chat que las conversaciones 1:1 (mensajes,
 * variantes, memorias, lorebooks), con la misión, su objetivo y el botón de terminar.
 */
export default function MissionRun() {
  const { chatId } = useParams<{ chatId: string }>();
  const chat = useChat(chatId ?? '');
  if (!chatId) return null;
  // Un chat normal no es una partida: se abre en su propia pantalla
  if (chat.data && !chat.data.scenario_id) return <Navigate to={`/chats/${chatId}`} replace />;
  return <ChatSession key={chatId} chatId={chatId} variant="mission" />;
}
