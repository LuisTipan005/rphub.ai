import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from '../lib/api/client';
import type { PersonaRead } from '../types/persona';
import type { components } from '../types/api';

type PersonaCreate = components["schemas"]["PersonaCreate"];
type PersonaUpdate = components["schemas"]["PersonaUpdate"];

export const usePersonas = () => {
  return useQuery<PersonaRead[]>({
    queryKey: ['personas'],
    queryFn: async () => {
      const res = await client.get('/personas/');
      return res.data;
    },
    staleTime: 5 * 60 * 1000,
  });
};

export const useCreatePersona = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: PersonaCreate) => {
      const res = await client.post('/personas/', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['personas'] });
    },
  });
};

export const useUpdatePersona = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: PersonaUpdate }) => {
      const res = await client.patch(`/personas/${id}`, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['personas'] });
    },
  });
};

export const useDeletePersona = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await client.delete(`/personas/${id}`);
      return res.data;
    },
    onSuccess: () => {
      // El backend borra también sus chats; sus comentarios quedan como anónimos
      queryClient.invalidateQueries({ queryKey: ['personas'] });
      queryClient.invalidateQueries({ queryKey: ['chats'] });
      queryClient.invalidateQueries({ queryKey: ['post_comments'] });
    },
  });
};

export const useUploadPersonaAvatar = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, file }: { id: string; file: File }) => {
      const formData = new FormData();
      formData.append('file', file);
      const res = await client.post(`/personas/${id}/avatar`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['personas'] });
    },
  });
};
