import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { client as api } from "../lib/api/client";
import type { ScenarioRead, ScenarioCreate, ScenarioUpdate } from "../types/scenario";
import type { LorebookRead } from "../types/lorebook";
import { usePaginatedList } from "./usePaginatedList";

export function useScenarios() {
  const queryClient = useQueryClient();

  // Las tuyas y las públicas, más nuevas primero (paginado: antes solo se veían 20)
  const list = usePaginatedList<ScenarioRead>(["scenarios", "list"], "/scenarios/", {}, { staleTime: 5 * 60 * 1000 });

  const createScenarioMutation = useMutation({
    mutationFn: async (scenario: ScenarioCreate) => {
      const { data } = await api.post<ScenarioRead>("/scenarios/", scenario);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["scenarios"] });
    },
  });

  const updateScenarioMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: ScenarioUpdate }) => {
      const { data: responseData } = await api.patch<ScenarioRead>(`/scenarios/${id}`, data);
      return responseData;
    },
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ["scenarios"] });
      queryClient.invalidateQueries({ queryKey: ["scenario", id] });
    },
  });

  const deleteScenarioMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/scenarios/${id}`);
    },
    onSuccess: () => {
      // Borrar una misión borra también sus partidas
      queryClient.invalidateQueries({ queryKey: ["scenarios"] });
      queryClient.invalidateQueries({ queryKey: ["missions"] });
    },
  });

  return {
    scenarios: list.items,
    isLoading: list.isLoading,
    hasMore: list.hasMore,
    isLoadingMore: list.isLoadingMore,
    loadMore: list.loadMore,
    createScenario: createScenarioMutation.mutateAsync,
    isCreating: createScenarioMutation.isPending,
    updateScenario: updateScenarioMutation.mutateAsync,
    isUpdating: updateScenarioMutation.isPending,
    deleteScenario: deleteScenarioMutation.mutateAsync,
    isDeleting: deleteScenarioMutation.isPending,
  };
}

export function useScenario(id: string) {
  const queryClient = useQueryClient();

  const scenarioQuery = useQuery({
    queryKey: ["scenario", id],
    queryFn: async () => {
      if (!id) return null;
      const { data } = await api.get<ScenarioRead>(`/scenarios/${id}`);
      return data;
    },
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
  });

  const lorebooksQuery = useQuery({
    queryKey: ["scenario", id, "lorebooks"],
    queryFn: async () => {
      if (!id) return [];
      const { data } = await api.get<LorebookRead[]>(`/scenarios/${id}/lorebooks`);
      return data;
    },
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
  });

  const linkLorebookMutation = useMutation({
    mutationFn: async (lorebookId: string) => {
      await api.post(`/scenarios/${id}/lorebooks/${lorebookId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["scenario", id, "lorebooks"] });
    },
  });

  const unlinkLorebookMutation = useMutation({
    mutationFn: async (lorebookId: string) => {
      await api.delete(`/scenarios/${id}/lorebooks/${lorebookId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["scenario", id, "lorebooks"] });
    },
  });

  return {
    scenario: scenarioQuery.data,
    isLoading: scenarioQuery.isLoading,
    lorebooks: lorebooksQuery.data ?? [],
    isLorebooksLoading: lorebooksQuery.isLoading,
    linkLorebook: linkLorebookMutation.mutateAsync,
    unlinkLorebook: unlinkLorebookMutation.mutateAsync,
  };
}
