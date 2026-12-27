import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { client } from "../lib/api/client";
import type { components } from "../types/api";
import type { ChatRead } from "../types/chat";
import { usePaginatedList } from "./usePaginatedList";

export type MissionRun = components["schemas"]["MissionRunRead"];
type MissionRunDetail = components["schemas"]["MissionRunDetail"];
type MissionAction = components["schemas"]["MissionAction"];
export type MissionStatus = MissionRun["status"];
// model y temperature tienen valor por defecto en el backend
type MissionRunCreate = Omit<components["schemas"]["MissionRunCreate"], "model" | "temperature"> &
  Partial<Pick<components["schemas"]["MissionRunCreate"], "model" | "temperature">>;
type MissionRunStart = components["schemas"]["MissionRunStart"];

/** Tus partidas de misiones, más recientes primero. */
export const useMissionRuns = ({ status, scenarioId, characterId, objectiveCompleted, enabled, pageSize }: {
  status?: MissionStatus;
  scenarioId?: string;
  characterId?: string | null;
  objectiveCompleted?: boolean;
  enabled?: boolean;
  pageSize?: number;
} = {}) =>
  usePaginatedList<MissionRun>(
    ["missions", "runs"],
    "/missions/runs",
    { status, scenario_id: scenarioId, character_id: characterId || undefined, objective_completed: objectiveCompleted },
    { followLinks: true, enabled, pageSize, getKey: (run) => run.chat_id },
  );

/** Una partida por id, con el nombre de la misión y del personaje. */
export const useMissionRun = (chatId: string) =>
  useQuery<MissionRunDetail>({
    queryKey: ["missions", "run", chatId],
    queryFn: async () => (await client.get<MissionRunDetail>(`/missions/runs/${chatId}`)).data,
    enabled: !!chatId,
  });

/** Empieza una partida, o retoma la que esté en curso con esa misión y ese personaje. */
export const useStartMission = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: MissionRunCreate) => {
      const res = await client.post<MissionRunStart>("/missions/runs", data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["missions"] });
    },
  });
};

export const useMissionAction = (chatId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (action: MissionAction) => {
      const api = new URL(client.getUri({ url: '/missions/runs/' }), window.location.href);
      const target = new URL(action.href, api);
      if (target.origin !== api.origin || !target.pathname.startsWith(api.pathname) || target.username || target.password) {
        throw new Error('Enlace de acción de misión inválido');
      }
      return (await client.request<ChatRead>({ url: target.href, method: action.method })).data;
    },
    onSuccess: (chat) => {
      queryClient.setQueryData(["chats", chatId], chat);
      return queryClient.invalidateQueries({ queryKey: ["missions"] });
    },
    onError: () => queryClient.invalidateQueries({ queryKey: ["missions", "run", chatId] }),
  });
};
