import React from 'react';
import { 
    User, 
    Mail, 
    Phone,
    ShieldCheck, 
    Calendar, 
    CheckCircle, 
    XCircle, 
    Camera, 
    Upload, 
    Eye, 
    EyeOff 
} from 'lucide-react';
import { getImageUrl } from '../../utils/imageUtils';

const ProfileSection = ({
    user,
    isEditing,
    editForm,
    setEditForm,
    uploadingImage,
    handleEditToggle,
    handleImageUpload,
    handleUpdateProfile,
    updating,
    showPassword,
    setShowPassword,
}) => {
    return (
        <div className="space-y-6">
            <div className="bg-stage border border-hairline rounded-xl p-6 sm:p-8">
                <div className="flex items-center justify-between mb-6 border-b border-hairline pb-5 gap-4">
                    <div>
                        <h2 className="font-display text-xl sm:text-2xl font-bold text-ink">Profile Information</h2>
                        <p className="text-ink-muted text-sm mt-1">Update and manage your account details</p>
                    </div>
                    <button
                        type="button"
                        onClick={handleEditToggle}
                        className="bg-ink hover:bg-brand text-white px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer shrink-0"
                    >
                        {isEditing ? 'Cancel Edit' : 'Edit Profile'}
                    </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                    {/* Profile Picture Upload Field */}
                    {isEditing && (
                        <div className="bg-paper border border-hairline p-5 rounded-xl md:col-span-2">
                            <label className="flex items-center gap-2 text-ink-muted text-xs font-medium mb-3">
                                <Camera size={15} className="text-brand" />
                                Profile Picture
                            </label>
                            <div className="flex items-center gap-5">
                                <div className="w-20 h-20 rounded-full overflow-hidden bg-stage border border-hairline flex-shrink-0 flex items-center justify-center">
                                    {editForm.profile_picture ? (
                                        <img src={getImageUrl(editForm.profile_picture)} alt="Preview" className="w-full h-full object-cover" />
                                    ) : (
                                        <User size={28} className="text-ink-muted" />
                                    )}
                                </div>
                                <div className="flex-1">
                                    <input
                                        type="file"
                                        accept="image/*"
                                        id="avatar-upload"
                                        className="hidden"
                                        onChange={handleImageUpload}
                                        disabled={uploadingImage}
                                    />
                                    <label
                                        htmlFor="avatar-upload"
                                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer border border-hairline ${uploadingImage ? 'bg-paper text-ink-muted cursor-not-allowed' : 'bg-stage text-ink hover:border-ink/40'}`}
                                    >
                                        <Upload size={14} />
                                        {uploadingImage ? 'Uploading...' : 'Choose new image'}
                                    </label>
                                    <p className="text-xs text-ink-muted mt-2">Recommended: Square image, max 2MB.</p>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Name Field */}
                    <div className="bg-paper border border-hairline p-5 rounded-xl">
                        <label className="flex items-center gap-2 text-ink-muted text-xs font-medium mb-2">
                            <User size={15} className="text-brand" />
                            Full Name
                        </label>
                        {isEditing ? (
                            <input
                                type="text"
                                value={editForm.full_name}
                                onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                                className="w-full min-h-[40px] bg-stage border border-hairline rounded-lg px-3.5 py-2 text-ink text-sm focus:outline-none focus:border-brand"
                            />
                        ) : (
                            <div className="text-base font-semibold text-ink">
                                {user?.full_name || 'Not provided'}
                            </div>
                        )}
                    </div>

                    {/* Email Field */}
                    <div className="bg-paper border border-hairline p-5 rounded-xl">
                        <label className="flex items-center gap-2 text-ink-muted text-xs font-medium mb-2">
                            <Mail size={15} className="text-brand" />
                            Email Address
                        </label>
                        <div className="text-base font-semibold text-ink-muted">
                            {user?.email}
                        </div>
                        <div className="mt-1.5 text-xs text-emerald-700 flex items-center gap-1">
                            <CheckCircle size={12} /> Verified (Cannot Edit)
                        </div>
                    </div>

                    {/* Mobile Number Field */}
                    <div className="bg-paper border border-hairline p-5 rounded-xl">
                        <label className="flex items-center gap-2 text-ink-muted text-xs font-medium mb-2">
                            <Phone size={15} className="text-brand" />
                            Mobile Number
                        </label>
                        {isEditing ? (
                            <input
                                type="tel"
                                inputMode="numeric"
                                maxLength={15}
                                placeholder="e.g. 9876543210"
                                value={editForm.phone}
                                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                                className="w-full min-h-[40px] bg-stage border border-hairline rounded-lg px-3.5 py-2 text-ink font-mono text-sm focus:outline-none focus:border-brand"
                            />
                        ) : (
                            <div className="font-mono text-base font-semibold text-ink">
                                {user?.phone || 'Not provided'}
                            </div>
                        )}
                    </div>

                    {/* Password Field (Only in edit mode) */}
                    {isEditing && (
                        <div className="bg-paper border border-hairline p-5 rounded-xl md:col-span-2">
                            <label className="flex items-center gap-2 text-ink-muted text-xs font-medium mb-2">
                                <ShieldCheck size={15} className="text-brand" />
                                Set New Password
                            </label>
                            <div className="relative">
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    placeholder="Leave blank to keep current password"
                                    value={editForm.password}
                                    onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                                    className="w-full min-h-[40px] bg-stage border border-hairline rounded-lg px-3.5 pr-10 py-2 text-ink text-sm focus:outline-none focus:border-brand"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink transition-colors cursor-pointer"
                                >
                                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Security & Role Field */}
                    <div className="bg-paper border border-hairline p-5 rounded-xl">
                        <label className="flex items-center gap-2 text-ink-muted text-xs font-medium mb-2">
                            <ShieldCheck size={15} className="text-brand" />
                            Account Role
                        </label>
                        <div className="mt-1">
                            <span className="font-mono inline-flex items-center bg-stage border border-hairline text-ink px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wider">
                                {user?.role}
                            </span>
                        </div>
                    </div>

                    {/* Member Since Field */}
                    <div className="bg-paper border border-hairline p-5 rounded-xl">
                        <label className="flex items-center gap-2 text-ink-muted text-xs font-medium mb-2">
                            <Calendar size={15} className="text-brand" />
                            Member Since
                        </label>
                        <div className="text-base font-semibold text-ink">
                            {new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                        </div>
                    </div>
                </div>

                {/* Action Buttons Layer */}
                {isEditing && (
                    <div className="mt-6 flex justify-end">
                        <button
                            type="button"
                            onClick={handleUpdateProfile}
                            disabled={updating}
                            className="min-h-[44px] bg-brand hover:bg-brand-hover text-white px-6 py-2.5 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                            {updating ? 'Saving Changes...' : 'Save Profile Changes'}
                        </button>
                    </div>
                )}

                {/* Danger Zone */}
                <div className="mt-10 pt-6 border-t border-hairline">
                    <h3 className="font-display text-sm font-semibold text-red-700 mb-3 flex items-center gap-2">
                        <XCircle size={16} /> Danger Zone
                    </h3>
                    <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between bg-red-50 border border-red-200 p-4 rounded-xl">
                        <div>
                            <p className="text-ink text-sm font-semibold">Delete Account</p>
                            <p className="text-ink-muted text-xs mt-0.5">Once you delete your account, there is no going back.</p>
                        </div>
                        <button
                            type="button"
                            className="flex-shrink-0 bg-stage text-red-700 hover:bg-red-600 hover:text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors border border-red-200 cursor-pointer"
                        >
                            Delete Account
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ProfileSection;
