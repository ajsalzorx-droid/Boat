import LoginForm from "./LoginForm";

// The admin sign-in (every staff account works here; the kitchen and reception have their own pages
// too: /kitchen/login, /reception/login)
export default function AdminLogin() {
  return <LoginForm portal="Admin Portal" />;
}
