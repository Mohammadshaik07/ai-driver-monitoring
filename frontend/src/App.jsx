import React, { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Navbar from "./components/Navbar";
import Admin from "./pages/Admin";
import History from "./pages/History";
import Login from "./pages/Login";
import Monitor from "./pages/Monitor";
import Profile from "./pages/Profile";
import Settings from "./pages/Settings";
import { getStoredToken, getStoredUser } from "./services/api";

function ProtectedRoute({ user, adminOnly = false, children }) {
  if (!getStoredToken() || !user) {
    return <Navigate to="/login" replace />;
  }
  if (adminOnly && user.role !== "admin") {
    return <Navigate to="/monitor" replace />;
  }
  return children;
}

export default function App() {
  const [user, setUser] = useState(() => getStoredUser());

  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener("dms:auth-expired", onExpired);
    return () => window.removeEventListener("dms:auth-expired", onExpired);
  }, []);

  return (
    <BrowserRouter>
      <div className="min-h-screen text-slate-100">
        {user && getStoredToken() && (
          <Navbar user={user} onLogout={() => setUser(null)} />
        )}
        <Routes>
          <Route
            path="/login"
            element={<Login onAuth={(u) => setUser(u)} initialMode="login" />}
          />
          <Route
            path="/register"
            element={<Login onAuth={(u) => setUser(u)} initialMode="register" />}
          />
          <Route
            path="/monitor"
            element={
              <ProtectedRoute user={user}>
                <Monitor />
              </ProtectedRoute>
            }
          />
          <Route
            path="/history"
            element={
              <ProtectedRoute user={user}>
                <History />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute user={user}>
                <Profile />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute user={user}>
                <Settings />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute user={user} adminOnly>
                <Admin />
              </ProtectedRoute>
            }
          />
          <Route
            path="*"
            element={
              <Navigate
                to={user && getStoredToken() ? "/monitor" : "/login"}
                replace
              />
            }
          />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
