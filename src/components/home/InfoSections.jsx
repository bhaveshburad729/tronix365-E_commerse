import React, { useState } from 'react';
import { MapPin, Mail, Phone, Send, Loader2, ArrowUpRight } from 'lucide-react';
import toast from 'react-hot-toast';
import client from '../../api/client';

const engineeringStandards = [
    {
        code: '01',
        title: 'Verified Component Sourcing',
        desc: 'Boards, sensors, and ICs sourced directly from trusted manufacturers for repeatable bench and lab performance.',
    },
    {
        code: '02',
        title: 'Maker & Lab Documentation',
        desc: 'Clear pinouts, technical guides, and community build logs so you spend less time debugging hardware.',
    },
    {
        code: '03',
        title: 'Pan-India & B2B Dispatch',
        desc: 'Fast tracked shipping from Pune for single prototypes, plus on-demand Tower Orders for volume BOMs.',
    },
];

export const AboutSection = () => {
    return (
        <section id="about" className="py-16 md:py-24 bg-stage text-ink border-b border-hairline">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
                    {/* Left: Brand Story */}
                    <div className="lg:col-span-5">
                        <h2 className="font-display font-semibold text-2xl sm:text-4xl tracking-[-0.025em] text-ink leading-tight">
                            Built for engineers, students, and hardware teams since 2017.
                        </h2>
                        <p className="mt-4 text-base text-ink-muted leading-relaxed">
                            Headquartered near Sinhgad College Campus in Pune, Tronix365 supplies genuine microcontrollers, sensors, and custom procurement to makers and R&amp;D labs across India.
                        </p>
                    </div>

                    {/* Right: 3-Row Architectural List */}
                    <div className="lg:col-span-7 border-t border-hairline">
                        {engineeringStandards.map((item) => (
                            <div
                                key={item.code}
                                className="py-6 border-b border-hairline flex flex-col sm:flex-row sm:items-baseline gap-2 sm:gap-6"
                            >
                                <span className="font-mono text-xs text-ink-muted shrink-0">
                                    {item.code}
                                </span>
                                <div>
                                    <h3 className="font-display font-semibold text-base sm:text-lg text-ink">
                                        {item.title}
                                    </h3>
                                    <p className="text-sm text-ink-muted leading-relaxed mt-1.5 max-w-xl">
                                        {item.desc}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
};

export const ContactSection = () => {
    const [formData, setFormData] = useState({ name: '', email: '', subject: '', message: '' });
    const [loading, setLoading] = useState(false);

    const handleChange = (e) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            const payload = {
                name: formData.name,
                email: formData.email,
                message: `Subject: ${formData.subject}\n\n${formData.message}`,
            };

            await client.post('/contact', payload);

            toast.success('Message sent successfully!');
            setFormData({ name: '', email: '', subject: '', message: '' });
        } catch (error) {
            console.error('Contact error:', error);
            const errMsg = error.response?.data?.detail || 'Failed to send message.';
            toast.error(errMsg);
        } finally {
            setLoading(false);
        }
    };

    return (
        <section id="contact" className="py-16 md:py-24 bg-paper text-ink">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
                    {/* Left Column */}
                    <div className="lg:col-span-5 space-y-8">
                        <div>
                            <h2 className="font-display font-semibold text-2xl sm:text-4xl tracking-[-0.025em] text-ink">
                                Talk to our engineering desk.
                            </h2>
                            <p className="mt-3 text-base text-ink-muted leading-relaxed">
                                Need component compatibility advice, a bulk BOM quote, or order support? Send a message or reach our Pune office directly.
                            </p>
                        </div>

                        <div className="space-y-4 pt-6 border-t border-hairline">
                            <a
                                href="https://maps.app.goo.gl/V65P7a6YWds7MqNN6"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-start gap-3.5 group"
                            >
                                <div className="w-10 h-10 rounded-lg bg-stage border border-hairline flex items-center justify-center text-ink shrink-0 group-hover:border-brand/40 transition-colors">
                                    <MapPin size={18} />
                                </div>
                                <div>
                                    <p className="text-xs font-medium text-ink-muted">Headquarters</p>
                                    <p className="text-sm text-ink mt-0.5 leading-relaxed group-hover:text-brand transition-colors">
                                        Near Datta Mandir, Sinhgad College Campus, Vadgaon Budruk, Pune 411041
                                        <ArrowUpRight size={13} className="inline ml-1" />
                                    </p>
                                </div>
                            </a>

                            <a href="mailto:shubham.tronix365@gmail.com" className="flex items-start gap-3.5 group">
                                <div className="w-10 h-10 rounded-lg bg-stage border border-hairline flex items-center justify-center text-ink shrink-0 group-hover:border-brand/40 transition-colors">
                                    <Mail size={18} />
                                </div>
                                <div>
                                    <p className="text-xs font-medium text-ink-muted">Email Support</p>
                                    <p className="text-sm text-ink mt-0.5 group-hover:text-brand transition-colors">
                                        shubham.tronix365@gmail.com
                                    </p>
                                </div>
                            </a>

                            <a href="tel:+918830153805" className="flex items-start gap-3.5 group">
                                <div className="w-10 h-10 rounded-lg bg-stage border border-hairline flex items-center justify-center text-ink shrink-0 group-hover:border-brand/40 transition-colors">
                                    <Phone size={18} />
                                </div>
                                <div>
                                    <p className="text-xs font-medium text-ink-muted">Sales &amp; Inquiries</p>
                                    <p className="font-mono text-sm text-ink mt-0.5 group-hover:text-brand transition-colors">
                                        +91 88301 53805
                                    </p>
                                </div>
                            </a>
                        </div>
                    </div>

                    {/* Right Column: Clean Contact Form */}
                    <div className="lg:col-span-7">
                        <div className="bg-stage border border-hairline rounded-xl p-6 sm:p-8">
                            <form onSubmit={handleSubmit} className="space-y-5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                                    <div>
                                        <label htmlFor="contact-name" className="block text-xs font-medium text-ink mb-1.5">
                                            Your Name
                                        </label>
                                        <input
                                            id="contact-name"
                                            type="text"
                                            name="name"
                                            value={formData.name}
                                            onChange={handleChange}
                                            required
                                            className="w-full min-h-[44px] bg-paper border border-hairline rounded-lg px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:bg-stage outline-none transition-colors"
                                            placeholder="Full name"
                                        />
                                    </div>

                                    <div>
                                        <label htmlFor="contact-email" className="block text-xs font-medium text-ink mb-1.5">
                                            Email Address
                                        </label>
                                        <input
                                            id="contact-email"
                                            type="email"
                                            name="email"
                                            value={formData.email}
                                            onChange={handleChange}
                                            required
                                            className="w-full min-h-[44px] bg-paper border border-hairline rounded-lg px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:bg-stage outline-none transition-colors"
                                            placeholder="you@example.com"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label htmlFor="contact-subject" className="block text-xs font-medium text-ink mb-1.5">
                                        Subject
                                    </label>
                                    <input
                                        id="contact-subject"
                                        type="text"
                                        name="subject"
                                        value={formData.subject}
                                        onChange={handleChange}
                                        required
                                        className="w-full min-h-[44px] bg-paper border border-hairline rounded-lg px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:bg-stage outline-none transition-colors"
                                        placeholder="Component inquiry, BOM quote, or order question"
                                    />
                                </div>

                                <div>
                                    <label htmlFor="contact-message" className="block text-xs font-medium text-ink mb-1.5">
                                        Message
                                    </label>
                                    <textarea
                                        id="contact-message"
                                        rows={4}
                                        name="message"
                                        value={formData.message}
                                        onChange={handleChange}
                                        required
                                        className="w-full bg-paper border border-hairline rounded-lg px-3.5 py-3 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:bg-stage outline-none transition-colors resize-none"
                                        placeholder="Tell us about your project or bulk order requirements..."
                                    />
                                </div>

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full min-h-[44px] bg-ink hover:bg-brand text-white font-medium text-sm py-3 px-6 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                                >
                                    {loading ? (
                                        <>
                                            <Loader2 size={16} className="animate-spin" />
                                            <span>Sending...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Send size={16} />
                                            <span>Send Message</span>
                                        </>
                                    )}
                                </button>
                            </form>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
};
