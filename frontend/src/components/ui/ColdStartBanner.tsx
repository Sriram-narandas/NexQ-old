import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { subscribeSlowApi } from "../../api/client";

export function ColdStartBanner() {
  const [slow, setSlow] = useState(false);

  useEffect(() => subscribeSlowApi(setSlow), []);

  if (!slow) return null;

  return (
    <div className="cold-start-banner" role="status" aria-live="polite">
      <Loader2 size={16} className="spin-icon" />
      <span>Waking up server… this may take 30–50 seconds on first load.</span>
    </div>
  );
}
