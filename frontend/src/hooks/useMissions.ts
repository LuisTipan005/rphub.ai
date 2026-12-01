import { useMutation, useQueryClient } from "@tanstack/react-query";
import { client } from "../lib/api/client";
import type { components } from "../types/api";
import type { ChatRead } from "../types/chat";
import { usePaginatedList } from "./usePaginatedList";

export type MissionRun = components["schemas"]["MissionRunRead"];
export type MissionStatus = MissionRun["status"];
// model y temperature tienen valor por defecto en el backend
type MissionRunCreate = Omit<components["schemas"]["MissionRunCreate"], "model" | "temperature"> &
  Partial<Pick<components["schemas"]["MissionRunCreate"], "model" | "temperature">>;
type MissionRunStart = components["schemas"]["MissionRunStart"];

/** Tus partidas de misiones, más recientes primero. */
export const useMissionRuns = ({ status, scenarioId, characterId, enabled, pageSize }: {
  status?: MissionStatus;
  scenarioId?: string;
  characterId?: string | null;
  enabled?: boolean;
  pageSize?: number;
} = {}) =>
  usePaginatedList<MissionRun>(
    ["missions", "runs"],
    "/missions/runs",
    { status, scenario_id: scenarioId, character_id: characterId || undefined },
    { enabled, pageSize, getKey: (run) => run.chat_id },
  );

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

/** El usuario da la misión por terminada: la partida queda en solo lectura. */
export const useCompleteMission = (chatId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await client.post<ChatRead>(`/missions/runs/${chatId}/complete`);
      return res.data;
    },
    onSuccess: (chat) => {
      queryClient.setQueryData(["chats", chatId], chat);
      queryClient.invalidateQueries({ queryKey: ["missions"] });
    },
  });
};
