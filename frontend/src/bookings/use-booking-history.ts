import { useEffect, useState } from "react";
import { ApiError } from "../api/client";
import type { PersonalBooking } from "../api/contracts";
import { useSession } from "../auth/session";

const noBookings: PersonalBooking[] = [];

export function useBookingHistory() {
  const { authenticatedRequest } = useSession();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ revision: number; bookings: PersonalBooking[]; error?: string }>();

  useEffect(() => {
    const controller = new AbortController();
    authenticatedRequest<PersonalBooking[]>("/bookings/me", { signal: controller.signal }).then(
      (bookings) => {
        if (!controller.signal.aborted) setResult({ revision, bookings });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            revision,
            bookings: noBookings,
            error: error instanceof ApiError ? error.message : "Booking history could not be loaded. Try again.",
          });
        }
      },
    );
    return () => controller.abort();
  }, [authenticatedRequest, revision]);

  const loading = result?.revision !== revision;
  return {
    bookings: result?.bookings ?? noBookings,
    loading,
    error: loading ? undefined : result?.error,
    refresh: () => setRevision((current) => current + 1),
  };
}
