import { ok, endpoint, mustBeSignedIn, throttle } from "@/server/api";
import { sendPush } from "@/server/push";

/** Notification de test vers mes navigateurs abonnés : nombre accepté / refusé par les services push. */
export const POST = endpoint(async (req) => {
  throttle(req, "push-test", 10, 10 * 60000);
  const u = await mustBeSignedIn(req);
  return ok(await sendPush(u.id, { title: "XAM-XAM LAB", body: "Notification de test : cet appareil reçoit les notifications.", link: "/notifications" }));
});
