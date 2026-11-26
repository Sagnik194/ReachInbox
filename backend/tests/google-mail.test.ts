import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  encryptSecret: vi.fn((value: string) => `encrypted:${value}`),
}));

vi.mock("../src/config/database.js", () => ({
  prisma: {
    sender: {
      findFirst: mocks.findFirst,
      create: mocks.create,
      update: mocks.update,
    },
  },
}));

vi.mock("../src/utils/encryption.js", () => ({
  encryptSecret: mocks.encryptSecret,
}));

import { googleMailOAuthClient, generateGoogleMailAuthUrl } from "../src/config/google-oauth.js";
import { connectGoogleMailAccount } from "../src/services/google-mail.service.js";

const googlePayload = {
  sub: "google-account-123",
  email: "person@gmail.com",
  email_verified: true,
  name: "Gmail Person",
};

describe("Google Gmail connection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(googleMailOAuthClient, "getToken").mockResolvedValue({
      tokens: { id_token: "id-token", refresh_token: "refresh-token" },
      res: null,
    });
    vi.spyOn(googleMailOAuthClient, "verifyIdToken").mockResolvedValue({
      getPayload: () => googlePayload,
    } as never);
    mocks.findFirst.mockResolvedValue(null);
    mocks.create.mockResolvedValue({ id: "sender-1", email: "person@gmail.com" });
  });

  it("requests Gmail send-only permission with offline consent", () => {
    const authUrl = new URL(generateGoogleMailAuthUrl("oauth-state"));

    expect(authUrl.searchParams.get("access_type")).toBe("offline");
    expect(authUrl.searchParams.get("prompt")).toContain("consent");
    expect(authUrl.searchParams.get("scope")).toContain(
      "https://www.googleapis.com/auth/gmail.send",
    );
    expect(authUrl.searchParams.get("redirect_uri")).toBe(
      "http://localhost:5000/api/v1/auth/google/gmail/callback",
    );
  });

  it("creates a Gmail sender with an encrypted refresh token", async () => {
    await expect(
      connectGoogleMailAccount("user-1", "authorization-code"),
    ).resolves.toEqual({ id: "sender-1", email: "person@gmail.com" });

    expect(mocks.encryptSecret).toHaveBeenCalledWith("refresh-token");
    expect(mocks.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "user-1",
        email: "person@gmail.com",
        deliveryProvider: "GMAIL",
        googleAccountId: "google-account-123",
        encryptedGoogleRefreshToken: "encrypted:refresh-token",
      }),
    });
  });

  it("preserves an existing refresh token when Google omits it on reconnect", async () => {
    mocks.findFirst.mockResolvedValue({
      id: "sender-existing",
      email: "person@gmail.com",
      encryptedGoogleRefreshToken: "encrypted:existing-refresh",
    });
    vi.spyOn(googleMailOAuthClient, "getToken").mockResolvedValue({
      tokens: { id_token: "id-token" },
      res: null,
    });
    mocks.update.mockResolvedValue({ id: "sender-existing", email: "person@gmail.com" });

    await connectGoogleMailAccount("user-1", "authorization-code");

    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "sender-existing" },
      data: expect.objectContaining({
        encryptedGoogleRefreshToken: "encrypted:existing-refresh",
      }),
    });
  });

  it("requires offline refresh consent for a first connection", async () => {
    vi.spyOn(googleMailOAuthClient, "getToken").mockResolvedValue({
      tokens: { id_token: "id-token" },
      res: null,
    });

    await expect(
      connectGoogleMailAccount("user-1", "authorization-code"),
    ).rejects.toThrow("Google did not return a refresh token");
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
