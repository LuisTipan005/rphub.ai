import { useQuery } from "@tanstack/react-query";
import { client } from "../lib/api/client";

export interface TagRead {
  id: string;
  name: string;
}

export const useTags = () => {
  return useQuery<TagRead[]>({
    queryKey: ["tags"],
    queryFn: async () => {
      const res = await client.get("/tags/");
      return res.data;
    },
    staleTime: 10 * 60 * 1000,
  });
};
