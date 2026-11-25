import { startGoogleLogin } from "../../api/auth.api";
import { Mail } from "lucide-react";

export default function LoginPage() {
  return (
    <main className="login-screen">
      <div className="login-brand-top">
        <div className="brand-mark"><Mail size={19} /></div>
        <span>ReachInbox</span>
      </div>
      <div className="login-card">
        <div className="login-intro">
          <div className="login-symbol">
            <Mail size={25} />
          </div>

          <p className="eyebrow">A calmer way to reach out</p>
          <h1>Make every message count.</h1>
          <p className="login-description">
            Plan your outreach, keep every send on schedule, and follow delivery from one focused workspace.
          </p>
        </div>

        <div className="login-form">
          <div>
            <h2>Welcome back</h2>
            <p>Sign in to your workspace to continue.</p>
          </div>

          <button
            type="button"
            onClick={startGoogleLogin}
            className="google-login"
          >
            <svg viewBox="0 0 48 48" className="h-5 w-5">
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.17l7.73 6C44.42 37.93 46.98 31.7 46.98 24.55Z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.88.93 7.55 2.56 10.78l7.97-6.19Z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.91-5.81l-7.73-6c-2.15 1.45-4.9 2.31-8.18 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"
              />
            </svg>
            Continue with Google
          </button>

          <p className="login-note">Secure sign-in powered by Google</p>
        </div>
      </div>
    </main>
  );
}
