import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Mail,
  Phone,
  Plus,
  Save,
  Trash2,
  Upload,
  UserCog,
  Users
} from "lucide-react";
import { api } from "../services/api";

function getInitials(name = "") {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "DR"
  );
}

export default function Profile() {
  const fileInputRef = useRef(null);
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    vehicle_id: "",
    license_number: "",
    baseline_ear: 0.28,
    alert_sensitivity: "standard"
  });
  const [contact, setContact] = useState({
    name: "",
    relationship: "Family",
    phone: "",
    email: "",
    priority: 1
  });
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [escalationStatus, setEscalationStatus] = useState(null);
  const [testingEsc, setTestingEsc] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const broadcastAvatar = (avatarUrl) => {
    window.dispatchEvent(
      new CustomEvent("dms:avatar-updated", { detail: { avatarUrl } })
    );
  };

  const load = async () => {
    setError("");
    try {
      const [data, esc] = await Promise.all([
        api.getProfile(),
        api.getEscalationStatus().catch(() => null)
      ]);
      setProfile(data);
      setEscalationStatus(esc);
      broadcastAvatar(data.avatar_url || "");
      setForm({
        full_name: data.full_name || "",
        phone: data.phone || "",
        vehicle_id: data.vehicle_id || "",
        license_number: data.license_number || "",
        baseline_ear: data.baseline_ear ?? 0.28,
        alert_sensitivity: data.alert_sensitivity || "standard"
      });
    } catch (err) {
      setError(err.message || "Could not load driver profile.");
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePhotoSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) {
      setError("Please choose a JPG, PNG, or WebP image file.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError("Image is larger than 3 MB. Please pick a smaller photo.");
      return;
    }

    setUploadingPhoto(true);
    setNotice("");
    setError("");
    try {
      const updated = await api.uploadProfilePhoto(file);
      setProfile(updated);
      broadcastAvatar(updated.avatar_url || "");
      setNotice("Profile photo updated.");
    } catch (err) {
      setError(err.message || "Failed to upload photo.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    setUploadingPhoto(true);
    setNotice("");
    setError("");
    try {
      const updated = await api.deleteProfilePhoto();
      setProfile(updated);
      broadcastAvatar("");
      setNotice("Profile photo removed.");
    } catch (err) {
      setError(err.message || "Failed to remove photo.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNotice("");
    setError("");
    try {
      const updated = await api.updateProfile({
        ...form,
        baseline_ear: Number(form.baseline_ear)
      });
      setProfile(updated);
      setNotice("Profile and alert preferences saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const addContact = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      await api.addContact({
        ...contact,
        priority: Number(contact.priority)
      });
      setContact({ name: "", relationship: "Family", phone: "", email: "", priority: 1 });
      await load();
      setNotice("Emergency contact added.");
    } catch (err) {
      setError(err.message);
    }
  };

  const handleTestEscalation = async () => {
    setTestingEsc(true);
    setError("");
    setNotice("");
    try {
      const res = await api.testEscalation();
      const summary = (res.delivery_logs || [])
        .filter((l) => l.channel === "sms" || l.channel === "email")
        .map((l) => `${l.channel.toUpperCase()} -> ${l.recipient}: ${l.status}`)
        .join(" | ");
      setNotice(
        `Test escalation status: ${res.escalation_status}. ${summary || ""}`
      );
    } catch (err) {
      setError(err.message || "Test escalation failed.");
    } finally {
      setTestingEsc(false);
    }
  };

  const removeContact = async (id) => {
    setError("");
    try {
      await api.deleteContact(id);
      await load();
      setNotice("Emergency contact removed.");
    } catch (err) {
      setError(err.message);
    }
  };

  const avatarSrc = api.resolveAssetUrl(profile?.avatar_url || "");

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-6 sm:px-6">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-teal-400/35 bg-teal-500/15 text-teal-300 shadow-glow">
          <UserCog className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-extrabold text-white">
            Driver Profile &amp; Emergency Contacts
          </h1>
          <p className="text-xs text-slate-400">
            Manage your profile photo, vehicle details, EAR calibration, and escalation contacts
          </p>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Profile Photo Card */}
      <div className="panel flex flex-wrap items-center justify-between gap-5 p-6">
        <div className="flex flex-wrap items-center gap-5">
          <div className="relative">
            {avatarSrc ? (
              <img
                src={avatarSrc}
                alt={profile?.full_name || "Driver photo"}
                className="h-24 w-24 rounded-full border-2 border-teal-400/60 object-cover shadow-glow"
              />
            ) : (
              <div className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-teal-400/40 bg-gradient-to-br from-teal-500/25 to-teal-400/10 text-2xl font-extrabold text-teal-200 shadow-glow">
                {getInitials(form.full_name || profile?.full_name)}
              </div>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingPhoto}
              className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border border-cockpit-900 bg-teal-500 text-slate-950 shadow transition hover:bg-teal-400 disabled:opacity-60"
              title="Change profile photo"
            >
              <Camera className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-1">
            <h2 className="text-lg font-bold text-white">
              {profile?.full_name || "Driver"}
            </h2>
            <p className="text-xs text-slate-400">{profile?.email}</p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="rounded-full border border-teal-500/30 bg-teal-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-300">
                {profile?.role || "driver"}
              </span>
              {profile?.vehicle_id && (
                <span className="rounded-full border border-cockpit-700 bg-cockpit-950/70 px-2.5 py-0.5 font-mono text-[10px] text-slate-300">
                  {profile.vehicle_id}
                </span>
              )}
            </div>
            <p className="pt-1 text-[11px] text-slate-500">
              Supports JPG, PNG, or WebP &bull; Maximum 3 MB
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handlePhotoSelected}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploadingPhoto}
            onClick={() => fileInputRef.current?.click()}
            className="btn-primary text-xs"
          >
            <Upload className="h-4 w-4" />
            {uploadingPhoto
              ? "Uploading..."
              : avatarSrc
              ? "Change Photo"
              : "Upload Photo"}
          </button>
          {avatarSrc && (
            <button
              type="button"
              disabled={uploadingPhoto}
              onClick={handleRemovePhoto}
              className="btn-secondary text-xs text-rose-300 hover:border-rose-500/40 hover:text-rose-200"
            >
              <Trash2 className="h-4 w-4" />
              Remove
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Driver Profile Form */}
        <form onSubmit={saveProfile} className="panel space-y-4 p-6">
          <h2 className="text-sm font-bold text-white">Driver &amp; Vehicle Details</h2>

          <div>
            <label className="mb-1 block text-xs text-slate-400">Full Name</label>
            <input
              type="text"
              className="input-field"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Vehicle ID</label>
              <input
                type="text"
                className="input-field"
                value={form.vehicle_id}
                onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">License Number</label>
              <input
                type="text"
                className="input-field"
                value={form.license_number}
                onChange={(e) => setForm({ ...form, license_number: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">Phone</label>
            <input
              type="text"
              className="input-field"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Baseline Open-Eye EAR ({Number(form.baseline_ear).toFixed(2)})
              </label>
              <input
                type="range"
                min="0.18"
                max="0.40"
                step="0.01"
                value={form.baseline_ear}
                onChange={(e) => setForm({ ...form, baseline_ear: e.target.value })}
                className="mt-2 w-full accent-teal-400"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Alert Sensitivity
              </label>
              <select
                className="input-field"
                value={form.alert_sensitivity}
                onChange={(e) => setForm({ ...form, alert_sensitivity: e.target.value })}
              >
                <option value="low">Low (fewer alerts)</option>
                <option value="standard">Standard (balanced)</option>
                <option value="high">High (strict safety)</option>
              </select>
            </div>
          </div>

          <button type="submit" disabled={saving} className="btn-primary w-full">
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Profile Settings"}
          </button>
        </form>

        {/* Emergency Contacts */}
        <div className="panel space-y-5 p-6">
          <div className="flex items-center gap-2 text-white">
            <Users className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-bold">Emergency Escalation Contacts</h2>
          </div>

          <div className="space-y-2.5">
            {profile?.emergency_contacts?.length ? (
              profile.emergency_contacts.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-cockpit-700/70 bg-cockpit-950/70 px-4 py-3"
                >
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white">{c.name}</span>
                      <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-[10px] font-semibold text-teal-300">
                        {c.relationship} &bull; P{c.priority}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-slate-400">
                      {c.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" /> {c.phone}
                        </span>
                      )}
                      {c.email && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3 w-3" /> {c.email}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => removeContact(c.id)}
                    className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300"
                    title="Delete contact"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-500">
                No emergency contacts configured yet.
              </p>
            )}
          </div>

          <form onSubmit={addContact} className="space-y-3 border-t border-cockpit-700/70 pt-4">
            <p className="text-xs font-semibold text-slate-300">Add New Contact</p>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                placeholder="Contact Name"
                className="input-field"
                value={contact.name}
                onChange={(e) => setContact({ ...contact, name: e.target.value })}
              />
              <input
                type="text"
                placeholder="Relationship"
                className="input-field"
                value={contact.relationship}
                onChange={(e) =>
                  setContact({ ...contact, relationship: e.target.value })
                }
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                placeholder="Phone (+91...)"
                className="input-field"
                value={contact.phone}
                onChange={(e) => setContact({ ...contact, phone: e.target.value })}
              />
              <input
                type="email"
                placeholder="Email"
                className="input-field"
                value={contact.email}
                onChange={(e) => setContact({ ...contact, email: e.target.value })}
              />
            </div>
            <button type="submit" className="btn-secondary w-full">
              <Plus className="h-4 w-4" />
              Add Emergency Contact
            </button>
          </form>

          {/* Escalation Status & Test */}
          <div className="space-y-2.5 border-t border-cockpit-700/70 pt-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-300">
                Continuous Critical Auto-Escalation
              </span>
              <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 text-[10px] font-bold text-teal-300">
                {escalationStatus
                  ? `${escalationStatus.critical_streak_threshold} critical alerts / ${escalationStatus.critical_window_s}s`
                  : "2 critical / 120s"}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              SMS:{" "}
              <strong className="text-slate-200">
                {escalationStatus?.channels?.sms || "checking..."}
              </strong>{" "}
              &bull; Email:{" "}
              <strong className="text-slate-200">
                {escalationStatus?.channels?.email || "checking..."}
              </strong>
              <br />
              Configure <code className="text-teal-300">SMTP_*</code> and{" "}
              <code className="text-teal-300">TWILIO_*</code> in{" "}
              <code className="text-teal-300">.env</code> for real delivery;
              otherwise alerts are logged honestly as <code>dry_run</code>.
            </p>
            <button
              type="button"
              disabled={testingEsc || !profile?.emergency_contacts?.length}
              onClick={handleTestEscalation}
              className="btn-secondary w-full text-xs"
            >
              {testingEsc
                ? "Sending test alert..."
                : "Send Test Alert to Emergency Contacts"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
