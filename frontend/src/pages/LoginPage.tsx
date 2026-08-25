import { useState, type FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { login } from "../api/queries";
import { GraphQLRequestError } from "../api/client";
import { ErrorBanner } from "../components/ErrorBanner";

export function LoginPage() {
  const { setToken } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("reporter@example.com");
  const [password, setPassword] = useState("password123");
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const result = await login(email, password);
      setToken(result.token, result.user);
      navigate("/");
    } catch (err) {
      if (err instanceof GraphQLRequestError) setError({ message: err.message, code: err.code });
      else setError({ message: "Something went wrong. Please try again." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <form className="auth-form" onSubmit={handleSubmit}>
        <h1>Support Ticket &amp; SLA Tracker</h1>
        <p className="subtitle">Sign in to continue</p>
        {error && <ErrorBanner message={error.message} code={error.code} />}
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <button type="submit" disabled={submitting}>
          {submitting ? "Signing in..." : "Sign in"}
        </button>
        <p className="switch-link">
          No account? <Link to="/register">Register</Link>
        </p>
        <p className="seed-hint">
          Seed accounts: reporter@example.com / agent@example.com (password123)
        </p>
      </form>
    </div>
  );
}
