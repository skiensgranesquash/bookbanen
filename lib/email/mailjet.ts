import "server-only";

/**
 * Tynn wrapper rundt Mailjets REST API (et rått fetch-kall er alt som
 * trengs – ingen SDK-avhengighet). Alle e-postmalene (kvittering,
 * klippekort-PDF, 30-dagers-påminnelse, bookingkvittering) går gjennom
 * denne samme funksjonen. Miljøvariabler satt i .env.local: MAILJET_API_KEY,
 * MAILJET_SECRET_KEY, MAILJET_SENDER_EMAIL, MAILJET_SENDER_NAME.
 *
 * Kaster ALDRI videre til kalleren – en e-post som feiler skal aldri hindre
 * selve bookingen/kjøpet i å lykkes (brukeren har allerede betalt/booket på
 * dette tidspunktet). Feil logges i stedet til konsollen.
 */

interface MailjetAttachment {
  ContentType: string;
  Filename: string;
  /** Base64-kodet innhold. */
  Base64Content: string;
}

interface SendEmailInput {
  to: string;
  toName?: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  attachments?: MailjetAttachment[];
}

export async function sendEmail(input: SendEmailInput): Promise<void> {
  const apiKey = process.env.MAILJET_API_KEY;
  const secretKey = process.env.MAILJET_SECRET_KEY;
  const senderEmail = process.env.MAILJET_SENDER_EMAIL;
  const senderName = process.env.MAILJET_SENDER_NAME ?? "Bookbanen";

  if (!apiKey || !secretKey || !senderEmail) {
    console.error(
      "[email] Mailjet er ikke konfigurert (MAILJET_API_KEY/MAILJET_SECRET_KEY/MAILJET_SENDER_EMAIL mangler) - hoppet over sending til",
      input.to
    );
    return;
  }

  const auth = Buffer.from(`${apiKey}:${secretKey}`).toString("base64");

  try {
    const res = await fetch("https://api.mailjet.com/v3.1/send", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        Messages: [
          {
            From: { Email: senderEmail, Name: senderName },
            To: [{ Email: input.to, Name: input.toName ?? input.to }],
            Subject: input.subject,
            TextPart: input.textBody,
            HTMLPart: input.htmlBody,
            ...(input.attachments && input.attachments.length > 0 ? { Attachments: input.attachments } : {}),
          },
        ],
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error(`[email] Mailjet svarte ${res.status} ved sending til ${input.to}:`, text);
    }
  } catch (err) {
    console.error(`[email] klarte ikke sende e-post til ${input.to}:`, err);
  }
}
