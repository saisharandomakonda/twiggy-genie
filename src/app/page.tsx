"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Me } from "@/components/api";
import { Auth } from "@/components/Auth";
import { Genie } from "@/components/Genie";

export default function Home() {
  const [me, setMe] = useState<Me | null | undefined>(undefined); // undefined: still checking
  const load = useCallback(() => api<Me>("me").then(setMe, () => setMe(null)), []);
  useEffect(() => { load(); }, [load]);

  if (me === undefined) return <main className="grid min-h-dvh place-items-center text-muted">Loading Twiggy Genie</main>;
  return me ? <Genie me={me} onProfile={load} onLogout={() => setMe(null)} /> : <Auth onDone={load} />;
}
