import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  Eye,
  EyeOff,
  HeartPulse,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
  Wine
} from "lucide-react";
import DisclaimerBanner from "../components/DisclaimerBanner";
import HighwayBackground from "../components/HighwayBackground";
import ThemeToggle from "../components/ThemeToggle";
import { api, clearAuthSession, setAuthSession } from "../services/api";

export default function Login({ onAuth, initialMode = "login" }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState(initialMode); // login | register

  useEffect(() => {
    setMode(initialMode);
    setError("");
    setTwoFA(null);
    setOtpCode("");
  }, [initialMode]);
  const [form, setForm] = useState({
    email: "",
    password: "",
    full_name: "",
    role: "driver",
    vehicle_id: "",
    license_number: "",
    phone: ""
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [twoFA, setTwoFA] = useState(null); // { challenge_token, masked_email, delivery_mode, purpose }
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resendWait, setResendWait] = useState(0);

  useEffect(() => {
    if (resendWait <= 0) return undefined;
    const t = setTimeout(() => setResendWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [resendWait]);

  const update = (key) => (e) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const quickLogin = async (email, password) => {
    setMode("login");
    setError("");
    setForm((prev) => ({ ...prev, email, password }));
    setLoading(true);
    try {
      clearAuthSession();
      const res = await api.login(email, password);
      if (res.requires_2fa) {
        setTwoFA(res);
        setOtpCode("");
        setResendWait(30);
        return;
      }
      setAuthSession(res.access_token, res.user);
      onAuth?.(res.user);
      navigate(res.user.role === "admin" ? "/admin" : "/monitor");
    } catch (err) {
      setError(
        err.message ||
          "Could not connect to backend at http://localhost:8000. Run start.bat and retry."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      clearAuthSession();
      const emailClean = form.email.trim();
      const res =
        mode === "forgot"
          ? await api.forgotPassword(emailClean)
          : mode === "login"
          ? await api.login(emailClean, form.password)
          : await api.register({ ...form, email: emailClean });
      if (res.requires_2fa) {
        setTwoFA(res);
        setOtpCode("");
        setNewPassword("");
        setResendWait(30);
        return;
      }
      setAuthSession(res.access_token, res.user);
      onAuth?.(res.user);
      navigate(res.user.role === "admin" ? "/admin" : "/monitor");
    } catch (err) {
      const msg = err.message || "Authentication failed.";
      setError(
        err.status === 401
          ? `${msg} Check caps lock or use Driver Demo / Admin Demo below.`
          : msg
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerify2FA = async (e) => {
    e.preventDefault();
    if (!twoFA) return;
    setError("");
    setLoading(true);
    try {
      const res =
        twoFA.purpose === "reset_password"
          ? await api.resetPassword(twoFA.challenge_token, otpCode.trim(), newPassword)
          : await api.verify2FA(twoFA.challenge_token, otpCode.trim());
      setAuthSession(res.access_token, res.user);
      onAuth?.(res.user);
      navigate(res.user.role === "admin" ? "/admin" : "/monitor");
    } catch (err) {
      setError(err.message || "Invalid verification code.");
    } finally {
      setLoading(false);
    }
  };

  const handleResend2FA = async () => {
    if (!twoFA || resendWait > 0) return;
    setError("");
    setLoading(true);
    try {
      const res = await api.resend2FA(twoFA.challenge_token);
      setTwoFA((prev) => ({ ...prev, ...res }));
      setResendWait(30);
    } catch (err) {
      setError(err.message || "Could not resend code.");
    } finally {
      setLoading(false);
    }
  };

  const scrollTo = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-cockpit-950 text-slate-100">
      {/* Top Reference-Style Bar */}
      <header className="sticky top-0 z-40 border-b border-cockpit-700/70 bg-cockpit-950/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-teal-600 text-cockpit-950 shadow-glow">
              <Camera className="h-5 w-5" />
            </div>
            <span className="text-base font-extrabold tracking-tight text-white">
              AI Driver Monitoring
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => scrollTo("modules")}
              className="hidden rounded-full border border-cockpit-700 bg-cockpit-900/90 px-4 py-2 text-xs font-medium text-slate-200 transition hover:border-teal-400/50 hover:text-white sm:inline-flex"
            >
              Safety Modules
            </button>
            <button
              type="button"
              onClick={() => scrollTo("workflow")}
              className="hidden rounded-full border border-cockpit-700 bg-cockpit-900/90 px-4 py-2 text-xs font-medium text-slate-200 transition hover:border-teal-400/50 hover:text-white sm:inline-flex"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setTwoFA(null);
                setOtpCode("");
                setError("");
                scrollTo("auth-card");
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/40 bg-teal-500/10 px-4 py-2 text-xs font-semibold text-teal-400 transition hover:bg-teal-500/20"
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setTwoFA(null);
                setOtpCode("");
                setError("");
                scrollTo("auth-card");
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-teal-500 px-4 py-2 text-xs font-semibold text-white shadow-glow transition hover:bg-teal-400"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section (Inspired by Reference Layout) */}
      <section
        className="keep-dark relative overflow-hidden border-b border-cockpit-700/60"
        style={{ position: "relative", minHeight: "calc(100vh - 64px)" }}
      >
        {/* Live 60 FPS animated highway & driving vehicle backdrop */}
        <HighwayBackground />

        <div
          className="relative z-10 mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:py-16"
          style={{ position: "relative", zIndex: 10 }}
        >
          {/* Left Hero Copy */}
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-400/40 bg-teal-500/10 px-3.5 py-1.5 text-xs font-semibold text-teal-400">
              <Activity className="h-3.5 w-3.5" />
              <span>AI Video Safety Suite</span>
            </div>

            <h1 className="text-4xl font-extrabold leading-[1.12] tracking-tight text-white sm:text-5xl lg:text-[54px]">
              AI Driver Monitoring,
              <br />
              Fatigue &amp; Distress:
              <br />
              <span className="text-teal-400">
                Stop Accidents
                <br />
                Before They Happen
              </span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-300">
              Real-time cabin cameras powered by{" "}
              <strong className="text-white">MediaPipe Face Mesh</strong> and{" "}
              <strong className="text-white">YOLOv8 / YOLO11</strong> detect
              drowsiness cues, visible alcohol containers with erratic sway, and
              possible unresponsiveness. All on one live dashboard.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={loading}
                onClick={() => quickLogin("driver@dms.local", "Driver@123")}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-500 px-6 py-3 text-sm font-semibold text-white shadow-glow transition hover:bg-teal-400 active:scale-[0.98] disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                {loading ? "Signing in..." : "Try Driver Demo"}
              </button>
              <button
                type="button"
                onClick={() => scrollTo("modules")}
                className="inline-flex items-center gap-2 rounded-xl border border-cockpit-600 bg-cockpit-900/70 px-6 py-3 text-sm font-semibold text-slate-100 transition hover:border-teal-400/50 hover:text-white"
              >
                Explore Modules
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-teal-400" />
                Real-time EAR, MAR &amp; Head Pose
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-teal-400" />
                Privacy-first (no video stored)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-teal-400" />
                Explainable safety alerts
              </span>
            </div>
          </div>

          {/* Right White Card (Exact Clean Contrast Style from Reference) */}
          <div id="auth-card" className="lg:col-span-5">
            <div className="rounded-3xl bg-[#f4f8f8] p-7 text-slate-900 shadow-card sm:p-8">
              <div className="mb-5 space-y-1.5">
                <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
                  {mode === "forgot"
                    ? "Reset password"
                    : mode === "login"
                    ? "Access live cockpit"
                    : "Create driver account"}
                </h2>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-teal-700">
                  <span className="inline-flex items-center gap-1">
                    <Check className="h-3.5 w-3.5" />
                    Real-time WebSocket AI
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Check className="h-3.5 w-3.5" />
                    JWT protected access
                  </span>
                </div>
              </div>

              {/* Clean Segmented Toggle */}
              <div className="mb-5 flex rounded-xl border border-slate-200 bg-white p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setTwoFA(null);
                    setOtpCode("");
                    setError("");
                  }}
                  className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                    mode === "login"
                      ? "bg-teal-500 text-white shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("register");
                    setTwoFA(null);
                    setOtpCode("");
                    setError("");
                  }}
                  className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                    mode === "register"
                      ? "bg-teal-500 text-white shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Register
                </button>
              </div>

              {error && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={twoFA ? handleVerify2FA : handleSubmit} className="space-y-3.5">
                {twoFA ? (
                  <>
                    <div className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900">
                      <p className="font-bold">
                        {twoFA.purpose === "register"
                          ? "Verify Email to Complete Registration"
                          : twoFA.purpose === "reset_password"
                          ? "Reset Password with Email OTP"
                          : "Two-Step Email Verification"}
                      </p>
                      <p className="mt-0.5 text-teal-800">
                        We sent a 6-digit verification code to{" "}
                        <strong>{twoFA.masked_email}</strong>. Please check your
                        inbox (and Spam folder) and enter the code below
                        {twoFA.purpose === "reset_password"
                          ? " along with your new password."
                          : "."}
                      </p>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        6-digit verification code <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        autoFocus
                        value={otpCode}
                        onChange={(e) =>
                          setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        placeholder="000000"
                        className="input-light text-center font-mono text-xl font-bold tracking-[0.4em]"
                      />
                    </div>

                    {twoFA.purpose === "reset_password" && (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          New password <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative">
                          <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                          <input
                            type={showPassword ? "text" : "password"}
                            required
                            minLength={6}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="Enter new password (min 6 chars)"
                            className="input-light pl-10 pr-10"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute right-3 top-3 text-slate-400 hover:text-slate-700"
                            aria-label={showPassword ? "Hide password" : "Show password"}
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={
                        loading ||
                        otpCode.length !== 6 ||
                        (twoFA.purpose === "reset_password" && newPassword.length < 6)
                      }
                      className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-teal-500 py-3.5 text-sm font-bold text-white shadow-lg shadow-teal-500/25 transition hover:bg-teal-600 disabled:opacity-60"
                    >
                      {loading
                        ? "Verifying..."
                        : twoFA.purpose === "register"
                          ? "Verify & Complete Registration"
                          : twoFA.purpose === "reset_password"
                          ? "Verify OTP & Access Account"
                          : "Verify & Sign In"}
                      <ArrowRight className="h-4 w-4" />
                    </button>

                    <div className="flex items-center justify-between pt-1 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setTwoFA(null);
                          setOtpCode("");
                          setNewPassword("");
                          setError("");
                          if (twoFA.purpose === "reset_password") {
                            setMode("login");
                          }
                        }}
                        className="font-semibold text-slate-600 hover:text-slate-900"
                      >
                        &larr; {twoFA.purpose === "register" ? "Back to registration" : "Back to login"}
                      </button>
                      <button
                        type="button"
                        disabled={loading || resendWait > 0}
                        onClick={handleResend2FA}
                        className="font-semibold text-teal-700 hover:text-teal-800 disabled:text-slate-400"
                      >
                        {resendWait > 0
                          ? `Resend in ${resendWait}s`
                          : "Resend code"}
                      </button>
                    </div>
                  </>
                ) : (
                <>
                {mode === "register" && (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Full name <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative">
                          <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                          <input
                            type="text"
                            required
                            value={form.full_name}
                            onChange={update("full_name")}
                            placeholder="Shaik Mohammad"
                            className="input-light pl-10"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Vehicle ID
                        </label>
                        <input
                          type="text"
                          value={form.vehicle_id}
                          onChange={update("vehicle_id")}
                          placeholder="VEH-104"
                          className="input-light"
                        />
                      </div>
                    </div>

                    {/* Role chips styled like reference fleet-size buttons */}
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Account role <span className="text-rose-500">*</span>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {["driver", "admin"].map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setForm((p) => ({ ...p, role: r }))}
                            className={`rounded-xl border py-2 text-xs font-bold capitalize transition ${
                              form.role === r
                                ? "border-teal-500 bg-teal-500 text-white shadow-sm"
                                : "border-slate-300 bg-white text-slate-700 hover:border-teal-400"
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Email address <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={update("email")}
                      placeholder="driver@dms.local"
                      className="input-light pl-10"
                    />
                  </div>
                </div>

                {mode !== "forgot" && (
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="block text-xs font-semibold text-slate-700">
                        Password <span className="text-rose-500">*</span>
                      </label>
                      {mode === "login" && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode("forgot");
                            setError("");
                            setTwoFA(null);
                            setOtpCode("");
                            setNewPassword("");
                          }}
                          className="text-xs font-semibold text-teal-700 hover:text-teal-800"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={6}
                        value={form.password}
                        onChange={update("password")}
                        placeholder="Enter your password"
                        className="input-light pl-10 pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-3 text-slate-400 hover:text-slate-700"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {mode === "forgot" && (
                  <p className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-800">
                    Enter your registered email address. We will send a 6-digit OTP to
                    verify your identity so you can reset your password and access your
                    account.
                  </p>
                )}

                {mode === "login" && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Quick demo autofill
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          quickLogin("driver@dms.local", "Driver@123")
                        }
                        className="rounded-xl border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-700 transition hover:border-teal-500 hover:text-teal-700"
                      >
                        Driver Demo
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          quickLogin("admin@dms.local", "Admin@123")
                        }
                        className="rounded-xl border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-700 transition hover:border-teal-500 hover:text-teal-700"
                      >
                        Admin Demo
                      </button>
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">
                      Driver: <code>driver@dms.local</code> / <code>Driver@123</code> &bull; Admin: <code>admin@dms.local</code> / <code>Admin@123</code>
                    </p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-teal-500 py-3.5 text-sm font-bold text-white shadow-lg shadow-teal-500/25 transition hover:bg-teal-600 active:scale-[0.98] disabled:opacity-60"
                >
                  {loading
                    ? mode === "forgot"
                      ? "Sending OTP..."
                      : "Signing in..."
                    : mode === "forgot"
                    ? "Send Reset OTP"
                    : mode === "login"
                    ? "Launch Live Monitor"
                    : "Create Account & Launch"}
                  <ArrowRight className="h-4 w-4" />
                </button>

                {mode === "forgot" && (
                  <div className="pt-1 text-center text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setMode("login");
                        setError("");
                      }}
                      className="font-semibold text-slate-600 hover:text-slate-900"
                    >
                      &larr; Back to login
                    </button>
                  </div>
                )}
                </>
                )}
              </form>

              <p className="mt-4 text-center text-[11px] text-slate-500">
                All camera frames are processed in memory &bull; Zero raw video retention.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Module Safety Suite Section */}
      <section id="modules" className="mx-auto max-w-7xl space-y-8 px-4 py-16 sm:px-6">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-400">
            Modular AI Architecture
          </p>
          <h2 className="text-2xl font-extrabold text-white sm:text-3xl">
            One unified dashboard. Right AI model for every risk.
          </h2>
          <p className="text-sm text-slate-400">
            Instead of forcing every detection task into a single network, AI
            Driver Monitoring combines specialized vision models with a temporal
            risk engine to reduce false alarms.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          <div className="panel-interactive space-y-4 p-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-teal-400/35 bg-teal-500/15 text-teal-400">
              <Eye className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-white">
                Drowsiness &amp; Sleep Deprivation
              </h3>
              <p className="text-xs leading-relaxed text-slate-400">
                MediaPipe Face Mesh extracts 468+ facial landmarks to compute
                Eye Aspect Ratio (EAR), Mouth Aspect Ratio (MAR), blink rate,
                60 s PERCLOS, and <code className="text-teal-400">solvePnP</code>{" "}
                head pitch nodding.
              </p>
            </div>
            <div className="rounded-xl border border-cockpit-700 bg-cockpit-950/70 px-3 py-2 text-[11px] font-medium text-teal-400">
              MediaPipe Face Mesh &bull; Active on CPU
            </div>
          </div>

          <div className="panel-interactive space-y-4 p-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
              <Wine className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-white">
                Alcohol-Related Risk Cues
              </h3>
              <p className="text-xs leading-relaxed text-slate-400">
                YOLOv8 / YOLO11 detects visible bottle/glass containers and
                fuses them with erratic head-sway variance. Clearly distinguishes{" "}
                <em>suspected impairment risk</em> from confirmed BAC.
              </p>
            </div>
            <div className="rounded-xl border border-cockpit-700 bg-cockpit-950/70 px-3 py-2 text-[11px] font-medium text-amber-300">
              YOLOv8 / YOLO11 + Pose Sway Fusion
            </div>
          </div>

          <div className="panel-interactive space-y-4 p-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-400/35 bg-rose-500/15 text-rose-300">
              <HeartPulse className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-white">
                Potential Medical Distress
              </h3>
              <p className="text-xs leading-relaxed text-slate-400">
                Monitors sudden downward head drop velocity, sustained drooping,
                lateral slump, and visual unresponsiveness. Flags{" "}
                <em>possible distress</em> — never claims cardiac diagnosis.
              </p>
            </div>
            <div className="rounded-xl border border-cockpit-700 bg-cockpit-950/70 px-3 py-2 text-[11px] font-medium text-rose-300">
              Posture Dynamics &amp; Unresponsiveness Guard
            </div>
          </div>
        </div>
      </section>

      {/* Workflow Strip */}
      <section
        id="workflow"
        className="border-t border-cockpit-700/60 bg-cockpit-900/40"
      >
        <div className="mx-auto max-w-7xl space-y-8 px-4 py-14 sm:px-6">
          <div className="text-center">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-400">
              End-to-End Pipeline
            </p>
            <h2 className="mt-1 text-2xl font-extrabold text-white">
              How AI Driver Monitoring Works
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "01",
                title: "Live Camera Capture",
                desc: "Webcam streams frames in memory over WebSocket with lighting quality analysis."
              },
              {
                step: "02",
                title: "Multi-Model Vision AI",
                desc: "Face Mesh tracks landmarks while YOLO detects cabin containers in parallel."
              },
              {
                step: "03",
                title: "Temporal Risk Engine",
                desc: "Sliding windows and cooldowns filter out normal blinks and speaking."
              },
              {
                step: "04",
                title: "Alerts & Analytics",
                desc: "Tiered audio/visual warnings, incident history, explainable JSON & CSV export."
              }
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-cockpit-700/80 bg-cockpit-950/70 p-5 space-y-2"
              >
                <span className="font-mono text-xs font-bold text-teal-400">
                  STEP {item.step}
                </span>
                <h3 className="text-sm font-bold text-white">{item.title}</h3>
                <p className="text-xs leading-relaxed text-slate-400">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>

          <div className="pt-4">
            <DisclaimerBanner />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-cockpit-700/60 pt-6 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <ShieldCheck className="h-4 w-4 text-teal-400" />
              AI Driver Monitoring &bull; Privacy-Preserving Research Project
            </span>
            <span>No fabricated metrics &bull; Non-diagnostic safety warnings</span>
          </div>
        </div>
      </section>
    </div>
  );
}
