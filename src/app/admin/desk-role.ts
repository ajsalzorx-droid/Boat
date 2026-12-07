"use client";

import { createContext, useContext } from "react";

// Who is using the shared order pages (the dashboard's live feed, Table Booking, Delivery): the
// admin dashboard, or the reception desk (/reception), which reuses the same pages. The reception
// desk hides what only the admin may do (revenue, deleting, clearing orders); the server refuses
// those for a reception login anyway (src/app/admin/actions.ts, withDesk).
export type DeskArea = { role: "admin" | "reception"; base: "/admin" | "/reception" };

export const DeskAreaContext = createContext<DeskArea>({ role: "admin", base: "/admin" });

export const useDeskArea = () => useContext(DeskAreaContext);
