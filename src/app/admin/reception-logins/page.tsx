"use client";

import StaffLogins from "../StaffLogins";

// Admin -> Reception -> Reception Logins: the reception desk's usernames and passwords (/reception/login)
export default function ReceptionLoginsPage() {
  return <StaffLogins only="reception" />;
}
