import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Mail, Lock, User, Phone, ArrowLeft, RefreshCw, Loader, Eye, EyeOff } from 'lucide-react';
import { motion } from 'framer-motion';
import client from '../api/client';
import logo from '../assets/logo.webp';
import { useAuth } from '../context/AuthContext';
import { GoogleLogin } from '@react-oauth/google';
import { toast } from 'react-hot-toast';

const Signup = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { signup, loginWithGoogle, loginWithOTPResponse } = useAuth();

    const searchParams = new URLSearchParams(location.search);
    const prefilledEmail = searchParams.get('email') || '';
    const redirectUrl = searchParams.get('redirect') || location.state?.from || '/';

    const [formData, setFormData] = useState({
        full_name: '',
        email: prefilledEmail,
        phone: '',
        password: '',
        confirmPassword: ''
    });
    
    // OTP Flow State variables
    const [otpStep, setOtpStep] = useState(1); // 1: Signup form, 2: OTP verification
    const [otp, setOtp] = useState(['', '', '', '', '', '']);
    const [countdown, setCountdown] = useState(120);
    const [resendCountdown, setResendCountdown] = useState(30);
    const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
    const [loading, setLoading] = useState(false);
    const [signupSession, setSignupSession] = useState(null);

    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    useEffect(() => {
        const queryEmail = searchParams.get('email');
        if (queryEmail && !formData.email) {
            setFormData(prev => ({ ...prev, email: queryEmail }));
        }
    }, [location.search]);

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

    const handleChange = (e) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
    };

    const handleGoogleSuccess = async (credentialResponse) => {
        setLoading(true);
        const result = await loginWithGoogle(credentialResponse.credential);
        setLoading(false);
        if (result.success) {
            toast.success('Signed up with Google successfully!');
            navigate(redirectUrl);
        } else {
            toast.error(result.message || 'Google signup failed');
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        const phoneDigits = formData.phone.replace(/\D/g, '');
        if (phoneDigits.length < 10) {
            toast.error("Please enter a valid 10-digit mobile number");
            return;
        }

        if (formData.password !== formData.confirmPassword) {
            toast.error("Passwords do not match");
            return;
        }

        setLoading(true);

        try {
            const result = await signup({
                email: formData.email,
                password: formData.password,
                full_name: formData.full_name,
                phone: formData.phone.trim()
            });

            if (result.success) {
                if (result.data?.status === 'otp_required') {
                    toast.success('Verification OTP sent to your email!');
                    setOtpStep(2);
                    setSignupSession(result.data?.signup_session);
                    setCountdown(120);
                    setResendCountdown(30);
                    setOtp(['', '', '', '', '', '']);
                    // Focus first OTP input box after render
                    setTimeout(() => {
                        const firstInput = document.getElementById('otp-0');
                        if (firstInput) firstInput.focus();
                    }, 100);
                } else {
                    toast.success('Signup successful!');
                    navigate('/login');
                }
            } else {
                toast.error(`Signup failed: ${result.message}`);
            }
        } catch (err) {
            console.error("Signup Error:", err);
            toast.error('Signup failed. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleResendOTP = async () => {
        if (resendCountdown > 0) return;
        setLoading(true);
        try {
            await client.post('/auth/resend-otp', { email: formData.email });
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
            setLoading(false);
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
            const response = await client.post('/auth/verify-otp', { 
                email: formData.email, 
                otp: otpString,
                signup_session: signupSession
            });
            loginWithOTPResponse(response.data);
            toast.success("Account successfully created and verified!");
            navigate(redirectUrl);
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
            {/* LEFT COLUMN: AUTH FORM */}
            <div className="flex flex-col justify-center items-center px-4 sm:px-6 py-8 bg-paper overflow-y-auto w-full lg:h-full">
                <div className="w-full max-w-md bg-stage border border-hairline rounded-xl p-6 sm:p-8">
                    <div className="mb-6">
                        <Link to="/" className="inline-flex items-center gap-2 mb-5 lg:hidden">
                            <img src={logo} alt="Tronix365 Logo" width="32" height="32" className="w-8 h-8 object-contain" />
                            <span className="font-display font-bold text-lg text-ink">Tronix365</span>
                        </Link>
                        <h1 className="text-2xl font-display font-bold text-ink tracking-[-0.02em]">
                            {otpStep === 2 ? 'Verify Email' : 'Create Account'}
                        </h1>
                        <p className="text-ink-muted text-sm mt-1">
                            {otpStep === 2 ? 'Enter the 6-digit code to activate your account' : 'Register to save addresses, track orders, and request B2B quotes'}
                        </p>
                    </div>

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
                                        <ArrowLeft size={12} /> {formData.email}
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
                                        'Verify & Complete Signup'
                                    )}
                                </button>

                                <button
                                    type="button"
                                    disabled={resendCountdown > 0 || loading}
                                    onClick={handleResendOTP}
                                    className="w-full min-h-[44px] bg-paper border border-hairline text-ink font-medium py-2.5 rounded-lg transition-colors hover:border-ink/40 disabled:opacity-50 text-sm flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    {loading ? (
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
                        <form className="space-y-3.5" onSubmit={handleSubmit}>
                            <div className="space-y-3">
                                <div className="relative">
                                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" size={16} />
                                    <input
                                        name="full_name"
                                        type="text"
                                        required
                                        className="block w-full min-h-[44px] pl-10 pr-3 py-2.5 bg-paper border border-hairline rounded-lg text-ink placeholder:text-ink-muted focus:outline-none focus:border-brand focus:bg-stage transition-colors text-sm"
                                        placeholder="Full Name"
                                        value={formData.full_name}
                                        onChange={handleChange}
                                    />
                                </div>

                                <div className="relative">
                                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" size={16} />
                                    <input
                                        name="email"
                                        type="email"
                                        required
                                        className="block w-full min-h-[44px] pl-10 pr-3 py-2.5 bg-paper border border-hairline rounded-lg text-ink placeholder:text-ink-muted focus:outline-none focus:border-brand focus:bg-stage transition-colors text-sm"
                                        placeholder="Email address"
                                        value={formData.email}
                                        onChange={handleChange}
                                    />
                                </div>

                                <div className="relative">
                                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" size={16} />
                                    <input
                                        name="phone"
                                        type="tel"
                                        inputMode="numeric"
                                        required
                                        maxLength={15}
                                        className="block w-full min-h-[44px] pl-10 pr-3 py-2.5 bg-paper border border-hairline rounded-lg text-ink font-mono placeholder:text-ink-muted placeholder:font-sans focus:outline-none focus:border-brand focus:bg-stage transition-colors text-sm"
                                        placeholder="Mobile Number (e.g. 9876543210)"
                                        value={formData.phone}
                                        onChange={handleChange}
                                    />
                                </div>

                                <div className="relative">
                                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" size={16} />
                                    <input
                                        name="password"
                                        type={showPassword ? 'text' : 'password'}
                                        required
                                        className="block w-full min-h-[44px] pl-10 pr-10 py-2.5 bg-paper border border-hairline rounded-lg text-ink placeholder:text-ink-muted focus:outline-none focus:border-brand focus:bg-stage transition-colors text-sm"
                                        placeholder="Password"
                                        value={formData.password}
                                        onChange={handleChange}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-ink-muted hover:text-ink transition-colors cursor-pointer"
                                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                                    >
                                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                    </button>
                                </div>

                                <div className="relative">
                                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" size={16} />
                                    <input
                                        name="confirmPassword"
                                        type={showConfirmPassword ? 'text' : 'password'}
                                        required
                                        className="block w-full min-h-[44px] pl-10 pr-10 py-2.5 bg-paper border border-hairline rounded-lg text-ink placeholder:text-ink-muted focus:outline-none focus:border-brand focus:bg-stage transition-colors text-sm"
                                        placeholder="Confirm Password"
                                        value={formData.confirmPassword}
                                        onChange={handleChange}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-ink-muted hover:text-ink transition-colors cursor-pointer"
                                        aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                                    >
                                        {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                    </button>
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full min-h-[44px] flex items-center justify-center py-2.5 px-4 rounded-lg text-sm font-semibold text-white bg-brand hover:bg-brand-hover transition-colors disabled:opacity-50 cursor-pointer"
                            >
                                {loading ? <RefreshCw className="animate-spin" size={16} /> : 'Create Account'}
                            </button>

                            <div className="relative my-4">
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
                                    onError={() => toast.error('Google Sign Up Failed')}
                                    theme="outline"
                                    shape="rectangular"
                                    text="signup_with"
                                    width="280"
                                />
                            </div>

                            <div className="text-center pt-1">
                                <Link to={`/login${location.search}`} className="text-xs font-medium text-brand hover:underline">
                                    Already have an account? Sign in
                                </Link>
                            </div>
                        </form>
                    )}
                </div>
            </div>

            {/* RIGHT COLUMN: OBSIDIAN BRAND PANEL */}
            <div className="hidden lg:flex flex-col justify-between p-10 lg:p-14 bg-obsidian text-white border-l border-hairline-dark lg:h-full">
                <Link to="/" className="inline-flex items-center gap-2.5 w-fit">
                    <img src={logo} alt="Tronix365 Logo" width="36" height="36" loading="lazy" decoding="async" className="w-9 h-9 object-contain" />
                    <span className="font-display font-bold text-xl text-white tracking-[-0.02em]">
                        Tronix<span className="text-slate-400 font-medium">365</span>
                    </span>
                </Link>

                <div className="my-auto max-w-md space-y-8">
                    <div>
                        <h2 className="text-3xl xl:text-4xl font-display font-bold text-white leading-tight tracking-[-0.025em]">
                            Start building with verified hardware.
                        </h2>
                        <p className="text-slate-400 mt-4 text-sm leading-relaxed">
                            Create an account for saved component wishlists, fast checkout, GST tax invoices, and direct factory sourcing.
                        </p>
                    </div>

                    <div className="border-t border-hairline-dark">
                        {[
                            { code: '01', title: 'Synced Cart & Wishlist', desc: 'Keep your BOM and component lists synced across devices.' },
                            { code: '02', title: 'Encrypted PayU Checkout', desc: 'Pay securely via UPI, Cards, or NetBanking with instant confirmation.' },
                            { code: '03', title: 'GST & B2B Ready', desc: 'Save GSTIN details once for automated tax invoicing.' },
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
        </div>
    );
};

export default Signup;
