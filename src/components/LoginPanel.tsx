import React, { useState } from 'react';
import { User as UserIcon, LogIn, Mail, Lock, ArrowLeft, ShieldCheck, Zap, Sparkles, UserPlus, Eye, EyeOff, Loader2 } from 'lucide-react';
import { User, UserRole } from '../types';
import ArcusLogo from './ArcusLogo';
import { auth, db, ensureFirebaseClient } from '../firebase';
import { ensureSupabaseClient } from '../lib/supabaseClient';
import { useTranslation } from '../lib/i18n';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  sendPasswordResetEmail,
  updateProfile,
  signInWithPopup,
  GoogleAuthProvider
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';

interface Props {
  users: User[];
  onLogin: (user: User) => void;
  onRegister: (user: User) => void;
  onUpdateUser: (user: User) => void;
  onBack: () => void;
  initialMode?: 'LOGIN' | 'REGISTER';
}

const SUPER_ADMIN_EMAILS = ['admin@arcus.id', 'poedji.sugianto@gmail.com', 'poedjisugianto@gmail.com', 'arcus.id@gmail.com'];

export default function LoginPanel({ users, onLogin, onRegister, onUpdateUser, onBack, initialMode = 'LOGIN' }: Props) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>(initialMode);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setSuccess('');

    try {
      let activeAuth = auth;
      let activeDb = db;
      if (!activeAuth || !activeDb) {
        const runtimeFb = await ensureFirebaseClient();
        if (runtimeFb) {
          activeAuth = runtimeFb.auth;
          activeDb = runtimeFb.db;
        }
      }

      if (activeAuth && activeDb) {
        if (mode === 'LOGIN') {
          const userCredential = await signInWithEmailAndPassword(activeAuth, email, password);
          const user = userCredential.user;

          if (user) {
            let profileData: any = null;
            try {
              const profileSnap = await getDoc(doc(activeDb, 'profiles', user.uid));
              if (profileSnap.exists()) {
                const rawProfile = profileSnap.data();
                profileData = rawProfile?.data || rawProfile;
              }
            } catch (profileErr) {
              console.warn("Could not fetch profile document from Firestore:", profileErr);
            }

            const cleanEmail = (user.email || '').toLowerCase().trim();
            const isSuper = profileData?.role === 'SUPERADMIN' ||
              profileData?.role === 'superadmin' ||
              SUPER_ADMIN_EMAILS.includes(cleanEmail);

            const loggedInUser: User = {
              id: user.uid,
              email: user.email || '',
              name: profileData?.name || user.displayName || user.email?.split('@')[0] || 'User',
              phone: profileData?.phone || '',
              isOrganizer: true,
              isVerified: user.emailVerified,
              isSuperAdmin: isSuper,
              role: isSuper ? UserRole.SUPERADMIN : ((profileData?.role as UserRole) || UserRole.ORGANIZER)
            };
            onLogin(loggedInUser);
          }
        } else {
          if (password !== confirmPassword) {
            setError('Konfirmasi password tidak cocok.');
            return;
          }

          const userCredential = await createUserWithEmailAndPassword(activeAuth, email, password);
          const user = userCredential.user;

          if (user) {
            await updateProfile(user, { displayName: name });

            const newUser: User = {
              id: user.uid,
              email,
              name,
              phone,
              isOrganizer: true,
              isVerified: false,
              role: UserRole.ORGANIZER
            };

            try {
              await setDoc(doc(activeDb, 'profiles', user.uid), {
                id: user.uid,
                email: newUser.email,
                name: newUser.name,
                role: newUser.role,
                data: newUser,
                updatedAt: new Date().toISOString()
              }, { merge: true });
            } catch (pErr) {
              console.warn("Could not write initial profile document:", pErr);
            }

            onRegister(newUser);
            onLogin(newUser);
          }
        }
        return;
      }

      // Fallback: Supabase Auth when Firebase client is unavailable (e.g. Vercel with Supabase Env Vars)
      const supabase = await ensureSupabaseClient();
      if (!supabase) {
        setError('Database belum dikonfigurasi di hosting ini. Tambahkan Environment Variables (VITE_FIREBASE_* atau VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY) di Vercel lalu Redeploy.');
        return;
      }

      if (mode === 'LOGIN') {
        const { data, error: supaErr } = await supabase.auth.signInWithPassword({ email, password });
        if (supaErr || !data.user) {
          throw new Error(supaErr?.message || 'Email atau password salah.');
        }

        const supaUser = data.user;
        let profileData: any = null;
        try {
          const { data: prof } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', supaUser.id)
            .maybeSingle();
          profileData = prof;
        } catch {
          // ignore if profiles table has not been populated yet
        }

        const cleanEmail = (supaUser.email || email).toLowerCase().trim();
        const isSuper = profileData?.role === 'SUPERADMIN' || SUPER_ADMIN_EMAILS.includes(cleanEmail);
        const loggedInUser: User = {
          id: supaUser.id,
          email: supaUser.email || email,
          name: profileData?.name || supaUser.user_metadata?.name || cleanEmail.split('@')[0] || 'User',
          phone: profileData?.phone || supaUser.user_metadata?.phone || '',
          isOrganizer: true,
          isVerified: Boolean(supaUser.email_confirmed_at),
          isSuperAdmin: isSuper,
          role: isSuper ? UserRole.SUPERADMIN : ((profileData?.role as UserRole) || UserRole.ORGANIZER)
        };
        onLogin(loggedInUser);
      } else {
        if (password !== confirmPassword) {
          setError('Konfirmasi password tidak cocok.');
          return;
        }

        const { data, error: signUpErr } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { name, phone }
          }
        });
        if (signUpErr || !data.user) {
          throw new Error(signUpErr?.message || 'Gagal mendaftar akun baru.');
        }

        const cleanEmail = (data.user.email || email).toLowerCase().trim();
        const isSuper = SUPER_ADMIN_EMAILS.includes(cleanEmail);
        const newUser: User = {
          id: data.user.id,
          email: data.user.email || email,
          name,
          phone,
          isOrganizer: true,
          isVerified: Boolean(data.user.email_confirmed_at),
          isSuperAdmin: isSuper,
          role: isSuper ? UserRole.SUPERADMIN : UserRole.ORGANIZER
        };

        if (data.session) {
          try {
            await supabase.from('profiles').upsert({
              id: newUser.id,
              email: newUser.email,
              name: newUser.name,
              role: newUser.role,
              phone: newUser.phone || null,
              is_verified: Boolean(newUser.isVerified),
              metadata: newUser
            }, { onConflict: 'id' });
          } catch (pErr) {
            console.warn("Supabase profile upsert skipped:", pErr);
          }
          onRegister(newUser);
          onLogin(newUser);
        } else {
          onRegister(newUser);
          setSuccess('Pendaftaran berhasil! Silakan cek kotak masuk atau folder spam email Anda untuk konfirmasi sebelum login.');
          setMode('LOGIN');
        }
      }
    } catch (err: any) {
      console.error("Auth error:", err);
      let msg = err.message || 'Terjadi kesalahan autentikasi.';
      const lowerMsg = msg.toLowerCase();
      if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential' || lowerMsg.includes('invalid login credentials')) {
        msg = 'Email atau Password salah. Silakan coba lagi.';
      } else if (err.code === 'auth/email-already-in-use' || lowerMsg.includes('already registered')) {
        msg = 'Email sudah terdaftar. Silakan login atau gunakan email lain.';
      } else if (err.code === 'auth/operation-not-allowed') {
        msg = 'Metode login ini belum diaktifkan di Firebase Console. Silakan aktifkan Email/Password dan Google di tab Authentication.';
      } else if (lowerMsg.includes('client is offline')) {
        msg = 'Koneksi ke Firebase Database terputus. Pastikan Environment Variables Vercel sudah di-Redeploy.';
      }
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!email) {
      setError('Silakan masukkan email Anda terlebih dahulu.');
      return;
    }
    setError('');
    setSuccess('');
    setIsLoading(true);
    try {
      let activeAuth = auth;
      if (!activeAuth) {
        const runtimeFb = await ensureFirebaseClient();
        activeAuth = runtimeFb?.auth;
      }
      if (activeAuth) {
        await sendPasswordResetEmail(activeAuth, email);
        setSuccess('Instruksi reset password telah dikirim ke email Anda. Silakan cek kotak masuk atau folder spam.');
        return;
      }

      const supabase = await ensureSupabaseClient();
      if (!supabase) {
        setError('Database belum dikonfigurasi di hosting ini.');
        return;
      }
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin
      });
      if (resetErr) throw new Error(resetErr.message);
      setSuccess('Instruksi reset password telah dikirim ke email Anda. Silakan cek kotak masuk atau folder spam.');
    } catch (err: any) {
      setError(err.message || 'Gagal mengirim email reset password.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setIsLoading(true);
    setError('');
    try {
      let activeAuth = auth;
      let activeDb = db;
      if (!activeAuth || !activeDb) {
        const runtimeFb = await ensureFirebaseClient();
        if (runtimeFb) {
          activeAuth = runtimeFb.auth;
          activeDb = runtimeFb.db;
        }
      }

      if (activeAuth) {
        const provider = new GoogleAuthProvider();
        const result = await signInWithPopup(activeAuth, provider);
        const user = result.user;

        let profileData: any = null;
        let exists = false;
        if (activeDb) {
          try {
            const profileSnap = await getDoc(doc(activeDb, 'profiles', user.uid));
            exists = profileSnap.exists();
            if (exists) {
              const rawProfile = profileSnap.data();
              profileData = rawProfile?.data || rawProfile;
            }
          } catch (pErr) {
            console.warn("Google login: could not fetch profile document:", pErr);
          }
        }

        const cleanEmail = (user.email || '').toLowerCase().trim();
        const isSuper = profileData?.role === 'SUPERADMIN' ||
          profileData?.role === 'superadmin' ||
          SUPER_ADMIN_EMAILS.includes(cleanEmail);

        const loggedInUser: User = {
          id: user.uid,
          email: user.email || '',
          name: profileData?.name || user.displayName || user.email?.split('@')[0] || 'User',
          phone: profileData?.phone || '',
          isOrganizer: true,
          isVerified: user.emailVerified,
          isSuperAdmin: isSuper,
          role: isSuper ? UserRole.SUPERADMIN : ((profileData?.role as UserRole) || UserRole.ORGANIZER)
        };

        if (!exists && activeDb) {
          try {
            await setDoc(doc(activeDb, 'profiles', user.uid), {
              id: user.uid,
              email: loggedInUser.email,
              name: loggedInUser.name,
              role: loggedInUser.role,
              data: loggedInUser,
              updatedAt: new Date().toISOString()
            }, { merge: true });
          } catch (sErr) {
            console.warn("Google login: could not create profile document:", sErr);
          }
        }

        onLogin(loggedInUser);
        return;
      }

      const supabase = await ensureSupabaseClient();
      if (!supabase) {
        setError('Database belum dikonfigurasi di hosting ini. Tambahkan Environment Variables (VITE_FIREBASE_* atau VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY) di Vercel lalu Redeploy.');
        return;
      }
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin }
      });
      if (oauthErr) throw new Error(oauthErr.message);
    } catch (err: any) {
      console.error("Google Auth error:", err);
      let msg = err.message || 'Gagal login dengan Google.';
      if (msg.toLowerCase().includes('client is offline')) {
        msg = 'Koneksi ke Firebase Database terputus. Pastikan Environment Variables di Vercel sudah di-Redeploy.';
      }
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 sm:p-12">
      <div className="max-w-md w-full bg-white rounded-[3rem] shadow-2xl p-8 sm:p-12 border border-slate-100 relative overflow-hidden group">
        <div className="absolute top-0 right-0 w-64 h-64 bg-slate-50 -mr-32 -mt-32 rounded-full group-hover:scale-110 transition-transform" />
        <div className="relative space-y-8">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <ArcusLogo className="w-12 h-12" />
              <div>
                <h2 className="text-xl font-black font-oswald uppercase italic text-slate-900 leading-none">
                  {mode === 'LOGIN' ? t('auth.loginTitle') : t('auth.registerTitle')}
                </h2>
                <p className="text-[8px] font-bold text-slate-700 uppercase tracking-widest mt-1">Tournament OS v1.2.0</p>
              </div>
            </div>
            <button onClick={onBack} className="w-10 h-10 bg-slate-50 rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-900 hover:text-white transition-all">
              <ArrowLeft className="w-5 h-5" />
            </button>
          </div>

          <form className="space-y-5" onSubmit={handleSubmit}>
            {mode === 'REGISTER' && (
              <>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-700 uppercase tracking-widest ml-1">{t('auth.fullName')}</label>
                  <div className="relative">
                    <UserIcon className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-600" />
                    <input 
                      type="text"
                      required
                      value={name}
                      onChange={e => setName(e.target.value)}
                      className="w-full pl-14 pr-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl focus:border-slate-900 focus:bg-white transition-all text-sm font-bold text-slate-900 placeholder:text-slate-600"
                      placeholder="Contoh: Arcus Archery Club"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-700 uppercase tracking-widest ml-1">{t('auth.whatsapp')}</label>
                  <div className="relative">
                    <Zap className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-600" />
                    <input 
                      type="tel"
                      required
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      className="w-full pl-14 pr-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl focus:border-slate-900 focus:bg-white transition-all text-sm font-bold text-slate-900 placeholder:text-slate-600"
                      placeholder="08XXXXXXXXXX"
                    />
                  </div>
                </div>
              </>
            )}
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-700 uppercase tracking-widest ml-1">{t('auth.email')}</label>
              <div className="relative">
                <Mail className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-600" />
                <input 
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full pl-14 pr-6 py-4 bg-slate-50 border-2 border-transparent rounded-2xl focus:border-slate-900 focus:bg-white transition-all text-sm font-bold text-slate-900 placeholder:text-slate-600"
                  placeholder="admin@arcus.id"
                />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between ml-1">
                <label className="text-[10px] font-black text-slate-700 uppercase tracking-widest">{t('auth.password')}</label>
                {mode === 'LOGIN' && (
                  <button 
                    type="button"
                    onClick={handleResetPassword}
                    className="text-[10px] font-bold text-slate-700 underline hover:text-arcus-red transition-colors"
                  >
                    {t('auth.forgotPassword')}
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-600" />
                <input 
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  minLength={6}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full pl-14 pr-14 py-4 bg-slate-50 border-2 border-transparent rounded-2xl focus:border-slate-900 focus:bg-white transition-all text-sm font-bold text-slate-900 placeholder:text-slate-600"
                  placeholder="Min 6 char"
                />
                <button 
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-300 hover:text-slate-900 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {mode === 'REGISTER' && (
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-700 uppercase tracking-widest ml-1">{t('auth.confirmPassword')}</label>
                <div className="relative">
                  <Lock className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-600" />
                  <input 
                    type={showPassword ? "text" : "password"}
                    required
                    value={confirmPassword}
                    minLength={6}
                    onChange={e => setConfirmPassword(e.target.value)}
                    className="w-full pl-14 pr-14 py-4 bg-slate-50 border-2 border-transparent rounded-2xl focus:border-slate-900 focus:bg-white transition-all text-sm font-bold text-slate-900 placeholder:text-slate-600"
                    placeholder="Min 6 char"
                  />
                </div>
              </div>
            )}
            
            {error && <p className="text-xs text-arcus-red font-bold uppercase tracking-widest text-center">{error}</p>}
            {success && <p className="text-xs text-green-600 font-bold uppercase tracking-widest text-center bg-green-50 p-3 rounded-xl border border-green-100">{success}</p>}
            
            <button 
              type="submit"
              disabled={isLoading}
              className="w-full py-5 bg-slate-900 text-white rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-slate-800 transition-all shadow-xl shadow-slate-200 flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {t('auth.processing')}
                </>
              ) : (
                <>
                  {mode === 'LOGIN' ? t('auth.signIn') : t('auth.signUp')}
                  {mode === 'LOGIN' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                </>
              )}
            </button>

            {mode === 'LOGIN' && (
              <div className="space-y-4">
                <div className="relative flex items-center justify-center">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-100"></div>
                  </div>
                  <span className="relative bg-white px-4 text-[9px] font-black text-slate-600 uppercase tracking-widest">{t('auth.or')}</span>
                </div>

                <button 
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={isLoading}
                  className="w-full py-4 bg-white border-2 border-slate-100 text-slate-900 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-50 transition-all flex items-center justify-center gap-3 active:scale-95 disabled:opacity-50"
                >
                  <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-5 h-5" alt="Google" />
                  {t('auth.google')}
                </button>
              </div>
            )}
          </form>

          <div className="pt-6 border-t border-slate-50 text-center space-y-4">
            <button 
              onClick={() => {
                setMode(mode === 'LOGIN' ? 'REGISTER' : 'LOGIN');
                setError('');
              }}
              className="text-[10px] font-black text-slate-700 uppercase tracking-widest hover:text-arcus-red transition-colors"
            >
              {mode === 'LOGIN' ? t('auth.noAccount') : t('auth.haveAccount')}
            </button>
            {mode === 'LOGIN' && (
              <button 
                onClick={handleResetPassword}
                type="button"
                className="block w-full text-[10px] font-black text-blue-600 uppercase tracking-widest hover:underline"
              >
                {t('auth.forgotPassword')}
              </button>
            )}
            <p className="text-[10px] font-bold text-slate-600 uppercase tracking-widest">ARCUS DIGITAL TOURNAMENT OS</p>
          </div>
        </div>
      </div>
    </div>
  );
}
