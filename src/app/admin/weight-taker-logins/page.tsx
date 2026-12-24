"use client";

import StaffLogins from "../StaffLogins";

// Admin -> Weight Taker -> Weight Taker Logins: the weight takers' usernames and passwords (/weight-taker/login)
export default function WeightTakerLoginsPage() {
  return <StaffLogins only="weight_taker" />;
}
