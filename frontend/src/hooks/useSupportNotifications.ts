import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { client } from '../lib/api/client';
import type { components } from '../types/api';

type Notifications = components['schemas']['ReportNotificationsRead'];
const notificationKey = ['account-safety', 'report-notifications'];

export function useSupportAccess() {
  return useQuery({
    queryKey: ['account-safety', 'support-access'],
    queryFn: async () => (await client.get<components['schemas']['SupportAccess']>('/account-safety/support/access')).data,
  });
}

export function useReportNotifications() {
  return useQuery({
    queryKey: notificationKey,
    queryFn: async () => (await client.get<Notifications>('/account-safety/notifications')).data,
    refetchInterval: 10_000,
    refetchOnWindowFocus: true,
  });
}

export function useReadReportNotification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ report_id, kind }: Notifications['items'][number]) =>
      client.put(`/account-safety/notifications/${report_id}/${kind}/read`),
    onSuccess: (_, { report_id, kind }) => {
      const matches = (item: Notifications['items'][number]) => item.report_id === report_id && item.kind === kind;
      queryClient.setQueryData<Notifications>(notificationKey, previous => {
        if (!previous || !previous.items.some(item => matches(item) && !item.read)) return previous;
        return {
          unread_count: Math.max(0, previous.unread_count - 1),
          items: previous.items.map(item => matches(item) ? { ...item, read: true } : item),
        };
      });
      return queryClient.invalidateQueries({ queryKey: notificationKey });
    },
  });
}
