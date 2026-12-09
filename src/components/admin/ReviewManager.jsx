import React, { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, LoaderCircle, Plus, Star, Trash2, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import client from '../../api/client';

const emptyForm = { user_name: '', rating: 5, comment: '', created_at: '', product_id: '', source: 'Google', source_url: '' };

const parseCsv = (text) => {
    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i += 1) {
        const char = text[i];
        if (char === '"' && quoted && text[i + 1] === '"') { cell += '"'; i += 1; }
        else if (char === '"') quoted = !quoted;
        else if (char === ',' && !quoted) { row.push(cell.trim()); cell = ''; }
        else if ((char === '\n' || char === '\r') && !quoted) {
            if (char === '\r' && text[i + 1] === '\n') i += 1;
            row.push(cell.trim());
            if (row.some(Boolean)) rows.push(row);
            row = []; cell = '';
        } else cell += char;
    }
    row.push(cell.trim());
    if (row.some(Boolean)) rows.push(row);
    if (rows.length < 2) return [];
    const headers = rows.shift().map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
    return rows.map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] || ''])));
};

const ReviewManager = ({ products = [] }) => {
    const [reviews, setReviews] = useState([]);
    const [form, setForm] = useState(emptyForm);
    const [csv, setCsv] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [filter, setFilter] = useState('all');

    const fetchReviews = async () => {
        setLoading(true);
        try { const response = await client.get('/admin/reviews'); setReviews(response.data); }
        catch { toast.error('Could not load reviews'); }
        finally { setLoading(false); }
    };
    useEffect(() => { fetchReviews(); }, []);

    const filteredReviews = useMemo(() => reviews.filter((review) => filter === 'all' || (filter === 'published' ? review.is_published : !review.is_published)), [reviews, filter]);

    const addReview = async (review) => {
        const payload = { ...review, rating: Number(review.rating), product_id: review.product_id ? Number(review.product_id) : null, created_at: review.created_at || null, source: review.source || 'Imported' };
        await client.post('/admin/reviews', payload);
    };

    const handleAdd = async (event) => {
        event.preventDefault(); setSaving(true);
        try { await addReview(form); setForm(emptyForm); toast.success('Review added to your site'); await fetchReviews(); }
        catch (error) { toast.error(error.response?.data?.detail || 'Could not add review'); }
        finally { setSaving(false); }
    };

    const handleImport = async () => {
        const rows = parseCsv(csv);
        if (!rows.length) { toast.error('Paste CSV with a header row and review rows'); return; }
        const mapped = rows.map((row) => ({
            user_name: row.user_name || row.name || row.author || row.reviewer || '',
            rating: Number(row.rating || row.stars || 5),
            comment: row.comment || row.review || row.text || '',
            created_at: row.date || row.created_at || null,
            product_id: row.product_id || null,
            source: row.source || 'Google',
            source_url: row.source_url || row.url || '',
            is_published: true,
        }));
        const invalid = mapped.find((item) => !item.user_name || !item.comment || !Number.isInteger(item.rating) || item.rating < 1 || item.rating > 5);
        if (invalid) { toast.error('Every row needs a name, review text, and a 1–5 rating'); return; }
        setSaving(true);
        let imported = 0;
        try {
            for (const item of mapped) { await addReview(item); imported += 1; }
            setCsv(''); toast.success(`${imported} reviews imported`); await fetchReviews();
        } catch (error) { toast.error(`${imported} imported; stopped on an invalid row: ${error.response?.data?.detail || 'check product IDs and dates'}`); await fetchReviews(); }
        finally { setSaving(false); }
    };

    const togglePublished = async (review) => {
        try { await client.patch(`/admin/reviews/${review.id}`, { is_published: !review.is_published }); await fetchReviews(); }
        catch { toast.error('Could not update review visibility'); }
    };

    const deleteReview = async (review) => {
        if (!window.confirm(`Delete ${review.user_name}'s review? This cannot be undone.`)) return;
        try { await client.delete(`/admin/reviews/${review.id}`); setReviews((current) => current.filter((item) => item.id !== review.id)); toast.success('Review deleted'); }
        catch { toast.error('Could not delete review'); }
    };

    return <div className="space-y-8 text-white">
        <div>
            <h2 className="text-xl font-bold">Customer reviews</h2>
            <p className="text-sm text-gray-400 mt-1">Add reviews you have permission to republish, including Google reviews. Keep the original source and link when available.</p>
        </div>
        <div className="grid lg:grid-cols-2 gap-6">
            <form onSubmit={handleAdd} className="rounded-xl border border-white/10 bg-black/20 p-5 space-y-3">
                <h3 className="font-semibold flex items-center gap-2"><Plus size={17} /> Add a review</h3>
                <div className="grid sm:grid-cols-2 gap-3">
                    <input required maxLength={120} placeholder="Customer name" value={form.user_name} onChange={(e) => setForm({ ...form, user_name: e.target.value })} className="admin-review-input" />
                    <select value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })} className="admin-review-input">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n > 1 ? 's' : ''}</option>)}</select>
                    <input type="date" value={form.created_at} onChange={(e) => setForm({ ...form, created_at: e.target.value })} className="admin-review-input" aria-label="Review date" />
                    <input placeholder="Source (e.g. Google)" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="admin-review-input" />
                    <select value={form.product_id} onChange={(e) => setForm({ ...form, product_id: e.target.value })} className="admin-review-input sm:col-span-2"><option value="">Store review (no product)</option>{products.map((product) => <option key={product.id} value={product.id}>{product.title}</option>)}</select>
                </div>
                <textarea required maxLength={5000} rows={4} placeholder="Paste the customer's review" value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} className="admin-review-input w-full resize-y" />
                <input type="url" placeholder="Original review link (optional)" value={form.source_url} onChange={(e) => setForm({ ...form, source_url: e.target.value })} className="admin-review-input w-full" />
                <button disabled={saving} className="rounded-lg bg-violet-600 hover:bg-violet-500 px-4 py-2 font-semibold disabled:opacity-50">{saving ? 'Saving…' : 'Add and publish'}</button>
            </form>
            <div className="rounded-xl border border-white/10 bg-black/20 p-5 space-y-3">
                <h3 className="font-semibold flex items-center gap-2"><Upload size={17} /> Import many reviews</h3>
                <p className="text-xs text-gray-400">Paste CSV with headers: <code>name,rating,review,date,source,source_url,product_id</code>. Quote review text that contains commas.</p>
                <textarea rows={10} placeholder={'name,rating,review,date,source\nAarav,5,"Great quality and fast delivery",2026-08-15,Google'} value={csv} onChange={(e) => setCsv(e.target.value)} className="admin-review-input w-full resize-y font-mono text-xs" />
                <button disabled={saving} onClick={handleImport} className="rounded-lg border border-violet-400/40 text-violet-200 hover:bg-violet-500/10 px-4 py-2 font-semibold disabled:opacity-50">{saving ? 'Importing…' : 'Import and publish CSV'}</button>
            </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold">Review library <span className="text-gray-500">({reviews.length})</span></h3>
            <div className="flex gap-2">{[['all', 'All'], ['published', 'Published'], ['pending', 'Hidden']].map(([value, label]) => <button key={value} onClick={() => setFilter(value)} className={`px-3 py-1.5 rounded-lg text-sm ${filter === value ? 'bg-white/15 text-white' : 'text-gray-400 hover:text-white'}`}>{label}</button>)}</div>
        </div>
        {loading ? <div className="py-12 flex justify-center text-gray-400"><LoaderCircle className="animate-spin" /></div> : filteredReviews.length ? <div className="space-y-3">{filteredReviews.map((review) => <article key={review.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><strong>{review.user_name}</strong><span className="text-xs rounded bg-white/10 px-2 py-0.5 text-gray-300">{review.source || 'Website'}</span>{review.is_published ? <span className="text-xs text-emerald-300">Published</span> : <span className="text-xs text-amber-300">Hidden</span>}</div><div className="flex text-amber-400 my-1">{Array.from({ length: 5 }, (_, index) => <Star key={index} size={14} fill={index < review.rating ? 'currentColor' : 'none'} />)}<span className="text-xs text-gray-500 ml-2">{review.created_at ? new Date(review.created_at).toLocaleDateString() : ''}</span></div><p className="text-sm text-gray-300 whitespace-pre-wrap break-words">{review.comment}</p><p className="mt-1 text-xs text-gray-500">{review.product_title || 'Store review'}{review.source_url && <> · <a href={review.source_url} target="_blank" rel="noreferrer" className="underline">Original review</a></>}</p></div>
            <div className="flex shrink-0 gap-2"><button onClick={() => togglePublished(review)} aria-label={review.is_published ? 'Hide review' : 'Publish review'} title={review.is_published ? 'Hide' : 'Publish'} className="p-2 rounded-lg bg-white/5 hover:bg-white/10">{review.is_published ? <EyeOff size={16} /> : <Eye size={16} />}</button><button onClick={() => deleteReview(review)} aria-label="Delete review" title="Delete" className="p-2 rounded-lg text-red-300 bg-red-500/10 hover:bg-red-500/20"><Trash2 size={16} /></button></div>
        </article>)}</div> : <p className="text-sm text-gray-500 py-8 text-center">No reviews in this view.</p>}
        <style>{`.admin-review-input{background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.12);border-radius:.6rem;padding:.65rem .75rem;color:white;outline:none}.admin-review-input:focus{border-color:#8b5cf6}.admin-review-input option{background:#151522;color:white}`}</style>
    </div>;
};

export default ReviewManager;
