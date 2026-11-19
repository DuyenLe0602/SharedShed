import { useEffect, useState } from "react";

import { subscribeToConditionLog } from "@/services/condition-logs-service";
import type { ConditionLog, ConditionLogStage } from "@/types/condition-logs";

export function useConditionLog(
  reservationId: string,
  stage: ConditionLogStage,
) {
  const [conditionLog, setConditionLog] = useState<ConditionLog | null>(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);

    const unsubscribe = subscribeToConditionLog(
      reservationId,
      stage,
      (log) => {
        setConditionLog(log);
        setLoading(false);
      },
      (cause) => {
        setError(cause.message);
        setLoading(false);
      },
    );

    return unsubscribe;
  }, [reservationId, stage]);

  return {
    conditionLog,
    loading,
    error,
  };
}
