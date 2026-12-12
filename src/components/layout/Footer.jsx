import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, Phone, MapPin, ArrowUpRight } from 'lucide-react';
import logo from '../../assets/logo.webp';

const Footer = () => {
    return (
        <footer className="bg-obsidian text-slate-300 border-t border-hairline-dark pt-16 pb-10">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 lg:gap-8 pb-12 border-b border-hairline-dark">
                    {/* Brand & Identity */}
                    <div className="space-y-5">
                        <Link to="/" className="inline-flex items-center gap-2.5">
                            <img
                                src={logo}
                                alt="Tronix365 Logo"
                                width="36"
                                height="36"
                                loading="lazy"
                                decoding="async"
                                className="w-9 h-9 object-contain"
                            />
                            <span className="font-display font-bold text-xl tracking-[-0.02em] text-white">
                                Tronix<span className="text-slate-400 font-medium">365</span>
                            </span>
                        </Link>
                        <p className="text-sm text-slate-400 leading-relaxed max-w-xs">
                            Electronic components, development boards, sensors, and B2B hardware sourcing across India since 2017.
                        </p>
                        <div className="flex items-center gap-3 pt-1">
                            <a
                                href="https://www.instagram.com/tronix365?utm_source=qr&igsh=MXBpODJkcWc3d3Vveg=="
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Tronix365 on Instagram"
                                className="w-10 h-10 rounded-lg bg-obsidian-elevated border border-hairline-dark flex items-center justify-center text-slate-400 hover:text-white hover:border-slate-600 transition-colors"
                            >
                                <svg className="w-4 h-4" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                    <path fill="currentColor" fillRule="evenodd" d="M3 8a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8Zm5-3a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8a3 3 0 0 0-3-3H8Zm7.597 2.214a1 1 0 0 1 1-1h.01a1 1 0 1 1 0 2h-.01a1 1 0 0 1-1-1ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm-5 3a5 5 0 1 1 10 0 5 5 0 0 1-10 0Z" clipRule="evenodd" />
                                </svg>
                            </a>
                            <a
                                href="https://wa.me/8830153805"
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Tronix365 on WhatsApp"
                                className="w-10 h-10 rounded-lg bg-obsidian-elevated border border-hairline-dark flex items-center justify-center text-slate-400 hover:text-white hover:border-slate-600 transition-colors"
                            >
                                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                    <path fillRule="evenodd" d="M12 2C6.48 2 2 6.48 2 12c0 1.82.48 3.53 1.31 5.02L2 22l5.12-1.31C8.58 21.48 10.24 22 12 22c5.52 0 10-4.48 10-10S17.52 2 12 2zm0 18c-1.55 0-3.02-.42-4.31-1.16l-.31-.18-3.21.82.86-3.13-.19-.32C4.34 14.88 3.96 13.47 3.96 12c0-4.41 3.59-8 8-8s8 3.59 8 8-3.59 8-8 8zm4.53-6.04c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.12-.14.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.87.85-.87 2.07 0 1.22.89 2.39 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.07-.11-.23-.18-.48-.3z" clipRule="evenodd" />
                                </svg>
                            </a>
                            <a
                                href="https://www.linkedin.com/company/tronix365/"
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Tronix365 on LinkedIn"
                                className="w-10 h-10 rounded-lg bg-obsidian-elevated border border-hairline-dark flex items-center justify-center text-slate-400 hover:text-white hover:border-slate-600 transition-colors"
                            >
                                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                    <path fillRule="evenodd" d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z" clipRule="evenodd" />
                                </svg>
                            </a>
                        </div>
                    </div>

                    {/* Explore */}
                    <div>
                        <h3 className="font-display font-semibold text-sm text-white mb-4">
                            Storefront
                        </h3>
                        <ul className="space-y-2.5 text-sm">
                            <li><Link to="/shop" className="text-slate-400 hover:text-white transition-colors">Shop Components</Link></li>
                            <li><Link to="/categories" className="text-slate-400 hover:text-white transition-colors">Categories</Link></li>
                            <li><Link to="/tower-orders" className="text-slate-300 hover:text-white transition-colors">Tower Orders (B2B)</Link></li>
                            <li><Link to="/blogs" className="text-slate-400 hover:text-white transition-colors">Guides & Blogs</Link></li>
                            <li><Link to="/gallery" className="text-slate-400 hover:text-white transition-colors">Community Gallery</Link></li>
                            <li><Link to="/about" className="text-slate-400 hover:text-white transition-colors">About Us</Link></li>
                            <li><Link to="/contact" className="text-slate-400 hover:text-white transition-colors">Contact</Link></li>
                        </ul>
                    </div>

                    {/* Direct Contact */}
                    <div>
                        <h3 className="font-display font-semibold text-sm text-white mb-4">
                            Contact
                        </h3>
                        <ul className="space-y-4 text-sm">
                            <li>
                                <a href="mailto:shubham.tronix365@gmail.com" className="flex items-start gap-3 text-slate-400 hover:text-white transition-colors">
                                    <Mail size={16} className="text-slate-500 mt-0.5 shrink-0" />
                                    <span>shubham.tronix365@gmail.com</span>
                                </a>
                            </li>
                            <li>
                                <a href="tel:+918830153805" className="flex items-start gap-3 text-slate-400 hover:text-white transition-colors font-mono text-xs">
                                    <Phone size={16} className="text-slate-500 mt-0.5 shrink-0" />
                                    <span>+91 88301 53805</span>
                                </a>
                            </li>
                        </ul>
                    </div>

                    {/* Headquarters */}
                    <div>
                        <h3 className="font-display font-semibold text-sm text-white mb-4">
                            Headquarters
                        </h3>
                        <div className="space-y-4 text-sm">
                            <a
                                href="https://maps.app.goo.gl/V65P7a6YWds7MqNN6"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-start gap-2.5 text-slate-400 hover:text-white transition-colors group"
                            >
                                <MapPin size={16} className="text-slate-500 mt-0.5 shrink-0" />
                                <span>
                                    Near Datta Mandir, Sinhgad College Campus, Vadgaon Budruk, Pune, Maharashtra 411041
                                    <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-slate-300 group-hover:text-white">
                                        Google Maps <ArrowUpRight size={13} />
                                    </span>
                                </span>
                            </a>
                            <div className="pt-3 border-t border-hairline-dark">
                                <p className="text-xs text-slate-500">Founder & CEO</p>
                                <p className="text-sm font-medium text-white mt-0.5">Mangesh Sanjay Adsule</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Bottom Bar */}
                <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
                    <p>&copy; {new Date().getFullYear()} Tronix365. All rights reserved.</p>
                    <div className="flex flex-wrap items-center gap-6">
                        <Link to="/privacy" className="hover:text-slate-300 transition-colors">Privacy Policy</Link>
                        <Link to="/terms" className="hover:text-slate-300 transition-colors">Terms of Service</Link>
                        <Link to="/return-refund" className="hover:text-slate-300 transition-colors">Return & Refund Policy</Link>
                    </div>
                </div>
            </div>
        </footer>
    );
};

export default Footer;
