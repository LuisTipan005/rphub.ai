import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft, Ban, Bell, Bug, ChevronRight, Code2, FileText, Info, LogOut,
  Shield, ShieldCheck, UserRound, VolumeX, X,
} from 'lucide-react';
import { BlocksSettings, ParentalSettings, ReportsSettings } from './AccountSafetySettings';
import { useChangePassword, useUpdateProfile, useUpdateUserAvatar } from '../hooks/useAuth';
import { useMutedWords } from '../hooks/useMutedWords';
import { useSettings, useUpdateSettings, useUsage } from '../hooks/useSettings';
import { client } from '../lib/api/client';
import { useAuthStore } from '../store/authStore';
import type { UserSettingsRead } from '../types/user';

const entries = [
  { id: 'cuenta', title: 'Cuenta y perfil', Icon: UserRound },
  { id: 'interfaz', title: 'Interfaz', Icon: Bell },
  { id: 'avanzado', title: 'Avanzado / API', Icon: Code2 },
  { id: 'legal', title: 'Legal y privacidad', Icon: FileText },
  { id: 'notificaciones', title: 'Notificaciones', Icon: Bell },
  { id: 'silenciar', title: 'Palabras silenciadas', Icon: VolumeX },
  { id: 'seguridad', title: 'Centro de seguridad', Icon: ShieldCheck },
  { id: 'bloqueo', title: 'Bloqueo', Icon: Ban },
  { id: 'parental', title: 'Control parental', Icon: Shield },
  { id: 'reporte', title: 'Reportar problemas', Icon: Bug },
  { id: 'acerca', title: 'Acerca de RPHub.ai', Icon: Info },
] as const;

type Panel = (typeof entries)[number]['id'] | 'menu';
const isSettingsPanel = (value: string | null): value is Panel => value === 'menu' || entries.some(entry => entry.id === value);

const action = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-ink hover:bg-primary-hover disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const outline = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-foreground hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-primary';
const input = 'mt-1.5 w-full rounded-lg border border-white/10 bg-base px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary';
const box = 'space-y-3 rounded-xl border border-white/10 bg-panel p-4';
const row = 'flex min-h-12 w-full items-center gap-3 px-3 py-2.5 text-left text-sm text-foreground hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary';

export function SettingsDrawer({ panel: requestedPanel, reportId, onChange }: { panel: string | null; reportId: string | null; onChange: (value: Panel | null) => void }) {
  const panel = isSettingsPanel(requestedPanel) ? requestedPanel : null;
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const logout = useAuthStore(state => state.logout);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!panel) {
      if (element.open) element.close();
      return;
    }
    if (!element.open) element.showModal();
    scroll.current?.scrollTo({ top: 0 });
    heading.current?.focus();
  }, [panel]);

  async function signOut() {
    setSigningOut(true);
    setLogoutError(false);
    try {
      await client.post('/auth/logout', {}, { params: { expected_user_id: useAuthStore.getState().user?.id } });
      logout();
    } catch {
      setLogoutError(true);
    } finally {
      setSigningOut(false);
    }
  }

  const title = entries.find(entry => entry.id === panel)?.title ?? 'Configuración';
  const dismiss = () => {
    if (!signingOut) {
      setLogoutError(false);
      onChange(null);
    }
  };

  return (
    <dialog ref={dialog} aria-labelledby="settings-drawer-title"
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-none border-l border-white/10 bg-surface text-foreground shadow-2xl backdrop:bg-black/65 sm:max-w-lg"
      onCancel={event => { event.preventDefault(); dismiss(); }}
      onClick={event => { if (event.target === dialog.current) dismiss(); }}>
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-2 border-b border-white/10 p-4 sm:p-5">
          {panel !== 'menu' && <button type="button" aria-label="Volver al menú de configuración" className={outline} onClick={() => onChange('menu')}><ArrowLeft size={17} aria-hidden="true" /></button>}
          <h2 ref={heading} tabIndex={-1} id="settings-drawer-title" className="min-w-0 flex-1 font-display text-xl text-white outline-none sm:text-2xl">{title}</h2>
          <button type="button" aria-label="Cerrar configuración" className={outline} disabled={signingOut} onClick={dismiss}><X size={18} aria-hidden="true" /></button>
        </header>
        <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {panel === 'menu' && (
            <div className="space-y-4">
              <nav aria-label="Menú de configuración" className="overflow-hidden rounded-xl border border-white/10 bg-panel">
                <ul className="divide-y divide-white/10">
                  {entries.map(({ id, title: label, Icon }) => (
                    <li key={id}>
                      <button type="button" onClick={() => onChange(id)} className={row}>
                        <Icon size={17} className="shrink-0 text-muted" aria-hidden="true" />
                        <span className="flex-1">{label}</span>
                        <ChevronRight size={16} className="text-muted" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </nav>
              <button type="button" className={`${outline} w-full border-danger/30 text-danger hover:bg-danger/10`} disabled={signingOut} onClick={signOut}>
                <LogOut size={17} aria-hidden="true" /> {signingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
              </button>
              {logoutError && <p role="alert" className="text-sm text-danger">No se pudo cerrar la sesión. Inténtalo de nuevo.</p>}
            </div>
          )}
          {panel === 'cuenta' && <AccountSettings />}
          {(panel === 'interfaz' || panel === 'notificaciones') && <Preferences key={panel} onlyNotifications={panel === 'notificaciones'} />}
          {panel === 'avanzado' && <Advanced />}
          {panel === 'legal' && <Legal />}
          {panel === 'silenciar' && <MutedWords />}
          {panel === 'seguridad' && (
            <div className="space-y-4">
              <section className={box}>
                <h3 className="font-semibold text-white">Antes de publicar o chatear</h3>
                <p className="text-sm leading-relaxed">Evita compartir contraseñas, direcciones, datos de pago y otros datos personales. Revisa la visibilidad de tus creaciones antes de publicarlas. Los personajes generan respuestas con IA y pueden equivocarse.</p>
              </section>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={outline} onClick={() => onChange('silenciar')}>Silenciar palabras</button>
                <button type="button" className={outline} onClick={() => onChange('reporte')}>Reportar un problema</button>
              </div>
            </div>
          )}
          {panel === 'bloqueo' && <BlocksSettings />}
          {panel === 'parental' && <ParentalSettings />}
          {panel === 'reporte' && <ReportsSettings key={reportId ?? 'list'} reportId={reportId} />}
          {panel === 'acerca' && (
            <section className={box}>
              <h3 className="font-display text-xl text-white">RPHub.ai</h3>
              <p className="text-sm leading-relaxed">Un espacio para crear personajes, construir mundos con lorebooks y jugar historias interactivas con IA.</p>
            </section>
          )}
        </div>
      </div>
    </dialog>
  );
}

function AccountSettings() {
  const user = useAuthStore(state => state.user);
  const updateProfile = useUpdateProfile();
  const changePassword = useChangePassword();
  const avatar = useUpdateUserAvatar();
  const [profileStatus, setProfileStatus] = useState('');
  const [passwordStatus, setPasswordStatus] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileStatus('');
    const form = new FormData(event.currentTarget);
    const username = String(form.get('username')).trim();
    const email = String(form.get('email')).trim();
    if (!username || !email) {
      setProfileStatus('Completa el nombre de usuario y el correo.');
      return;
    }
    try {
      await updateProfile.mutateAsync({ username, email });
      setProfileStatus('Perfil guardado.');
    } catch {
      setProfileStatus('No se pudo guardar el perfil. Revisa el nombre y el correo.');
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordStatus('');
    try {
      await changePassword.mutateAsync({ current_password: currentPassword, new_password: newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPasswordStatus('Contraseña actualizada.');
    } catch {
      setPasswordStatus('No se pudo actualizar la contraseña. Revisa la contraseña actual.');
    }
  }

  return (
    <div className="space-y-4">
      <form className={box} onSubmit={saveProfile}>
        <h3 className="font-semibold text-white">Información del perfil</h3>
        <label className="block text-sm">Nombre de usuario<input name="username" autoComplete="username" required defaultValue={user?.username} className={input} /></label>
        <label className="block text-sm">Correo electrónico<input name="email" autoComplete="email" type="email" required defaultValue={user?.email} className={input} /></label>
        <label className="block text-sm">Foto de perfil
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={avatar.isPending}
            className={`${input} file:mr-3 file:text-foreground`}
            onChange={event => {
              const file = event.target.files?.[0];
              if (file) avatar.mutate(file);
              event.target.value = '';
            }} />
        </label>
        {avatar.isPending && <p role="status" className="text-sm text-muted">Subiendo foto…</p>}
        {avatar.isError && <p role="alert" className="text-sm text-danger">No se pudo subir la foto.</p>}
        {avatar.isSuccess && <p role="status" className="text-sm">Foto actualizada.</p>}
        <button type="submit" className={action} disabled={updateProfile.isPending}>Guardar perfil</button>
        {profileStatus && <p role="status" className="text-sm">{profileStatus}</p>}
      </form>

      <form className={box} onSubmit={savePassword}>
        <h3 className="font-semibold text-white">Contraseña</h3>
        <label className="block text-sm">Contraseña actual<input type="password" autoComplete="current-password" required className={input}
          value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} /></label>
        <label className="block text-sm">Nueva contraseña<input type="password" autoComplete="new-password" required className={input}
          value={newPassword} onChange={event => setNewPassword(event.target.value)} /></label>
        <button type="submit" className={outline} disabled={changePassword.isPending}>Cambiar contraseña</button>
        {passwordStatus && <p role="status" className="text-sm">{passwordStatus}</p>}
      </form>
    </div>
  );
}

function Preferences({ onlyNotifications }: { onlyNotifications: boolean }) {
  const settings = useSettings();
  if (settings.isError) return <p role="alert" className="text-sm text-danger">No se pudieron cargar tus preferencias.</p>;
  if (!settings.data) return <p role="status" className="text-sm text-muted">Cargando preferencias…</p>;
  return <PreferencesForm initial={settings.data} onlyNotifications={onlyNotifications} />;
}

function PreferencesForm({ initial, onlyNotifications }: { initial: UserSettingsRead; onlyNotifications: boolean }) {
  const update = useUpdateSettings();
  const [theme, setTheme] = useState(initial.theme);
  const [language, setLanguage] = useState(initial.language);
  const [explicit, setExplicit] = useState(initial.nsfw_enabled);
  const [notifications, setNotifications] = useState(initial.notifications_enabled);

  return (
    <form className={box} onChange={() => { if (!update.isPending) update.reset(); }} onSubmit={event => {
      event.preventDefault();
      update.mutate(onlyNotifications ? { notifications_enabled: notifications } : {
        theme, language, nsfw_enabled: explicit, notifications_enabled: notifications,
      });
    }}>
      {!onlyNotifications && (
        <>
          <label className="block text-sm">Tema<select className={input} value={theme} onChange={event => setTheme(event.target.value)}>
            <option value="dark">Oscuro</option><option value="midnight">Medianoche</option>
          </select></label>
          <label className="block text-sm">Idioma<select className={input} value={language} onChange={event => setLanguage(event.target.value)}>
            <option value="es">Español</option><option value="en">English</option>
          </select></label>
          <label className="flex items-start gap-3 rounded-lg border border-white/10 p-3 text-sm">
            <input type="checkbox" checked={explicit} onChange={event => setExplicit(event.target.checked)} className="mt-0.5 accent-primary" />
            <span>Preferencia de contenido explícito <span className="mt-1 block text-xs text-muted">Desactivada, la IA evita el contenido sexual explícito y la violencia gráfica. Activada, RPHub.ai no añade ninguna restricción (el modelo puede aplicar las suyas).</span></span>
          </label>
        </>
      )}
      <label className="flex items-start gap-3 rounded-lg border border-white/10 p-3 text-sm">
        <input type="checkbox" checked={notifications} onChange={event => setNotifications(event.target.checked)} className="mt-0.5 accent-primary" />
        <span>Activar notificaciones <span className="mt-1 block text-xs text-muted">Guarda la preferencia de tu cuenta para las notificaciones de RPHub.ai.</span></span>
      </label>
      <button type="submit" className={action} disabled={update.isPending}>{update.isPending ? 'Guardando…' : 'Guardar preferencias'}</button>
      {update.isError && <p role="alert" className="text-sm text-danger">No se pudieron guardar las preferencias.</p>}
      {update.isSuccess && <p role="status" className="text-sm">Preferencias guardadas.</p>}
    </form>
  );
}

const usageLabels = {
  chat: 'Mensajes del chat',
  swipe: 'Regeneraciones',
  summary: 'Resúmenes',
  feed_post: 'Publicaciones',
  feed_comment: 'Respuestas del feed',
};

function Advanced() {
  const usage = useUsage();
  return (
    <section className={box}>
      <h3 className="font-semibold text-white">OpenRouter</h3>
      <p className="text-sm text-muted">La opción de usar tu propia clave de API todavía no está disponible.</p>
      <div className="flex justify-between gap-3 border-t border-white/10 pt-3 text-sm">
        <span>Tokens usados</span>
        <span>{usage.isError ? 'No disponible' : usage.data?.total_tokens_used.toLocaleString('es') ?? 'Cargando…'}</span>
      </div>
      {!!usage.data?.by_kind?.length && (
        <dl className="space-y-2 text-sm text-muted">
          {usage.data.by_kind.map(item => (
            <div key={item.kind} className="flex flex-wrap justify-between gap-x-3">
              <dt>{usageLabels[item.kind]}</dt>
              <dd>{item.input_tokens.toLocaleString('es')} de entrada · {item.output_tokens.toLocaleString('es')} de salida</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function Legal() {
  return (
    <div className="space-y-4 text-sm leading-relaxed">
      <section className={box}>
        <h3 className="font-semibold text-white">Términos y condiciones de uso</h3>
        <p>RPHub.ai permite crear y compartir personajes, mundos y publicaciones. Usa materiales que tengas derecho a compartir, respeta la privacidad de otras personas y evita publicar datos personales ajenos. Revisa lo generado por la IA antes de publicarlo. Sus respuestas pueden inventar hechos o contener errores.</p>
      </section>
      <section className={box}>
        <h3 className="font-semibold text-white">Privacidad y visibilidad</h3>
        <p>RPHub.ai guarda los datos de tu cuenta, tus creaciones y tus conversaciones para que puedas volver a abrirlas. El contenido público puede aparecer en los catálogos. El contenido no listado puede consultarse con acceso directo. El contenido privado se gestiona desde tu cuenta.</p>
        <p>Para generar respuestas, RPHub.ai envía a OpenRouter el contexto necesario, que puede incluir mensajes y datos del personaje. Evita compartir información que no quieras que se procese fuera de RPHub.ai.</p>
      </section>
    </div>
  );
}

function MutedWords() {
  const muted = useMutedWords();
  const [draft, setDraft] = useState(muted.value);
  const [status, setStatus] = useState<'saved' | 'error'>();
  return (
    <form className={box} onSubmit={event => {
      event.preventDefault();
      const saved = muted.save(draft);
      if (saved) setDraft(draft.split(/[,\n]/).map(word => word.trim()).filter(Boolean).join('\n'));
      setStatus(saved ? 'saved' : 'error');
    }}>
      <p className="text-sm leading-relaxed">Oculta coincidencias en Explorar, Lorebooks, Misiones y Feed en este navegador. Una palabra o frase por línea. Las creaciones que gestionas desde tu perfil siguen visibles.</p>
      <label className="block text-sm">Palabras o frases<textarea className={`${input} min-h-32`} maxLength={2000} value={draft}
        onChange={event => { setDraft(event.target.value); setStatus(undefined); }} /></label>
      <button type="submit" className={action}>Guardar palabras</button>
      {status === 'saved' && <p role="status" className="text-sm">Palabras silenciadas guardadas.</p>}
      {status === 'error' && <p role="alert" className="text-sm text-danger">Este navegador no pudo guardar las palabras.</p>}
    </form>
  );
}
