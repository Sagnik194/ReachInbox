import { useQuery } from "@tanstack/react-query";
import { searchEmails } from "../api/email.api";
import type { EmailStatus } from "../types/email";

export function useSearchEmails(query: string, statuses: EmailStatus[]) {
  const normalizedQuery = query.trim();

  return useQuery({
    queryKey: ["emails", "search", normalizedQuery, statuses],
    queryFn: () => searchEmails({ query: normalizedQuery, statuses, limit: 100 }),
    enabled: normalizedQuery.length > 0,
    staleTime: 5_000,
    retry: 1,
  });
}
