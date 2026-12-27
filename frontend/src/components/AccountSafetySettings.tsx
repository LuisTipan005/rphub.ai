import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, RotateCcw, Send } from 'lucide-react';
import { useSupportAccess } from '../hooks/useSupportNotifications';
import { usePaginatedList } from '../hooks/usePaginatedList';
import { client } from '../lib/api/client';
import { LoadMoreButton } from './LoadMoreButton';

const endpoint = '/account-safety';
const key = ['account-safety'];
const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-1 text-sm font-semibold text-ink hover:bg-primary-hover disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-primary';
const secondary = 'inline-flex min-h-9 items-center gap-2 rounded-lg border border-white/10 px-3 py-1 text-sm text-foreground hover:bg-white/5 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-primary';
const field = 'mt-1.5 w-full rounded-lg border border-white/10 bg-base px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary';
const card = 'space-y-3 rounded-xl border border-white/10 bg-panel p-4';

function errorText(error: unknown) {
  if (isAxiosError<{ error?: { message?: string } }>(error)) {
    return error.response?.data?.error?.message ?? 'No se pudo completar la operación. Revisa los datos e inténtalo de nuevo.';
  }
  return 'No se pudo completar la operación.';
}

async function refreshCommunity(queryClient: ReturnType<typeof useQueryClient>) {
  const buckets = new Set(['characters', 'lorebooks', 'scenarios', 'scenario', 'posts', 'post_comments']);
  await queryClient.resetQueries({
    predicate: ({ queryKey }) => buckets.has(String(queryKey[0])) || (queryKey[0] === 'chats' && queryKey[1] === 'list'),
  });
}

type BlockedAccount = { id: string; username: string };

export function BlocksSettings() {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const blocks = useQuery({
    queryKey: [...key, 'blocks'],
    queryFn: async () => (await client.get<BlockedAccount[]>(`${endpoint}/blocks`)).data,
  });
  const change = useMutation({
    mutationFn: async (change: { username: string } | { id: string }) => {
      if ('username' in change) await client.post(`${endpoint}/blocks`, change);
      else await client.delete(`${endpoint}/blocks/${change.id}`);
    },
    onSuccess: async (_, change) => {
      if ('username' in change) setUsername('');
      await Promise.all([queryClient.invalidateQueries({ queryKey: [...key, 'blocks'] }), refreshCommunity(queryClient)]);
    },
  });

  return (
    <div className="space-y-4">
      <form className={card} onSubmit={event => {
        event.preventDefault();
        if (username.trim()) change.mutate({ username: username.trim() });
      }}>
        <p className="text-sm leading-relaxed">Al bloquear una cuenta, dejan de aparecer sus creaciones y comentarios para ti. Ninguna de las dos cuentas podrá interactuar con las publicaciones de la otra. Tu historial guardado sigue disponible.</p>
        <label className="block text-sm">Nombre de usuario exacto
          <input className={field} value={username} maxLength={160} required onChange={event => setUsername(event.target.value)} />
        </label>
        <button type="submit" className={button} disabled={change.isPending || !username.trim()}>Bloquear usuario</button>
        {change.error && <p role="alert" className="text-sm text-danger">{errorText(change.error)}</p>}
        {change.isSuccess && <p role="status" className="text-sm">Lista de bloqueo actualizada.</p>}
      </form>
      <section className={card}>
        <h3 className="font-semibold text-white">Usuarios bloqueados</h3>
        {blocks.isLoading && <p role="status" className="text-sm text-muted">Cargando…</p>}
        {blocks.isError && <p role="alert" className="text-sm text-danger">No se pudo cargar la lista.</p>}
        {blocks.data?.length === 0 && <p className="text-sm text-muted">No tienes usuarios bloqueados.</p>}
        {!!blocks.data?.length && <ul className="divide-y divide-white/10">
          {blocks.data.map(account => <li className="flex items-center justify-between gap-2 py-2" key={account.id}>
            <span className="min-w-0 [overflow-wrap:anywhere]">{account.username}</span>
            <button type="button" className={secondary} disabled={change.isPending}
              onClick={() => change.mutate({ id: account.id })} aria-label={`Desbloquear ${account.username}`}>Desbloquear</button>
          </li>)}
        </ul>}
      </section>
    </div>
  );
}

type ParentalStatus = { enabled: boolean; restrict_community: boolean; restrict_generation: boolean };
type ParentalChange = ParentalStatus & { password?: string; current_pin?: string; new_pin?: string };

export function ParentalSettings() {
  const status = useQuery({
    queryKey: [...key, 'parental'],
    queryFn: async () => (await client.get<ParentalStatus>(`${endpoint}/parental`)).data,
  });
  if (status.isError) return <p role="alert" className="text-sm text-danger">No se pudo cargar el control parental.</p>;
  if (!status.data) return <p role="status" className="text-sm text-muted">Cargando control parental…</p>;
  return <ParentalForm key={JSON.stringify(status.data)} initial={status.data} />;
}

function ParentalForm({ initial }: { initial: ParentalStatus }) {
  const queryClient = useQueryClient();
  const [generation, setGeneration] = useState(initial.enabled ? initial.restrict_generation : true);
  const [community, setCommunity] = useState(initial.enabled ? initial.restrict_community : true);
  const form = useMutation({
    mutationFn: async (data: ParentalChange) => (await client.put<ParentalStatus>(`${endpoint}/parental`, data)).data,
    onSuccess: async result => {
      queryClient.setQueryData([...key, 'parental'], result);
      await refreshCommunity(queryClient);
    },
  });

  return (
    <form className={card} onSubmit={event => {
      event.preventDefault();
      const formElement = event.currentTarget;
      const input = new FormData(formElement);
      const enabled = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') !== 'disable';
      form.mutate({
        enabled, restrict_community: community, restrict_generation: generation,
        password: String(input.get('password') ?? '') || undefined,
        current_pin: String(input.get('current_pin') ?? '') || undefined,
        new_pin: enabled ? String(input.get('new_pin') ?? '') || undefined : undefined,
      }, { onSuccess: () => formElement.reset() });
    }}>
      <p className="text-sm leading-relaxed">Estado <strong>{initial.enabled ? 'Activo' : 'Desactivado'}</strong></p>
      <p className="text-sm leading-relaxed">Las restricciones se aplican a esta cuenta en todos los dispositivos. Conserva el PIN en un lugar seguro. Lo necesitarás para modificar las restricciones o desactivarlas.</p>
      {initial.enabled ? (
        <label className="block text-sm">PIN actual<input name="current_pin" className={field} required type="password" inputMode="numeric" pattern="[0-9]{6,12}" autoComplete="off" /></label>
      ) : (
        <label className="block text-sm">Contraseña de la cuenta<input name="password" className={field} required type="password" autoComplete="current-password" /></label>
      )}
      <label className="block text-sm">{initial.enabled ? 'Nuevo PIN (opcional)' : 'Nuevo PIN'}
        <input name="new_pin" className={field} required={!initial.enabled} type="password" inputMode="numeric" pattern="[0-9]{6,12}" autoComplete="off" />
        <span className="mt-1 block text-xs text-muted">Usa entre 6 y 12 dígitos.</span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 accent-primary" checked={community} onChange={event => setCommunity(event.target.checked)} />
        <span>Restringir el contenido de otros autores en Explorar, Lorebooks, Misiones y Feed.</span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 accent-primary" checked={generation} onChange={event => setGeneration(event.target.checked)} />
        <span>Desactivar nuevos chats, partidas y respuestas generadas con IA, incluidas las publicaciones y respuestas del Feed.</span>
      </label>
      {form.error && <p role="alert" className="text-sm text-danger">{errorText(form.error)}</p>}
      {form.isSuccess && <p role="status" className="text-sm">Control parental actualizado.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={button} disabled={form.isPending || (!community && !generation)}>
          {initial.enabled ? 'Guardar restricciones' : 'Activar control parental'}
        </button>
        {initial.enabled && <button type="submit" value="disable" className={secondary} disabled={form.isPending}>Desactivar control parental</button>}
      </div>
    </form>
  );
}

type Report = { id: string; subject: string; description: string; created_at: string; resolved: boolean; user_id?: string };

export function ReportsSettings({ reportId }: { reportId: string | null }) {
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const ownerDetail = params.get('inbox') === 'mine';
  const [supportInbox, setSupportInbox] = useState(reportId ? !ownerDetail : params.get('inbox') === 'support');
  const access = useSupportAccess();
  const canReview = access.data?.can_review === true;
  const inbox = supportInbox && canReview;
  const validReportId = Boolean(reportId && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(reportId));
  const selected = useQuery({
    queryKey: [...key, 'reports', 'detail', ownerDetail ? 'mine' : 'support', reportId],
    queryFn: async () => (await client.get<Report>(`${endpoint}/${ownerDetail ? 'reports' : 'support/reports'}/${reportId}`)).data,
    enabled: (ownerDetail || inbox) && validReportId,
  });
  const reports = usePaginatedList<Report>(
    [...key, 'reports', inbox ? 'support' : 'mine'],
    `${endpoint}/${inbox ? 'support/reports' : 'reports'}`,
    {}, { pageSize: 15, enabled: !reportId },
  );
  const refresh = () => queryClient.invalidateQueries({ queryKey: [...key, 'reports'] });
  const send = useMutation({
    mutationFn: async (data: { subject: string; description: string }) => (await client.post<Report>(`${endpoint}/reports`, data)).data,
    onSuccess: refresh,
  });
  const review = useMutation({
    mutationFn: async (report: Report) => client.patch(`${endpoint}/support/reports/${report.id}`, { resolved: !report.resolved }),
    onSuccess: refresh,
  });

  if (reportId) {
    const allReports = new URLSearchParams(params);
    allReports.delete('report');
    allReports.set('inbox', ownerDetail ? 'mine' : 'support');
    const title = ownerDetail ? 'Mis reportes' : 'Bandeja de soporte';
    return (
      <section className={card} aria-label={title}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-white">{title}</h3>
          <Link className={secondary} replace to={`?${allReports.toString()}`}>Todos los reportes</Link>
        </div>
        {((!ownerDetail && access.isLoading) || selected.isLoading) && <p role="status" className="text-sm text-muted">Cargando reporte…</p>}
        {!ownerDetail && access.isError && <p role="alert" className="text-sm text-danger">No se pudo comprobar tu acceso a soporte.</p>}
        {!ownerDetail && access.isSuccess && !canReview && <p role="alert" className="text-sm text-danger">Esta bandeja es exclusiva de soporte.</p>}
        {(ownerDetail || canReview) && !validReportId && <p role="alert" className="text-sm text-danger">El enlace del reporte es inválido.</p>}
        {selected.error && <p role="alert" className="text-sm text-danger">{errorText(selected.error)}</p>}
        {review.error && <p role="alert" className="text-sm text-danger">{errorText(review.error)}</p>}
        {selected.data && <ReportCard report={selected.data} inbox={!ownerDetail} pending={review.isPending} onReview={review.mutate} />}
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {canReview && <div className="flex flex-wrap gap-2" role="group" aria-label="Bandejas de reportes">
        <button type="button" className={secondary} aria-pressed={!inbox} onClick={() => setSupportInbox(false)}>Mis reportes</button>
        <button type="button" className={secondary} aria-pressed={inbox} onClick={() => setSupportInbox(true)}>Bandeja de soporte</button>
      </div>}
      {!inbox && <form className={card} onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        send.mutate({ subject: String(data.get('subject')).trim(), description: String(data.get('description')).trim() }, {
          onSuccess: () => form.reset(),
        });
      }}>
        <p className="text-sm leading-relaxed">Describe qué pasó y cómo repetir el problema. Evita incluir contraseñas, claves o conversaciones privadas.</p>
        <label className="block text-sm">Asunto<input className={field} name="subject" required minLength={3} maxLength={120} /></label>
        <label className="block text-sm">Descripción del problema
          <textarea className={`${field} min-h-32`} name="description" required minLength={10} maxLength={3000} />
        </label>
        <button type="submit" className={button} disabled={send.isPending}><Send size={15} aria-hidden="true" /> Enviar reporte</button>
        {send.isSuccess && <p role="status" className="text-sm">Reporte enviado. Puedes consultar su estado abajo.</p>}
        {send.error && <p role="alert" className="text-sm text-danger">{errorText(send.error)}</p>}
      </form>}
      <section className={card}>
        <h3 className="font-semibold text-white">{inbox ? 'Bandeja de soporte' : 'Mis reportes'}</h3>
        {reports.isLoading && <p role="status" className="text-sm text-muted">Cargando reportes…</p>}
        {reports.isError && <p role="alert" className="text-sm text-danger">No se pudieron cargar los reportes.</p>}
        {!reports.isLoading && !reports.isError && reports.items.length === 0 && <p className="text-sm text-muted">Todavía no hay reportes.</p>}
        {review.error && <p role="alert" className="text-sm text-danger">{errorText(review.error)}</p>}
        <ul className="divide-y divide-white/10">
          {reports.items.map(report => <li key={report.id} className="py-2">
            <ReportCard report={report} inbox={inbox} pending={review.isPending} onReview={review.mutate} />
          </li>)}
        </ul>
        <LoadMoreButton hasMore={reports.hasMore} isLoading={reports.isLoadingMore} onClick={reports.loadMore} />
      </section>
    </div>
  );
}

function ReportCard({ report, inbox, pending, onReview }: {
  report: Report;
  inbox: boolean;
  pending: boolean;
  onReview: (report: Report) => void;
}) {
  return (
    <article className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="min-w-0 font-medium text-white [overflow-wrap:anywhere]">{report.subject}</h4>
        <span className={`text-xs ${report.resolved ? 'text-success' : 'text-muted'}`}>{report.resolved ? 'Resuelto' : 'Pendiente'}</span>
      </div>
      <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{report.description}</p>
      <p className="text-xs text-muted [overflow-wrap:anywhere]">{new Date(report.created_at).toLocaleDateString('es')}{inbox && report.user_id && <> · Cuenta {report.user_id}</>}</p>
      {inbox && <button type="button" className={secondary} disabled={pending} onClick={() => onReview(report)}>
        {report.resolved ? <RotateCcw size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
        {report.resolved ? 'Reabrir' : 'Marcar resuelto'}
      </button>}
    </article>
  );
}
