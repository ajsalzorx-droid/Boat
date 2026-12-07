"use client";

import StaffLogins from "../StaffLogins";

// Admin -> Kitchen -> Kitchen Logins: the kitchen tablet's usernames and passwords (/kitchen/login)
export default function KitchenLoginsPage() {
  return <StaffLogins only="kitchen" />;
}
