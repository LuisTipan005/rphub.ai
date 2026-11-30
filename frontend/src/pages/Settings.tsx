import { useState, useEffect, useRef } from 'react';
import { useSettings, useUpdateSettings, useUsage } from '../hooks/useSettings';
import { useAuthStore } from '../store/authStore';
import { useUpdateUserAvatar, useUpdateProfile, useChangePassword } from '../hooks/useAuth';
import type { UserSettingsUpdate } from '../types/user';

export default function Settings() {
  const { data: settings, isLoading: isLoadingSettings } = useSettings();
  const { data: usage, isLoading: isLoadingUsage } = useUsage();
  const updateSettings = useUpdateSettings();
  const user = useAuthStore(state => state.user);
  const updateAvatar = useUpdateUserAvatar();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState('cuenta');

  const [formData, setFormData] = useState<UserSettingsUpdate>({
    theme: 'dark',
    language: 'es',
    nsfw_enabled: false,
    notifications_enabled: true,
  });

  const [profileData, setProfileData] = useState({
    username: '',
    email: ''
  });

  const [passwordData, setPasswordData] = useState({
    current_password: '',
    new_password: ''
  });

  const updateProfile = useUpdateProfile();
  const changePassword = useChangePassword();

  useEffect(() => {
    if (settings) {
      setFormData({
        theme: settings.theme,
        language: settings.language,
        nsfw_enabled: settings.nsfw_enabled,
        notifications_enabled: settings.notifications_enabled,
      });
    }
  }, [settings]);

  useEffect(() => {
    if (user) {
      setProfileData({
        username: user.username || '',
        email: user.email || ''
      });
    }
  }, [user]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    if (name === 'username' || name === 'email') {
      setProfileData(prev => ({ ...prev, [name]: value }));
      return;
    }
    
    if (name === 'current_password' || name === 'new_password') {
      setPasswordData(prev => ({ ...prev, [name]: value }));
      return;
    }

    if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData(prev => ({ ...prev, [name]: checked }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
  };

  const handleSave = () => {
    updateSettings.mutate(formData);
    
    if (user && (profileData.username !== user.username || profileData.email !== user.email)) {
      updateProfile.mutate(profileData);
    }

    if (passwordData.current_password && passwordData.new_password) {
      changePassword.mutate(passwordData, {
        onSuccess: () => {
          setPasswordData({ current_password: '', new_password: '' });
          alert("Contraseña actualizada correctamente.");
        },
        onError: () => {
          alert("Error al actualizar contraseña. Verifica tu contraseña actual.");
        }
      });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      updateAvatar.mutate(e.target.files[0]);
    }
  };

  const avatarUrl = user?.avatar_url ? (user.avatar_url.startsWith('http') ? user.avatar_url : `${import.meta.env.VITE_API_URL}${user.avatar_url}`) : null;

  if (isLoadingSettings || isLoadingUsage) {
    return (
      <div className="flex space-x-2 justify-center items-center h-64">
        <div className="w-2 h-2 bg-[#8B6F47] rounded-full animate-pulse [animation-delay:0ms]"></div>
        <div className="w-2 h-2 bg-[#8B6F47] rounded-full animate-pulse [animation-delay:150ms]"></div>
        <div className="w-2 h-2 bg-[#8B6F47] rounded-full animate-pulse [animation-delay:300ms]"></div>
      </div>
    );
  }

  const tabs = [
    { id: 'cuenta', label: 'Cuenta & Perfil' },
    { id: 'interfaz', label: 'Interfaz & Notificaciones' },
    { id: 'avanzado', label: 'Avanzado / API' },
  ];

  return (
    <div className="animate-in fade-in duration-700 w-full px-4 sm:px-8 xl:px-12 py-6 flex flex-col items-center">
      
      {/* Header & Title */}
      <div className="w-full max-w-2xl text-center mb-8">
        <h1 className="font-display text-3xl text-[#E8E1D3] tracking-tight mb-2">Configuración</h1>
        <p className="text-[#A89F8C] font-body text-sm">Gestiona tus preferencias de cuenta, interfaz y conexiones globales.</p>
      </div>

      {/* Horizontal Navigation Tabs */}
      <div className="w-full max-w-2xl flex justify-center border-b border-white/5 mb-6">
        <div className="flex space-x-6">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 font-body text-sm transition-colors duration-200 ${
                activeTab === tab.id
                  ? 'text-[#A6875C] border-b-2 border-[#8B6F47] font-medium'
                  : 'text-[#A89F8C] hover:text-[#E8E1D3]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Form Card */}
      <div className="w-full max-w-2xl bg-[#1C1815] border border-white/5 rounded-[4px] p-8 space-y-6 shadow-2xl">
        
        {/* TAB 1: CUENTA & PERFIL */}
        {activeTab === 'cuenta' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <h2 className="font-display text-xl text-[#E8E1D3] border-b border-white/5 pb-4">Información de Perfil</h2>
            
            <div className="flex items-center gap-6">
              <div className="w-16 h-16 rounded-full overflow-hidden bg-[#252019] border border-white/10 shrink-0 flex items-center justify-center text-[#A6875C] font-display text-2xl">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  <>{user?.username?.charAt(0).toUpperCase() || 'U'}</>
                )}
              </div>
              <button 
                onClick={() => fileInputRef.current?.click()}
                disabled={updateAvatar.isPending}
                className="bg-[#252019] border border-white/10 text-[#E8E1D3] hover:bg-[#8B6F47]/10 transition-colors text-xs px-3 py-2 rounded-[3px] font-medium disabled:opacity-50"
              >
                {updateAvatar.isPending ? 'Subiendo...' : 'Cambiar foto'}
              </button>
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleFileChange} 
                accept="image/*" 
                className="hidden" 
              />
            </div>

            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <label className="block font-mono text-[11px] uppercase tracking-widest text-[#A89F8C]">Nombre de Usuario</label>
                <input 
                  type="text"
                  name="username"
                  value={profileData.username}
                  onChange={handleChange}
                  className="w-full bg-[#1C1815] border border-white/10 rounded-[3px] px-3.5 py-2.5 font-body text-sm text-[#E8E1D3] placeholder:text-[#A89F8C]/60 focus:border-[#8B6F47] focus:ring-2 focus:ring-[#8B6F47]/25 outline-none transition-all"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-mono text-[11px] uppercase tracking-widest text-[#A89F8C]">Correo Electrónico</label>
                <input 
                  type="email"
                  name="email"
                  value={profileData.email}
                  onChange={handleChange}
                  className="w-full bg-[#1C1815] border border-white/10 rounded-[3px] px-3.5 py-2.5 font-body text-sm text-[#E8E1D3] placeholder:text-[#A89F8C]/60 focus:border-[#8B6F47] focus:ring-2 focus:ring-[#8B6F47]/25 outline-none transition-all"
                />
              </div>
            </div>

            <hr className="border-white/5 my-6" />

            <h2 className="font-display text-xl text-[#E8E1D3] border-b border-white/5 pb-4 mt-6">Seguridad</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
              <div className="space-y-1.5">
                <label className="block font-mono text-[11px] uppercase tracking-widest text-[#A89F8C]">Contraseña Actual</label>
                <input 
                  type="password"
                  name="current_password"
                  value={passwordData.current_password}
                  onChange={handleChange}
                  placeholder="••••••••"
                  className="w-full bg-[#1C1815] border border-white/10 rounded-[3px] px-3.5 py-2.5 font-body text-sm text-[#E8E1D3] placeholder:text-[#A89F8C]/60 focus:border-[#8B6F47] focus:ring-2 focus:ring-[#8B6F47]/25 outline-none transition-all"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-mono text-[11px] uppercase tracking-widest text-[#A89F8C]">Nueva Contraseña</label>
                <input 
                  type="password"
                  name="new_password"
                  value={passwordData.new_password}
                  onChange={handleChange}
                  placeholder="••••••••"
                  className="w-full bg-[#1C1815] border border-white/10 rounded-[3px] px-3.5 py-2.5 font-body text-sm text-[#E8E1D3] placeholder:text-[#A89F8C]/60 focus:border-[#8B6F47] focus:ring-2 focus:ring-[#8B6F47]/25 outline-none transition-all"
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: INTERFAZ Y NOTIFICACIONES */}
        {activeTab === 'interfaz' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <h2 className="font-display text-xl text-[#E8E1D3] border-b border-white/5 pb-4">Preferencias Globales</h2>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-1.5">
                <label htmlFor="theme" className="block font-mono text-[11px] uppercase tracking-widest text-[#A89F8C]">Tema</label>
                <select
                  id="theme"
                  name="theme"
                  value={formData.theme || 'dark'}
                  onChange={handleChange}
                  className="w-full bg-[#1C1815] border border-white/10 rounded-[3px] px-3.5 py-2.5 font-body text-sm text-[#E8E1D3] focus:border-[#8B6F47] focus:ring-2 focus:ring-[#8B6F47]/25 outline-none appearance-none transition-all"
                >
                  <option value="dark">Oscuro (Predeterminado)</option>
                  <option value="midnight">Medianoche</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="language" className="block font-mono text-[11px] uppercase tracking-widest text-[#A89F8C]">Idioma</label>
                <select
                  id="language"
                  name="language"
                  value={formData.language || 'es'}
                  onChange={handleChange}
                  className="w-full bg-[#1C1815] border border-white/10 rounded-[3px] px-3.5 py-2.5 font-body text-sm text-[#E8E1D3] focus:border-[#8B6F47] focus:ring-2 focus:ring-[#8B6F47]/25 outline-none appearance-none transition-all"
                >
                  <option value="es">Español</option>
                  <option value="en">English</option>
                </select>
              </div>
            </div>

            <div className="space-y-4 pt-2">
              <label className="flex items-center justify-between cursor-pointer p-4 border border-white/5 rounded-[4px] bg-[#252019]/50 hover:border-[#8B6F47]/30 transition-colors group">
                <div className="flex-1 pr-4">
                  <div className="text-[#E8E1D3] font-medium font-body text-sm mb-0.5">Filtro NSFW</div>
                  <div className="text-[#A89F8C] text-xs font-body leading-relaxed">Permitir contenido no seguro para el trabajo o explícito en los chats.</div>
                </div>
                <div className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input 
                    type="checkbox" 
                    name="nsfw_enabled" 
                    checked={formData.nsfw_enabled ?? false}
                    onChange={handleChange} 
                    className="sr-only peer" 
                  />
                  <div className="w-11 h-6 bg-[#1C1815] border border-white/10 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[#A89F8C] after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#8B6F47] peer-checked:after:bg-[#12100E] peer-checked:border-[#8B6F47]"></div>
                </div>
              </label>

              <label className="flex items-center justify-between cursor-pointer p-4 border border-white/5 rounded-[4px] bg-[#252019]/50 hover:border-[#8B6F47]/30 transition-colors group">
                <div className="flex-1 pr-4">
                  <div className="text-[#E8E1D3] font-medium font-body text-sm mb-0.5">Notificaciones Globales</div>
                  <div className="text-[#A89F8C] text-xs font-body leading-relaxed">Recibir alertas de fondo o actualizaciones del sistema.</div>
                </div>
                <div className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input 
                    type="checkbox" 
                    name="notifications_enabled" 
                    checked={formData.notifications_enabled ?? false}
                    onChange={handleChange} 
                    className="sr-only peer" 
                  />
                  <div className="w-11 h-6 bg-[#1C1815] border border-white/10 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[#A89F8C] after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#8B6F47] peer-checked:after:bg-[#12100E] peer-checked:border-[#8B6F47]"></div>
                </div>
              </label>
            </div>
          </div>
        )}

        {/* TAB 3: AVANZADO / API */}
        {activeTab === 'avanzado' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <h2 className="font-display text-xl text-[#E8E1D3] border-b border-white/5 pb-4">Conexiones & API</h2>
            
            <div className="space-y-1.5">
              <label className="block font-mono text-[11px] uppercase tracking-widest text-[#A89F8C]">OpenRouter API Key</label>
              <input 
                type="password" 
                placeholder="sk-or-v1-..." 
                className="w-full bg-[#1C1815] border border-white/10 rounded-[3px] px-3.5 py-2.5 font-body text-sm text-[#E8E1D3] placeholder:text-[#A89F8C]/30 focus:border-[#8B6F47] focus:ring-2 focus:ring-[#8B6F47]/25 outline-none transition-all opacity-70 cursor-not-allowed" 
                disabled 
              />
              <p className="text-[10px] font-body text-[#A89F8C] mt-1">Disponible próximamente (Bring Your Own Key).</p>
            </div>
            
            <div className="pt-4 border-t border-white/5">
              <label className="block font-mono text-[11px] uppercase tracking-widest text-[#A89F8C] mb-2">Estadísticas de Uso</label>
              <div className="bg-[#252019]/50 border border-white/5 rounded-[4px] px-4 py-3 font-mono text-sm text-[#A89F8C] flex items-center justify-between">
                <span>Tokens Usados:</span> 
                <span className="text-[#E8E1D3] font-mono">{usage?.total_tokens_used?.toLocaleString() || 0}</span>
              </div>
            </div>
          </div>
        )}

        {/* Save Action Area */}
        <div className="pt-6 border-t border-white/5 flex justify-end">
          <button 
            onClick={handleSave}
            disabled={updateSettings.isPending || updateProfile.isPending || changePassword.isPending}
            className="bg-[#8B6F47] text-[#12100E] text-sm font-medium px-6 py-2.5 rounded-[3px] hover:bg-[#A6875C] active:scale-[0.98] transition-all disabled:opacity-50 disabled:pointer-events-none"
          >
            {(updateSettings.isPending || updateProfile.isPending || changePassword.isPending) ? 'Guardando...' : 'Guardar Cambios'}
          </button>
        </div>

      </div>
    </div>
  );
}
