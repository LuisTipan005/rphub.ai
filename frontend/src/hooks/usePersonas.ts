import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { executeResourceAction } from '../lib/api/resourceAction';
import { client } from '../lib/api/client';
import type { PersonaRead } from '../types/persona';
import type { components } from '../types/api';

type PersonaCreate = components["schemas"]["PersonaCreate"];
type PersonaAction = components["schemas"]["PersonaAction"];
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
    mutationFn: async ({ action, data }: { action: PersonaAction; data?: PersonaUpdate }) =>
      (await executeResourceAction<PersonaRead>(action, data)).data,
    onSuccess: () => {
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ['personas'] }),
        queryClient.invalidateQueries({ queryKey: ['posts'] }),
      ]);
    },
  });
};

export const useDeletePersona = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (action: PersonaAction) => {
      await executeResourceAction(action);
    },
    onSuccess: () => {
      // El backend borra también sus chats; sus comentarios quedan como anónimos
      queryClient.invalidateQueries({ queryKey: ['personas'] });
      queryClient.invalidateQueries({ queryKey: ['chats'] });
      queryClient.invalidateQueries({ queryKey: ['post_comments'] });
      queryClient.invalidateQueries({ queryKey: ['posts'] });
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
