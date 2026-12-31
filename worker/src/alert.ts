/*
 * Tells the shared email that the daily cap is near or reached. P11 connects a
 * real sender; until then the alert is only logged.
 */
export interface AlertSender {
  send(message: { subject: string; text: string }): Promise<unknown>;
}

const tries = 3;

/** Never throws: a failed alert must not turn a good signup into an error. */
export async function alert(sender: AlertSender | undefined, used: number, cap: number) {
  const subject =
    used >= cap
      ? `Newsletter signups are paused: ${used} of ${cap} used`
      : `${used} of ${cap} newsletter signups used`;
  const text =
    used >= cap
      ? `There were ${used} signups in the last 24 hours, which is the limit. New ones are asked to try again tomorrow. Repeats and known addresses count too, so fewer emails may have gone out.`
      : `There were ${used} signups in the last 24 hours. At ${cap}, new ones are asked to try again tomorrow. Repeats and known addresses count too, so fewer emails may have gone out.`;
  console.warn(`alert: ${subject}`);
  if (!sender) return;
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      await sender.send({ subject, text });
      return;
    } catch {
      console.error(`alert not sent, attempt ${attempt} of ${tries}`);
    }
  }
}
