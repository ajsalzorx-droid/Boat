import type { Metadata } from "next";
import LoginForm from "@/app/admin/login/LoginForm";

export const metadata: Metadata = { title: "Reception Login | Boat Seafood", robots: { index: false, follow: false } };

// The reception desk's sign-in: only reception logins (made in Admin -> Reception Logins) work here
export default function ReceptionLogin() {
  return <LoginForm portal="Reception" only="reception" />;
}
