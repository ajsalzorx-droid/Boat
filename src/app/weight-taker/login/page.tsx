import type { Metadata } from "next";
import LoginForm from "@/app/admin/login/LoginForm";

export const metadata: Metadata = { title: "Weight Taker Login | Boat Seafood", robots: { index: false, follow: false } };

// The weight takers' sign-in: only weight taker logins (made in Admin -> Weight Taker Logins) work here
export default function WeightTakerLogin() {
  return <LoginForm portal="Weight Taker" only="weight_taker" />;
}
