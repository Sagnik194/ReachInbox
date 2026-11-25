import { useQuery } from "@tanstack/react-query";
import { getSenders } from "../api/sender.api";

export function useSenders() {
  return useQuery({
    queryKey: ["senders"],
    queryFn: getSenders,
    staleTime: 60 * 1000,
  });
}