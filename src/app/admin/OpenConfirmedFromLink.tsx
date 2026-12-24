"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// A "weighed" notification (the bell, ...?show=confirmed): opens the list on its Confirmed tab,
// where the order went and its WhatsApp message buttons are. The address is cleaned afterwards, so
// the next notification works again from any tab, and a reload opens New as usual.
function Opener({ onOpen }: { onOpen: () => void }) {
  const show = useSearchParams().get("show");
  const pathname = usePathname();
  useEffect(() => {
    if (show !== "confirmed") return;
    onOpen();
    window.history.replaceState(null, "", pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link opened
  }, [show]);
  return null;
}

// In <Suspense>: it reads the URL
export default function OpenConfirmedFromLink({ onOpen }: { onOpen: () => void }) {
  return (
    <Suspense fallback={null}>
      <Opener onOpen={onOpen} />
    </Suspense>
  );
}
