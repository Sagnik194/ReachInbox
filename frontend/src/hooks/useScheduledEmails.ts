import { useQuery } from "@tanstack/react-query";
import { getScheduledEmails } from "../api/email.api";

export function useScheduledEmails(page = 1, limit = 20) {
  return useQuery({
    queryKey: ["emails", "scheduled", page, limit],
    queryFn: () => getScheduledEmails({ page, limit }),
    staleTime: 5_000,
    refetchInterval: 10_000,
    retry: 1,
  });
}