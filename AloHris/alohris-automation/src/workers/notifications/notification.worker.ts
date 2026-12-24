// The processed event is the durable in-app inbox item for this recipient.
export function notification(event: { entity: string; actorId: string }) {
  if (event.entity !== "notification.test") throw Error("Unexpected source");
  return { recipientId: event.actorId, message: "Your test notification was delivered." };
}
