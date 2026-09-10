import { useQuery } from "@tanstack/react-query";
import { client } from "../lib/api/client";
import type { LLMModelConfig } from "../types/chat";

export const useModels = () => {
  return useQuery<LLMModelConfig[]>({
    queryKey: ["models"],
    queryFn: async () => {
      const res = await client.get("/models/");
      return res.data;
    },
  });
};
