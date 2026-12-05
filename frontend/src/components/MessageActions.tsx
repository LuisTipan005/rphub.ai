import { useEffect, useId, useRef, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface MessageAction {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  disabled?: boolean;
  destructive?: boolean;
}

function positionMenu(menu: HTMLDivElement, trigger: HTMLButtonElement, align: 'start' | 'end') {
  const anchor = trigger.getBoundingClientRect();
  const margin = 8;
  const gap = 4;
  const right = document.documentElement.clientWidth - margin;
  const below = window.innerHeight - anchor.bottom - margin - gap;
  const above = anchor.top - margin - gap;
  const opensAbove = menu.scrollHeight + 2 > below && above > below;

  menu.style.maxHeight = Math.max(0, opensAbove ? above : below) + 'px';
  const left = align === 'end' ? anchor.right - menu.offsetWidth : anchor.left;
  menu.style.left = Math.max(margin, Math.min(left, right - menu.offsetWidth)) + 'px';
  menu.style.top = (opensAbove ? anchor.top - gap - menu.offsetHeight : anchor.bottom + gap) + 'px';
}

export function MessageActions({ author, align, actions }: {
  author: string;
  align: 'start' | 'end';
  actions: MessageAction[];
}) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const menu = menuRef.current;
    const trigger = triggerRef.current;
    if (!open || !menu || !trigger) return;

    const onScroll = (event: Event) => {
      if (event.target instanceof Node && menu.contains(event.target)) return;
      if (menu.matches(':popover-open')) menu.hidePopover();
    };
    const onResize = () => positionMenu(menu, trigger, align);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [align, open]);

  const toggleMenu = (edge: 'first' | 'last' = 'first') => {
    const menu = menuRef.current;
    const trigger = triggerRef.current;
    if (!menu || !trigger) return;
    if (menu.matches(':popover-open')) {
      menu.hidePopover();
      return;
    }

    menu.showPopover();
    positionMenu(menu, trigger, align);
    menu.querySelector<HTMLButtonElement>(edge === 'first' ? 'button:first-child' : 'button:last-child')?.focus({ preventScroll: true });
  };

  const closeAndFocusTrigger = () => {
    menuRef.current?.hidePopover();
    triggerRef.current?.focus({ preventScroll: true });
  };

  return (
    <div className="shrink-0">
      <button
        id={id + '-trigger'}
        ref={triggerRef}
        type="button"
        aria-label={'Acciones del mensaje de ' + author}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        className="grid size-11 place-items-center rounded-xl text-muted hover:bg-white/8 hover:text-white focus-visible:outline-2 focus-visible:outline-primary aria-expanded:bg-white/8 aria-expanded:text-white"
        onClick={() => toggleMenu()}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            toggleMenu(event.key === 'ArrowDown' ? 'first' : 'last');
          }
        }}
      >
        <Ellipsis size={20} aria-hidden="true" />
      </button>
      <div
        id={id}
        ref={menuRef}
        role="menu"
        aria-labelledby={id + '-trigger'}
        popover="auto"
        onToggle={event => setOpen(event.newState === 'open')}
        onBlur={event => {
          const next = event.relatedTarget;
          if (next && next !== triggerRef.current && !event.currentTarget.contains(next) && event.currentTarget.matches(':popover-open')) {
            event.currentTarget.hidePopover();
          }
        }}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            closeAndFocusTrigger();
            return;
          }
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();

          const items = Array.from(event.currentTarget.querySelectorAll('button'));
          const last = items.length - 1;
          const current = items.indexOf(document.activeElement as HTMLButtonElement);
          let next = current;
          if (event.key === 'Home') next = 0;
          if (event.key === 'End') next = last;
          if (event.key === 'ArrowDown') next = current === last ? 0 : current + 1;
          if (event.key === 'ArrowUp') next = current <= 0 ? last : current - 1;
          items[next]?.focus();
        }}
        className="fixed inset-auto m-0 w-56 max-w-[calc(100dvw_-_1rem)] overflow-y-auto rounded-xl border border-white/12 bg-raised p-1.5 font-body text-sm text-white shadow-xl shadow-black/50"
      >
        {actions.map(({ label, icon: Icon, onSelect, disabled, destructive }) => (
          <button
            key={label}
            type="button"
            role="menuitem"
            tabIndex={-1}
            aria-disabled={disabled || undefined}
            onClick={() => {
              if (disabled) return;
              closeAndFocusTrigger();
              onSelect();
            }}
            className={'flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none hover:bg-white/8 focus-visible:bg-white/12 aria-disabled:cursor-not-allowed aria-disabled:opacity-45 ' +
              (destructive ? 'text-danger' : '')}
          >
            <Icon size={16} className="shrink-0" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
