import { useEffect, useRef, useState } from 'react';
import { Bell, ChevronRight } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useReadReportNotification, useSupportAccess, useReportNotifications } from '../hooks/useSupportNotifications';

export function SupportNotifications() {
  const { data: access } = useSupportAccess();
  const canReview = access?.can_review === true;
  const notifications = useReportNotifications();
  const markRead = useReadReportNotification();
  const label = canReview ? 'Notificaciones de soporte' : 'Notificaciones';
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { key: locationKey } = useLocation();
  const { items = [], unread_count: unread = 0 } = notifications.data ?? {};

  useEffect(() => { setOpen(false); }, [locationKey]);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  return (
    <div ref={root} className="fixed top-3 right-4 z-50 lg:top-5 lg:right-auto lg:left-[12.75rem]" onKeyDown={event => {
      if (event.key === 'Escape' && open) {
        setOpen(false);
        trigger.current?.focus();
      }
    }}>
      <button ref={trigger} type="button" aria-expanded={open} aria-controls="support-notifications"
        aria-label={unread ? `${label} (${unread} sin leer)` : label}
        onClick={() => { setOpen(value => !value); if (!open) void notifications.refetch(); }}
        className="relative grid size-10 place-items-center rounded-lg border border-white/10 bg-tile text-foreground hover:border-primary/50 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
        <Bell size={18} aria-hidden="true" />
        {unread > 0 && <span aria-hidden="true" className="absolute -top-1 -right-1 min-w-5 rounded-full bg-primary px-1 text-center text-[11px] font-bold text-ink">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <section id="support-notifications" aria-label={label}
          className="absolute top-12 right-0 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-white/15 bg-surface shadow-2xl lg:right-auto lg:left-0">
          <h2 className="border-b border-white/10 px-4 py-3 font-display text-lg text-white">{label}</h2>
          {notifications.isError ? <p role="alert" className="p-4 text-sm text-danger">No se pudieron cargar las notificaciones.</p>
            : notifications.isLoading ? <p role="status" className="p-4 text-sm text-muted">Cargando…</p>
            : items.length === 0 ? <p className="p-4 text-sm text-muted">Aún no hay notificaciones.</p>
            : <ul className="max-h-[min(26rem,65dvh)] divide-y divide-white/10 overflow-y-auto">
              {items.map(item => (
                <li key={`${item.report_id}-${item.kind}`}>
                  <Link to={`/settings?panel=reporte&report=${item.report_id}${item.kind === 'resolved' ? '&inbox=mine' : ''}`}
                    onClick={() => { if (!item.read) markRead.mutate(item); setOpen(false); }}
                    className={`flex items-center gap-3 px-4 py-3 text-sm hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${item.read ? '' : 'bg-primary/5'}`}>
                    <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${item.read ? 'bg-transparent' : 'bg-primary'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-white [overflow-wrap:anywhere]">{item.subject}</span>
                      <span className="mt-0.5 block text-xs text-muted">{item.kind === 'resolved' ? 'Reporte resuelto' : 'Nuevo reporte'}{item.read ? ' · Leída' : ''}</span>
                    </span>
                    <ChevronRight size={15} className="shrink-0 text-muted" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>}
        </section>
      )}
    </div>
  );
}
