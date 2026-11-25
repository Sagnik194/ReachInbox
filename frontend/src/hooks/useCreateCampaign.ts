import { useMutation } from "@tanstack/react-query";
import { createCampaign } from "../api/campaign.api";

export function useCreateCampaign() {
  return useMutation({
    mutationFn: ({
      payload,
      idempotencyKey,
    }: {
      payload: Parameters<typeof createCampaign>[0];
      idempotencyKey: string;
    }) => createCampaign(payload, idempotencyKey),
  });
}