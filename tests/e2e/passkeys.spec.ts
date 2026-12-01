import { expect, test } from "@playwright/test";
import { signup } from "./helpers";

/** Clés d'accès : création dans les paramètres puis connexion sans mot de passe (authentificateur virtuel de Chromium). */
test("clé d'accès : création, déconnexion, connexion sans mot de passe", async ({ page }) => {
  test.setTimeout(120_000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  const email = `passkey-${Date.now()}@e2e.local`;
  await signup(page, email, "student");
  await page.click("button[data-lang=fr]");
  await page.goto("/settings");
  // Notifications push : carte présente ; essai impossible tant qu'aucun appareil n'est abonné
  await expect(page.getByTestId("push-card")).toBeVisible();
  await expect(page.getByTestId("push-test")).toBeDisabled();
  await page.fill("input[name=passkey-name]", "Authentificateur de test");
  await page.getByTestId("passkey-add").click();
  await expect(page.locator('[data-passkey="Authentificateur de test"]')).toBeVisible({ timeout: 30_000 });

  expect((await page.request.post("/api/auth/logout")).ok()).toBeTruthy();
  await page.goto("/connexion?suite=/settings");
  await page.getByTestId("passkey-login").click();
  await expect(page).toHaveURL(/\/settings/, { timeout: 30_000 });
  await expect(page.locator('[data-passkey="Authentificateur de test"]')).toContainText("dernière utilisation", { timeout: 30_000 });
});
