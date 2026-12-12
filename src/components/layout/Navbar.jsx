import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Search, ShoppingCart, User, Menu, X, LogOut, Heart } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import logo from '../../assets/logo.webp';
import SearchOverlay from './SearchOverlay';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';

const Navbar = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [isOpen, setIsOpen] = useState(false);
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const { user, logout } = useAuth();
    const { cartCount } = useCart();

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    const isActive = (path) =>
        path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);

    const navLinks = [
        { to: '/shop', label: 'Shop' },
        { to: '/categories', label: 'Categories' },
        { to: '/blogs', label: 'Guides' },
        { to: '/gallery', label: 'Gallery' },
    ];

    return (
        <>
            <SearchOverlay isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />

            <nav
                aria-label="Primary navigation"
                className="fixed top-0 left-0 right-0 z-50 bg-obsidian border-b border-hairline-dark"
            >
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="flex items-center justify-between h-16">
                        {/* Brand Wordmark */}
                        <Link
                            to="/"
                            className="flex-shrink-0 flex items-center gap-2.5 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-md"
                        >
                            <div className="w-8 h-8 flex items-center justify-center">
                                <img
                                    src={logo}
                                    alt="Tronix365 Logo"
                                    width="32"
                                    height="32"
                                    className="w-full h-full object-contain"
                                />
                            </div>
                            <span className="font-display font-bold text-lg tracking-[-0.02em] text-white">
                                Tronix<span className="text-slate-400 font-medium">365</span>
                            </span>
                        </Link>

                        {/* Desktop Links (5 items max) */}
                        <div className="hidden md:flex items-center gap-7">
                            {navLinks.map((link) => (
                                <Link
                                    key={link.to}
                                    to={link.to}
                                    className={`text-sm font-medium transition-colors ${
                                        isActive(link.to)
                                            ? 'text-white'
                                            : 'text-slate-400 hover:text-white'
                                    }`}
                                >
                                    {link.label}
                                </Link>
                            ))}
                            <Link
                                to="/tower-orders"
                                className={`inline-flex items-center gap-2 text-sm font-medium transition-colors ${
                                    isActive('/tower-orders')
                                        ? 'text-white'
                                        : 'text-slate-300 hover:text-white'
                                }`}
                            >
                                <span>Tower Orders</span>
                                <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-obsidian-elevated text-amber-400 border border-hairline-dark">
                                    B2B
                                </span>
                            </Link>
                        </div>

                        {/* Desktop Actions */}
                        <div className="hidden md:flex items-center gap-3">
                            <button
                                type="button"
                                onClick={() => setIsSearchOpen(true)}
                                className="inline-flex items-center gap-2 h-9 px-3 rounded-lg bg-obsidian-elevated border border-hairline-dark text-slate-400 hover:text-white hover:border-slate-600 transition-colors text-xs cursor-pointer"
                                title="Search (Cmd+K)"
                                aria-label="Search products"
                            >
                                <Search size={15} />
                                <span className="hidden lg:inline">Search</span>
                                <kbd className="hidden lg:inline font-mono text-[10px] text-slate-500 border border-hairline-dark px-1 rounded">
                                    ⌘K
                                </kbd>
                            </button>

                            <Link
                                to="/wishlist"
                                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-obsidian-elevated transition-colors"
                                aria-label="Wishlist"
                                title="Wishlist"
                            >
                                <Heart size={18} />
                            </Link>

                            <Link
                                to="/cart"
                                id="navbar-cart-icon"
                                className="relative w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-obsidian-elevated transition-colors"
                                aria-label="Shopping Cart"
                                title="Cart"
                            >
                                <ShoppingCart size={18} />
                                {cartCount > 0 && (
                                    <span className="absolute -top-1 -right-1 bg-brand text-[10px] font-mono font-bold min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center text-white">
                                        {cartCount}
                                    </span>
                                )}
                            </Link>

                            <div className="h-4 w-px bg-hairline-dark mx-1" aria-hidden="true" />

                            {user ? (
                                <div className="flex items-center gap-1.5">
                                    <Link
                                        to={user.role === 'admin' ? '/admin' : '/dashboard'}
                                        className="inline-flex items-center gap-2 h-9 px-3 rounded-lg bg-obsidian-elevated border border-hairline-dark hover:border-slate-600 text-sm text-slate-200 transition-colors"
                                    >
                                        <User size={15} className="text-slate-400" />
                                        <span className="max-w-[120px] truncate">
                                            {user.role === 'admin' ? 'Admin' : (user.full_name || user.name || 'Account')}
                                        </span>
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={handleLogout}
                                        className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-400 hover:bg-obsidian-elevated transition-colors cursor-pointer"
                                        title="Logout"
                                        aria-label="Logout"
                                    >
                                        <LogOut size={16} />
                                    </button>
                                </div>
                            ) : (
                                <div className="flex items-center gap-2">
                                    <Link
                                        to="/login"
                                        className="h-9 px-3 inline-flex items-center text-sm font-medium text-slate-300 hover:text-white transition-colors"
                                    >
                                        Login
                                    </Link>
                                    <Link
                                        to="/signup"
                                        className="h-9 px-4 inline-flex items-center rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-medium transition-colors"
                                    >
                                        Sign Up
                                    </Link>
                                </div>
                            )}
                        </div>

                        {/* Mobile Header Actions */}
                        <div className="flex md:hidden items-center gap-1">
                            <button
                                type="button"
                                onClick={() => setIsSearchOpen(true)}
                                className="w-11 h-11 inline-flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
                                aria-label="Search products"
                            >
                                <Search size={20} />
                            </button>
                            <Link
                                to="/cart"
                                className="relative w-11 h-11 inline-flex items-center justify-center text-slate-300 hover:text-white transition-colors"
                                aria-label="Shopping Cart"
                            >
                                <ShoppingCart size={20} />
                                {cartCount > 0 && (
                                    <span className="absolute top-1.5 right-1.5 bg-brand text-[10px] font-mono font-bold min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center text-white">
                                        {cartCount}
                                    </span>
                                )}
                            </Link>
                            <button
                                type="button"
                                onClick={() => setIsOpen(!isOpen)}
                                className="w-11 h-11 inline-flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
                                aria-label="Toggle navigation menu"
                                aria-expanded={isOpen}
                            >
                                {isOpen ? <X size={22} /> : <Menu size={22} />}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Mobile Menu */}
                <AnimatePresence>
                    {isOpen && (
                        <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.2 }}
                            className="md:hidden bg-obsidian border-t border-hairline-dark overflow-hidden"
                        >
                            <div className="px-4 py-4 space-y-1">
                                <Link to="/" onClick={() => setIsOpen(false)} className="flex items-center min-h-[44px] text-base font-medium text-white border-b border-hairline-dark">
                                    Home
                                </Link>
                                {navLinks.map((link) => (
                                    <Link
                                        key={link.to}
                                        to={link.to}
                                        onClick={() => setIsOpen(false)}
                                        className="flex items-center min-h-[44px] text-base font-medium text-slate-300 border-b border-hairline-dark"
                                    >
                                        {link.label}
                                    </Link>
                                ))}
                                <Link
                                    to="/tower-orders"
                                    onClick={() => setIsOpen(false)}
                                    className="flex items-center justify-between min-h-[44px] text-base font-medium text-slate-200 border-b border-hairline-dark"
                                >
                                    <span>Tower Orders</span>
                                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-obsidian-elevated text-amber-400 border border-hairline-dark">
                                        B2B Sourcing
                                    </span>
                                </Link>
                                <Link
                                    to="/wishlist"
                                    onClick={() => setIsOpen(false)}
                                    className="flex items-center justify-between min-h-[44px] text-base font-medium text-slate-300 border-b border-hairline-dark"
                                >
                                    <span>Wishlist</span>
                                    <Heart size={18} className="text-slate-400" />
                                </Link>

                                <div className="pt-4">
                                    {user ? (
                                        <div className="flex items-center justify-between gap-3">
                                            <Link
                                                to={user.role === 'admin' ? '/admin' : '/dashboard'}
                                                onClick={() => setIsOpen(false)}
                                                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-obsidian-elevated border border-hairline-dark text-white text-sm font-medium px-4"
                                            >
                                                <User size={18} />
                                                <span className="truncate">{user.full_name || user.name || 'Account'}</span>
                                            </Link>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setIsOpen(false);
                                                    handleLogout();
                                                }}
                                                className="min-h-[44px] px-4 inline-flex items-center justify-center rounded-lg border border-hairline-dark text-slate-300 hover:text-red-400 text-sm cursor-pointer"
                                            >
                                                <LogOut size={18} />
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-2 gap-3">
                                            <Link
                                                to="/login"
                                                onClick={() => setIsOpen(false)}
                                                className="min-h-[44px] inline-flex items-center justify-center rounded-lg bg-obsidian-elevated border border-hairline-dark text-white text-sm font-medium"
                                            >
                                                Login
                                            </Link>
                                            <Link
                                                to="/signup"
                                                onClick={() => setIsOpen(false)}
                                                className="min-h-[44px] inline-flex items-center justify-center rounded-lg bg-brand text-white text-sm font-medium"
                                            >
                                                Sign Up
                                            </Link>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </nav>
        </>
    );
};

export default Navbar;
