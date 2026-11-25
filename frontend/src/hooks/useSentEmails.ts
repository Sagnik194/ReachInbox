import { useQuery } from "@tanstack/react-query";
import { getSentEmails } from "../api/email.api";

export function useSentEmails(page = 1, limit = 20) {
  return useQuery({
    queryKey: ["emails", "sent", page, limit],
    queryFn: () => getSentEmails({ page, limit }),
    staleTime: 5_000,
    refetchInterval: 10_000,
    retry: 1,
  });
}