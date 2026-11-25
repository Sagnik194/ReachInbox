import { useMutation } from "@tanstack/react-query";
import { previewRecipients } from "../api/campaign.api";

export function useRecipientPreview() {
  return useMutation({
    mutationFn: previewRecipients,
  });
}