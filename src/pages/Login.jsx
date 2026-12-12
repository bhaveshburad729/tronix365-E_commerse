import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { User, Lock, Mail, ShieldCheck, Eye, EyeOff, ArrowLeft, RefreshCw, UserPlus, AlertCircle } from 'lucide-react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import client from '../api/client';
import logo from '../assets/logo.webp';
import { useAuth } from '../context/AuthContext';
import { GoogleLogin } from '@react-oauth/google';

const Login = () => {
    const [isAdmin, setIsAdmin] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    // OTP Flow State variables
    const [otpStep, setOtpStep] = useState(1); // 1: Email & Password, 2: 6-digit OTP
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [otp, setOtp] = useState(['', '', '', '', '', '']);
    const [countdown, setCountdown] = useState(120);
    const [resendCountdown, setResendCountdown] = useState(30);
    const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [accountNotFound, setAccountNotFound] = useState(false);
    const [oauthNotice, setOauthNotice] = useState(false);

    const navigate = useNavigate();
    const location = useLocation();
    const { login, loginWithGoogle, loginWithOTPResponse } = useAuth();

    const searchParams = new URLSearchParams(location.search);
    const redirectUrl = searchParams.get('redirect') || location.state?.from || '/';

    // OTP 2-Minute Expiration Countdown Timer
    useEffect(() => {
        let timer;
        if (otpStep === 2 && countdown > 0) {
            timer = setInterval(() => {
                setCountdown((prev) => prev - 1);
            }, 1000);
        }
        return () => clearInterval(timer);
    }, [otpStep, countdown]);

    // OTP 30-Second Resend Countdown Timer
    useEffect(() => {
        let timer;
        if (otpStep === 2 && resendCountdown > 0) {
            timer = setInterval(() => {
                setResendCountdown((prev) => prev - 1);
            }, 1000);
        }
        return () => clearInterval(timer);
    }, [otpStep, resendCountdown]);

    const formatTime = (seconds) => {
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        return `${m}:${s < 10 ? '0' : ''}${s}`;
    };

    const handleGoogleSuccess = async (credentialResponse) => {
        const result = await loginWithGoogle(credentialResponse.credential);
        if (result.success) {
            toast.success('Google Login successful!');
            navigate(redirectUrl);
        } else {
            toast.error(result.message || 'Google Login failed');
        }
    };

    const handleLoginSubmit = async (e) => {
        e.preventDefault();
        if (!email || !password) {
            toast.error("Please enter both email and password.");
            return;
        }

        setIsSubmitting(true);
        setAccountNotFound(false);
        setOauthNotice(false);

        try {
            const result = await login(email, password, isAdmin);
            if (result.success) {
                if (result.otpRequired) {
                    toast.success('Credentials verified. OTP sent to your email!');
                    setOtpStep(2);
                    setCountdown(120);
                    setResendCountdown(30);
                    setOtp(['', '', '', '', '', '']);
                    // Focus first OTP input box after render
                    setTimeout(() => {
                        const firstInput = document.getElementById('otp-0');
                        if (firstInput) firstInput.focus();
                    }, 100);
                } else {
                    toast.success('Login successful!');
                    const storedUserStr = localStorage.getItem('tronix_user');
                    let role = 'user';
                    if (storedUserStr) {
                        try {
                            const storedUser = JSON.parse(storedUserStr);
                            role = storedUser?.role;
                        } catch (e) {
                            console.error('Error parsing stored user', e);
                        }
                    }
                    if (role === 'admin' || isAdmin) {
                        navigate('/admin');
                    } else {
                        navigate(redirectUrl);
                    }
                }
            } else {
                if (result.statusCode === 404 || result.message?.toLowerCase().includes("no account found")) {
                    setAccountNotFound(true);
                    toast.error("No account found with this email. Please sign up.");
                } else if (result.statusCode === 400 && result.message?.toLowerCase().includes("google")) {
                    setOauthNotice(true);
                    toast.error(result.message);
                } else {
                    toast.error(result.message || 'Login failed.');
                }
            }
        } catch (error) {
            console.error('Unexpected login error:', error);
            toast.error('An unexpected error occurred during login.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleResendOTP = async () => {
        if (resendCountdown > 0) return;
        setIsSubmitting(true);
        try {
            await client.post('/auth/resend-otp', { email });
            toast.success("A new OTP has been sent to your email.");
            setCountdown(120);
            setResendCountdown(30);
            setOtp(['', '', '', '', '', '']);
            setTimeout(() => {
                const firstInput = document.getElementById('otp-0');
                if (firstInput) firstInput.focus();
            }, 100);
        } catch (error) {
            console.error("Error resending OTP:", error);
            toast.error(error.response?.data?.detail || "Failed to resend OTP.");
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleVerifyOTP = async (e) => {
        e.preventDefault();
        const otpString = otp.join("");
        if (otpString.length < 6) {
            toast.error("Please enter the full 6-digit OTP.");
            return;
        }
        if (countdown === 0) {
            toast.error("OTP has expired. Please request a new one.");
            return;
        }

        setIsVerifyingOtp(true);
        try {
            const response = await client.post('/auth/verify-otp', { email, otp: otpString });
            loginWithOTPResponse(response.data);
            toast.toast = toast.success("Successfully logged in!");
            
            // Check redirect role
            const role = response.data?.role;
            if (role === 'admin') {
                navigate('/admin');
            } else {
                navigate(redirectUrl);
            }
        } catch (error) {
            console.error("Error verifying OTP:", error);
            toast.error(error.response?.data?.detail || "Invalid OTP. Please try again.");
        } finally {
            setIsVerifyingOtp(false);
        }
    };

    const handleOtpChange = (element, index) => {
        if (isNaN(element.value)) return false;

        const newOtp = [...otp];
        newOtp[index] = element.value;
        setOtp(newOtp);

        // Auto focus next input box
        if (element.value !== "" && index < 5) {
            const nextInput = document.getElementById(`otp-${index + 1}`);
            if (nextInput) nextInput.focus();
        }
    };

    const handleOtpKeyDown = (e, index) => {
        if (e.key === "Backspace" && otp[index] === "" && index > 0) {
            const prevInput = document.getElementById(`otp-${index - 1}`);
            if (prevInput) {
                prevInput.focus();
                const newOtp = [...otp];
                newOtp[index - 1] = "";
                setOtp(newOtp);
            }
        }
    };

    return (
        <div className="min-h-screen lg:h-screen lg:overflow-hidden grid grid-cols-1 lg:grid-cols-2 bg-paper text-ink">
            {/* LEFT COLUMN: OBSIDIAN BRAND PANEL */}
            <div className="hidden lg:flex flex-col justify-between p-10 lg:p-14 bg-obsidian text-white border-r border-hairline-dark lg:h-full">
                <Link to="/" className="inline-flex items-center gap-2.5 w-fit">
                    <img src={logo} alt="Tronix365 Logo" width="36" height="36" loading="lazy" decoding="async" className="w-9 h-9 object-contain" />
                    <span className="font-display font-bold text-xl text-white tracking-[-0.02em]">
                        Tronix<span className="text-slate-400 font-medium">365</span>
                    </span>
                </Link>

                <div className="my-auto max-w-md space-y-8">
                    <div>
                        <h2 className="text-3xl xl:text-4xl font-display font-bold text-white leading-tight tracking-[-0.025em]">
                            Hardware procurement, order tracking, and B2B sourcing.
                        </h2>
                        <p className="text-slate-400 mt-4 text-sm leading-relaxed">
                            Sign in to manage saved delivery addresses, download GST tax invoices, and track live dispatches from Pune.
                        </p>
                    </div>

                    <div className="border-t border-hairline-dark">
                        {[
                            { code: '01', title: 'Live Order & Dispatch Tracking', desc: 'Monitor PayU payments, BlueDart tracking, and GST invoices.' },
                            { code: '02', title: '1-Click Address Book', desc: 'Save multiple lab, office, and B2B billing addresses.' },
                            { code: '03', title: 'Tower Orders (B2B)', desc: 'Request factory quotations and track custom bulk indents.' },
                        ].map((feat) => (
                            <div key={feat.code} className="py-4 border-b border-hairline-dark flex items-baseline gap-4">
                                <span className="font-mono text-xs text-slate-500 shrink-0">{feat.code}</span>
                                <div>
                                    <h3 className="font-display font-medium text-white text-sm">{feat.title}</h3>
                                    <p className="text-xs text-slate-400 mt-0.5">{feat.desc}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="text-xs text-slate-500">
                    © {new Date().getFullYear()} Tronix365. All rights reserved.
                </div>
            </div>

            {/* RIGHT COLUMN: AUTH FORM */}
            <div className="flex flex-col justify-center items-center px-4 sm:px-6 py-8 bg-paper overflow-y-auto w-full lg:h-full">
                <div className="w-full max-w-md bg-stage border border-hairline rounded-xl p-6 sm:p-8">
                    <div className="mb-6">
                        <Link to="/" className="inline-flex items-center gap-2 mb-5 lg:hidden">
                            <img src={logo} alt="Tronix365 Logo" width="32" height="32" className="w-8 h-8 object-contain" />
                            <span className="font-display font-bold text-lg text-ink">Tronix365</span>
                        </Link>
                        <h1 className="text-2xl font-display font-bold text-ink tracking-[-0.02em]">
                            {otpStep === 2 ? 'Verify OTP' : 'Sign in to Tronix365'}
                        </h1>
                        <p className="text-ink-muted text-sm mt-1">
                            {otpStep === 2 ? 'Enter the 6-digit code sent to your email' : 'Access your orders, addresses, and saved components'}
                        </p>
                    </div>

                    {/* Toggle User / Admin */}
                    {otpStep === 1 && (
                        <div className="grid grid-cols-2 bg-paper border border-hairline rounded-lg p-1 mb-6">
                            <button
                                type="button"
                                onClick={() => setIsAdmin(false)}
                                className={`flex items-center justify-center gap-2 py-2 text-xs sm:text-sm font-medium transition-colors rounded-md cursor-pointer ${
                                    !isAdmin ? 'bg-stage text-ink border border-hairline shadow-xs' : 'text-ink-muted hover:text-ink'
                                }`}
                            >
                                <User size={15} /> Customer
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsAdmin(true)}
                                className={`flex items-center justify-center gap-2 py-2 text-xs sm:text-sm font-medium transition-colors rounded-md cursor-pointer ${
                                    isAdmin ? 'bg-obsidian text-white' : 'text-ink-muted hover:text-ink'
                                }`}
                            >
                                <ShieldCheck size={15} /> Admin
                            </button>
                        </div>
                    )}

                    {otpStep === 2 ? (
                        <form onSubmit={handleVerifyOTP} className="space-y-5">
                            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 text-center">
                                If you don&apos;t see the code, please check your <strong>Spam / Junk</strong> folder.
                            </div>

                            <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <label className="text-xs font-medium text-ink">6-Digit OTP</label>
                                    <button
                                        type="button"
                                        onClick={() => setOtpStep(1)}
                                        className="text-xs text-brand hover:underline flex items-center gap-1 cursor-pointer"
                                    >
                                        <ArrowLeft size={12} /> {email}
                                    </button>
                                </div>

                                <div className="flex justify-between gap-1.5 sm:gap-2">
                                    {otp.map((data, index) => (
                                        <input
                                            key={index}
                                            id={`otp-${index}`}
                                            type="text"
                                            maxLength="1"
                                            value={data}
                                            onChange={(e) => handleOtpChange(e.target, index)}
                                            onKeyDown={(e) => handleOtpKeyDown(e, index)}
                                            className="w-10 h-12 sm:w-12 sm:h-12 text-center font-mono text-lg font-bold bg-paper border border-hairline rounded-lg text-ink focus:outline-none focus:border-brand focus:bg-stage transition-colors"
                                        />
                                    ))}
                                </div>

                                <div className="flex items-center justify-between text-xs text-ink-muted">
                                    <span>Expires in: <strong className={`font-mono ${countdown < 30 ? 'text-red-600' : 'text-ink'}`}>{formatTime(countdown)}</strong></span>
                                    {countdown === 0 && <span className="text-red-600 font-semibold">OTP Expired</span>}
                                </div>
                            </div>

                            <div className="space-y-2.5">
                                <button
                                    type="submit"
                                    disabled={isVerifyingOtp || countdown === 0}
                                    className="w-full min-h-[44px] bg-brand hover:bg-brand-hover text-white font-semibold py-2.5 rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-2 text-sm cursor-pointer"
                                >
                                    {isVerifyingOtp ? (
                                        <>
                                            <RefreshCw className="animate-spin" size={16} /> Verifying...
                                        </>
                                    ) : (
                                        'Verify & Login'
                                    )}
                                </button>

                                <button
                                    type="button"
                                    disabled={resendCountdown > 0 || isSubmitting}
                                    onClick={handleResendOTP}
                                    className="w-full min-h-[44px] bg-paper border border-hairline text-ink font-medium py-2.5 rounded-lg transition-colors hover:border-ink/40 disabled:opacity-50 text-sm flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    {isSubmitting ? (
                                        <>
                                            <RefreshCw className="animate-spin" size={15} /> Resending...
                                        </>
                                    ) : resendCountdown > 0 ? (
                                        `Resend OTP in ${resendCountdown}s`
                                    ) : (
                                        'Resend OTP'
                                    )}
                                </button>
                            </div>
                        </form>
                    ) : (
                        <form onSubmit={handleLoginSubmit} className="space-y-4">
                            <div>
                                <label htmlFor="login-email" className="block text-xs font-medium text-ink mb-1.5">Email Address</label>
                                <div className="relative">
                                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" size={16} />
                                    <input
                                        id="login-email"
                                        type="email"
                                        value={email}
                                        onChange={(e) => {
                                            setEmail(e.target.value);
                                            if (accountNotFound) setAccountNotFound(false);
                                            if (oauthNotice) setOauthNotice(false);
                                        }}
                                        placeholder="name@example.com"
                                        required
                                        className="w-full min-h-[44px] bg-paper border border-hairline rounded-lg px-3.5 pl-10 py-2.5 text-ink focus:outline-none focus:border-brand focus:bg-stage transition-colors placeholder:text-ink-muted text-sm"
                                    />
                                </div>
                            </div>

                            <div>
                                <label htmlFor="login-password" className="block text-xs font-medium text-ink mb-1.5">Password</label>
                                <div className="relative">
                                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" size={16} />
                                    <input
                                        id="login-password"
                                        name="password"
                                        type={showPassword ? 'text' : 'password'}
                                        value={password}
                                        onChange={(e) => {
                                            setPassword(e.target.value);
                                            if (accountNotFound) setAccountNotFound(false);
                                            if (oauthNotice) setOauthNotice(false);
                                        }}
                                        placeholder="••••••••"
                                        required
                                        className="w-full min-h-[44px] bg-paper border border-hairline rounded-lg px-3.5 pl-10 pr-10 py-2.5 text-ink focus:outline-none focus:border-brand focus:bg-stage transition-colors placeholder:text-ink-muted text-sm"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink transition-colors cursor-pointer"
                                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                                    >
                                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                    </button>
                                </div>
                            </div>

                            {accountNotFound && (
                                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg space-y-2 text-left">
                                    <div className="flex items-start gap-2">
                                        <AlertCircle className="text-rose-600 shrink-0 mt-0.5" size={15} />
                                        <div>
                                            <p className="text-xs font-semibold text-rose-900">No account found with this email</p>
                                            <p className="text-[11px] text-rose-800 mt-0.5">
                                                Create a new account with this email to get started.
                                            </p>
                                        </div>
                                    </div>
                                    <Link
                                        to={`/signup?email=${encodeURIComponent(email)}${location.search ? '&' + location.search.replace(/^\?/, '') : ''}`}
                                        className="w-full bg-rose-600 hover:bg-rose-700 text-white font-semibold py-2 px-3 rounded-md text-xs flex items-center justify-center gap-1.5 transition-colors"
                                    >
                                        <UserPlus size={14} /> Create Account with this Email
                                    </Link>
                                </div>
                            )}

                            {oauthNotice && (
                                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-left">
                                    <div className="flex items-start gap-2">
                                        <AlertCircle className="text-amber-700 shrink-0 mt-0.5" size={15} />
                                        <div>
                                            <p className="text-xs font-semibold text-amber-950">Google Sign-In Required</p>
                                            <p className="text-[11px] text-amber-800 mt-0.5">
                                                This account was created with Google. Use the <strong>&ldquo;Continue with Google&rdquo;</strong> button below.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={isSubmitting}
                                className={`w-full min-h-[44px] font-semibold py-2.5 rounded-lg transition-colors flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-60 ${
                                    isAdmin
                                        ? 'bg-obsidian hover:bg-slate-800 text-white'
                                        : 'bg-brand hover:bg-brand-hover text-white'
                                }`}
                            >
                                {isSubmitting ? <RefreshCw className="animate-spin" size={16} /> : (isAdmin ? 'Access Admin Dashboard' : 'Sign In')}
                            </button>

                            {!isAdmin && (
                                <div className="text-center pt-1">
                                    <Link to={`/signup${location.search}`} className="text-xs font-medium text-brand hover:underline">
                                        Don&apos;t have an account? Create one
                                    </Link>
                                </div>
                            )}
                        </form>
                    )}

                    {!isAdmin && otpStep === 1 && (
                        <>
                            <div className="relative my-5">
                                <div className="absolute inset-0 flex items-center">
                                    <div className="w-full border-t border-hairline"></div>
                                </div>
                                <div className="relative flex justify-center text-[10px] uppercase tracking-widest">
                                    <span className="bg-stage px-3 text-ink-muted font-mono font-bold">Or</span>
                                </div>
                            </div>

                            <div className="flex flex-col items-center gap-2">
                                <GoogleLogin
                                    onSuccess={handleGoogleSuccess}
                                    onError={() => toast.error('Google Login Failed')}
                                    theme="outline"
                                    shape="rectangular"
                                    text="continue_with"
                                    width="280"
                                />
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

export default Login;
