import { useState, useEffect } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { client } from '../lib/api/client';
import { useAuthStore } from '../store/authStore';
import { Search } from 'lucide-react';

function clamp(val: number, min: number, max: number) {
  return Math.min(Math.max(val, min), max);
}

function interpolate(progress: number, start: number, end: number) {
  if (progress <= start) return 0;
  if (progress >= end) return 1;
  return (progress - start) / (end - start);
}

function getOpacity(progress: number, fadeInStart: number, fadeInEnd: number, fadeOutStart: number, fadeOutEnd: number) {
  if (progress < fadeInStart || progress > fadeOutEnd) return 0;
  if (progress >= fadeInEnd && progress <= fadeOutStart) return 1;
  if (progress >= fadeInStart && progress < fadeInEnd) return interpolate(progress, fadeInStart, fadeInEnd);
  if (progress > fadeOutStart && progress <= fadeOutEnd) return 1 - interpolate(progress, fadeOutStart, fadeOutEnd);
  return 0;
}

const floatingImages = [
  { src: '/mock-chars/char_cyberpunk_1786819590818.jpg', top: '15%', left: '10%' },
  { src: '/mock-chars/char_elf_1786819601836.jpg', top: '20%', left: '75%' },
  { src: '/mock-chars/char_detective_1786819611885.jpg', top: '65%', left: '15%' },
  { src: '/mock-chars/char_empress_1786819622328.jpg', top: '60%', left: '80%' },
  { src: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80', top: '10%', left: '40%' },
  { src: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=300&q=80', top: '75%', left: '45%' },
  { src: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80', top: '40%', left: '5%' },
  { src: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=300&q=80', top: '35%', left: '85%' },
  { src: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=300&q=80', top: '15%', left: '60%' },
  { src: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=80', top: '80%', left: '25%' },
  { src: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=300&q=80', top: '50%', left: '92%' },
  { src: 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?auto=format&fit=crop&w=300&q=80', top: '50%', left: '2%' },
];

export default function Login() {
  const [progress, setProgress] = useState(0);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  
  const status = useAuthStore(state => state.status);

  useEffect(() => {
    const handleScroll = () => {
      const height = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      if (height > 0) {
        setProgress(Math.min(Math.max(window.scrollY / height, 0), 1));
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  if (status === 'authenticated') {
    return <Navigate to="/dashboard" replace />;
  }

  // Pre-calculate opacity and transforms for stages
  const stage1Opacity = getOpacity(progress, 0, 0, 0.15, 0.25);
  const stage1Drift = interpolate(progress, 0, 0.25) * 300; // Drift amount

  const stage2Opacity = getOpacity(progress, 0.2, 0.25, 0.35, 0.4);
  const stage3Opacity = getOpacity(progress, 0.4, 0.45, 0.55, 0.6);
  const stage4Opacity = getOpacity(progress, 0.6, 0.65, 0.75, 0.8);
  const stage5Opacity = getOpacity(progress, 0.8, 0.85, 1, 1);

  // Background glow kicks in at stage 3
  const bgGlowOpacity = interpolate(progress, 0.35, 0.5) * 0.8;

  const openModal = (mode: 'login' | 'register') => {
    setAuthMode(mode);
    setIsAuthModalOpen(true);
  };

  return (
    <div className="bg-[#12100E] text-[#E8E1D3] font-body">
      
      {/* Header / Nav */}
      <header className="fixed top-0 inset-x-0 z-50 flex items-center justify-between px-6 py-4 bg-gradient-to-b from-[#12100E] to-transparent pointer-events-none">
        <div className="flex-1 pointer-events-auto">
          <h1 className="font-display text-2xl font-medium tracking-tight">
            <span className="text-[#E8E1D3]">RPHub</span>
            <span className="text-[#8B6F47]">.ai</span>
          </h1>
        </div>
        
        <div className="hidden md:flex flex-1 justify-center pointer-events-auto">
          <div className="flex items-center bg-[#1C1815]/80 backdrop-blur-md border border-white/10 rounded-full px-4 py-2 gap-2 text-[#A89F8C] hover:text-[#E8E1D3] transition-colors cursor-pointer hover:border-white/20 hover:bg-[#252019]">
            <Search size={14} />
            <span className="text-sm">Describe a character or scenario...</span>
          </div>
        </div>

        <div className="flex-1 flex justify-end gap-4 pointer-events-auto">
          <button onClick={() => openModal('login')} className="px-4 py-2 font-body text-sm text-[#E8E1D3] hover:text-[#A6875C] transition-colors rounded-[3px]">
            Iniciar Sesión
          </button>
          <button onClick={() => openModal('register')} className="px-5 py-2 font-body text-sm font-semibold bg-[#8B6F47] text-[#12100E] hover:bg-[#A6875C] hover:shadow-glow-bronze transition-all rounded-full">
            Registrarse
          </button>
        </div>
      </header>

      {/* 400vh container for scroll height */}
      <div className="h-[400vh] relative w-full">
        
        {/* Sticky Viewport */}
        <div className="sticky top-0 h-screen w-full overflow-hidden flex items-center justify-center">
          
          {/* Subtle Warm Atmospheric Glow (Stage 3+) */}
          <div 
            className="absolute inset-0 transition-opacity duration-75 pointer-events-none z-0"
            style={{ 
              opacity: bgGlowOpacity,
              background: 'radial-gradient(ellipse 60% 60% at 50% 50%, rgba(139, 111, 71, 0.15), transparent 70%)'
            }}
          />

          {/* STAGE 1: Universe of Characters */}
          <div 
            className="absolute inset-0 flex items-center justify-center pointer-events-none z-10"
            style={{ opacity: stage1Opacity }}
          >
            <h2 className="font-display text-4xl md:text-6xl lg:text-7xl font-medium tracking-tight text-center max-w-4xl px-4 drop-shadow-2xl">
              Historias sin límites.<br />Personajes vivos.
            </h2>

            {/* Floating Portraits */}
            {floatingImages.map((img, i) => {
              const xDir = parseFloat(img.left) < 50 ? -1 : 1;
              const yDir = parseFloat(img.top) < 50 ? -1 : 1;
              const scale = 1 - interpolate(progress, 0, 0.25) * 0.5; // shrink by 50%
              return (
                <div 
                  key={i}
                  className="absolute w-24 sm:w-32 md:w-40 aspect-[3/4] rounded-card overflow-hidden border border-[#8B6F47]/20 shadow-[0_0_15px_rgba(139,111,71,0.1)] will-change-transform"
                  style={{
                    top: img.top,
                    left: img.left,
                    transform: `translate(-50%, -50%) translate(${xDir * stage1Drift}px, ${yDir * stage1Drift}px) scale(${scale})`,
                  }}
                >
                  <img src={img.src} alt="" className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-[#12100E]/20" />
                </div>
              );
            })}
          </div>

          {/* STAGE 2: The Philosophy */}
          <div 
            className="absolute inset-0 flex items-center justify-center px-4 pointer-events-none z-20"
            style={{ opacity: stage2Opacity, transform: `scale(${0.95 + interpolate(progress, 0.2, 0.4)*0.05})` }}
          >
            <div className="text-center max-w-3xl space-y-6">
              <p className="font-display text-2xl md:text-4xl leading-relaxed text-[#A89F8C]">
                "Los chats convencionales fueron hechos para responder preguntas."
              </p>
              <p className="font-display text-3xl md:text-5xl leading-tight text-[#E8E1D3]">
                "RPHub fue creado para vivir historias."
              </p>
            </div>
          </div>

          {/* STAGE 3: The Atmosphere / Immersion */}
          <div 
            className="absolute inset-0 flex items-center justify-center px-4 pointer-events-none z-30"
            style={{ opacity: stage3Opacity }}
          >
            <div className="relative w-full h-full max-w-5xl">
              <span className="absolute top-[25%] left-[10%] md:left-[20%] font-display text-3xl md:text-6xl text-[#E8E1D3]/80 drop-shadow-lg" style={{ transform: `translateY(${interpolate(progress, 0.4, 0.6)*-50}px)` }}>Drama.</span>
              <span className="absolute top-[35%] right-[10%] md:right-[20%] font-display text-3xl md:text-6xl text-[#E8E1D3]/80 drop-shadow-lg" style={{ transform: `translateY(${interpolate(progress, 0.4, 0.6)*50}px)` }}>Misterio.</span>
              <span className="absolute bottom-[40%] left-[15%] md:left-[30%] font-display text-3xl md:text-6xl text-[#E8E1D3]/80 drop-shadow-lg" style={{ transform: `translateY(${interpolate(progress, 0.4, 0.6)*-30}px)` }}>Romance.</span>
              <span className="absolute bottom-[25%] right-[15%] md:right-[25%] font-display text-3xl md:text-6xl text-[#A6875C] drop-shadow-glow-bronze" style={{ transform: `translateY(${interpolate(progress, 0.4, 0.6)*30}px)` }}>Libertad absoluta.</span>
            </div>
          </div>

          {/* STAGE 4: The Invitation */}
          <div 
            className="absolute inset-0 flex items-center justify-center px-4 pointer-events-none z-40"
            style={{ opacity: stage4Opacity, transform: `scale(${0.95 + interpolate(progress, 0.6, 0.8)*0.05})` }}
          >
            <div className="text-center max-w-4xl flex flex-col items-center">
              <h2 className="font-display text-4xl md:text-6xl leading-tight text-[#E8E1D3] drop-shadow-xl mb-6">
                Tú escribes el primer paso.<br />Ellos recuerdan cada detalle.
              </h2>
              <div className="bg-[#8B6F47]/10 border border-[#8B6F47]/30 px-4 py-2 rounded-[3px] backdrop-blur-md">
                <span className="font-mono text-xs md:text-sm text-[#A6875C] uppercase tracking-widest">
                  [ DEEPSEEK NARRATIVE ENGINE • ZERO RESTRICTIONS ]
                </span>
              </div>
            </div>
          </div>

          {/* STAGE 5: The Call to Action */}
          <div 
            className="absolute inset-0 flex items-center justify-center px-4 pointer-events-none z-50"
            style={{ opacity: stage5Opacity }}
          >
            <div className="text-center flex flex-col items-center pointer-events-auto" style={{ transform: `translateY(${(1 - stage5Opacity) * 40}px)` }}>
              <h2 className="font-display text-5xl md:text-7xl leading-tight text-[#E8E1D3] drop-shadow-2xl mb-10">
                Tu próxima aventura<br />te espera.
              </h2>
              <button 
                onClick={() => openModal('login')}
                className="px-8 py-4 bg-[#8B6F47] text-[#12100E] rounded-full font-body text-lg font-bold hover:bg-[#A6875C] hover:shadow-glow-bronze hover:-translate-y-1 transition-all duration-300"
              >
                Ingresar a RPHub &rarr;
              </button>
              <button 
                onClick={() => openModal('register')}
                className="mt-6 font-body text-sm text-[#A89F8C] hover:text-[#E8E1D3] underline underline-offset-4 transition-colors"
              >
                O crea tu cuenta gratis
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Minimalist Auth Modal */}
      {isAuthModalOpen && (
        <AuthModal 
          mode={authMode} 
          onClose={() => setIsAuthModalOpen(false)} 
          onSwitchMode={(mode) => setAuthMode(mode)} 
        />
      )}

    </div>
  );
}

function AuthModal({ mode, onClose, onSwitchMode }: { mode: 'login'|'register', onClose: ()=>void, onSwitchMode: (mode:'login'|'register')=>void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState(''); // Only for register
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    
    try {
      if (mode === 'login') {
        const response = await client.post('/auth/login', { email, password });
        useAuthStore.getState().setAccessToken(response.data.access_token);
        const userRes = await client.get('/users/me');
        useAuthStore.getState().setUser(userRes.data);
        useAuthStore.getState().setStatus('authenticated');
        navigate('/dashboard');
      } else {
        // Handle Register logic
        await client.post('/auth/register', { email, username, password });
        // Automatically login after register
        const response = await client.post('/auth/login', { email, password });
        useAuthStore.getState().setAccessToken(response.data.access_token);
        const userRes = await client.get('/users/me');
        useAuthStore.getState().setUser(userRes.data);
        useAuthStore.getState().setStatus('authenticated');
        navigate('/dashboard');
      }
    } catch (err: any) {
      setError(mode === 'login' ? 'Credenciales inválidas o error en el servidor.' : 'Error al registrar la cuenta.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[#12100E]/80 backdrop-blur-sm" onClick={onClose} />
      
      <div className="relative w-full max-w-sm bg-[#1C1815] border border-white/10 rounded-card p-8 shadow-2xl animate-in zoom-in-95 duration-200">
        <button onClick={onClose} className="absolute top-4 right-4 text-[#A89F8C] hover:text-[#E8E1D3] transition-colors">
          ✕
        </button>

        <div className="text-center mb-8">
          <h3 className="font-display text-3xl text-[#E8E1D3] mb-2">
            {mode === 'login' ? 'Bienvenido' : 'Únete a RPHub'}
          </h3>
          <p className="font-body text-sm text-[#A89F8C]">
            {mode === 'login' ? 'Inicia sesión para continuar' : 'Crea tu cuenta gratis'}
          </p>
        </div>

        {error && (
          <div className="mb-6 p-3 bg-red-500/10 border border-red-500/20 rounded-[3px] text-center">
            <p className="font-body text-sm text-red-400">{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {mode === 'register' && (
            <div className="space-y-1.5">
              <label className="font-mono text-[11px] uppercase tracking-wide text-[#A89F8C]">Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full bg-[#252019] border border-white/5 rounded-[3px] px-3.5 py-2.5 font-body text-sm text-[#E8E1D3] placeholder:text-[#A89F8C]/40 outline-none transition-all duration-200 focus:border-[#8B6F47] focus:ring-2 focus:ring-[#8B6F47]/25"
                placeholder="Tu alias"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="font-mono text-[11px] uppercase tracking-wide text-[#A89F8C]">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-[#252019] border border-white/5 rounded-[3px] px-3.5 py-2.5 font-body text-sm text-[#E8E1D3] placeholder:text-[#A89F8C]/40 outline-none transition-all duration-200 focus:border-[#8B6F47] focus:ring-2 focus:ring-[#8B6F47]/25"
              placeholder="tu@correo.com"
            />
          </div>
          
          <div className="space-y-1.5">
            <label className="font-mono text-[11px] uppercase tracking-wide text-[#A89F8C]">Contraseña</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-[#252019] border border-white/5 rounded-[3px] px-3.5 py-2.5 font-body text-sm text-[#E8E1D3] placeholder:text-[#A89F8C]/40 outline-none transition-all duration-200 focus:border-[#8B6F47] focus:ring-2 focus:ring-[#8B6F47]/25"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 mt-2 rounded-[3px] font-body text-sm font-semibold bg-[#8B6F47] text-[#12100E] transition-all duration-200 hover:bg-[#A6875C] hover:shadow-glow-bronze active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
          >
            {loading ? 'Procesando...' : (mode === 'login' ? 'Ingresar' : 'Crear Cuenta')}
          </button>
        </form>

        <p className="text-center font-body text-sm text-[#A89F8C] mt-8">
          {mode === 'login' ? '¿No tienes cuenta?' : '¿Ya tienes cuenta?'}{' '}
          <button 
            type="button"
            onClick={() => onSwitchMode(mode === 'login' ? 'register' : 'login')}
            className="text-[#A6875C] hover:text-[#E8E1D3] underline underline-offset-4 transition-colors"
          >
            {mode === 'login' ? 'Regístrate' : 'Inicia Sesión'}
          </button>
        </p>
      </div>
    </div>
  );
}
