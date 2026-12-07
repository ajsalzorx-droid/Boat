import type { Metadata } from "next";
import LoginForm from "@/app/admin/login/LoginForm";

export const metadata: Metadata = { title: "Kitchen Login | Boat Seafood", robots: { index: false, follow: false } };

// The kitchen tablet's sign-in: only kitchen logins (made in Admin -> Kitchen Logins) work here
export default function KitchenLogin() {
  return <LoginForm portal="Kitchen" only="kitchen" />;
}
