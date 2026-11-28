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

export interface SendEmailResult {
  ok: boolean;
  /** Menneskelesbar forklaring på hva som gikk galt - tom streng ved suksess. */
  message: string;
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = process.env.MAILJET_API_KEY;
  const secretKey = process.env.MAILJET_SECRET_KEY;
  const senderEmail = process.env.MAILJET_SENDER_EMAIL;
  const senderName = process.env.MAILJET_SENDER_NAME ?? "Bookbanen";

  if (!apiKey || !secretKey || !senderEmail) {
    const message =
      "Mailjet er ikke konfigurert (MAILJET_API_KEY/MAILJET_SECRET_KEY/MAILJET_SENDER_EMAIL mangler) - hoppet over sending til " +
      input.to;
    console.error("[email]", message);
    return { ok: false, message };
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

    const text = await res.text().catch(() => "");

    if (!res.ok) {
      const message = `Mailjet svarte ${res.status} ved sending til ${input.to}: ${text.slice(0, 500)}`;
      console.error("[email]", message);
      return { ok: false, message };
    }

    // Mailjet kan svare 200 OK på selve HTTP-kallet, men likevel feile PER
    // MELDING (f.eks. avvist avsenderadresse, ugyldig mottaker) - sjekkes
    // derfor eksplisitt, samme mønster som i
    // app/api/admin/settings/mailjet/test/route.ts.
    let parsed: { Messages?: Array<{ Status?: string; Errors?: Array<{ ErrorMessage?: string }> }> } = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      // Ikke JSON - res.ok var likevel true, så vi regner sendingen som
      // vellykket (vi har ingenting mer å tolke).
    }
    const result = parsed.Messages?.[0];
    if (result && result.Status !== "success") {
      const errorTexts = result.Errors?.map((e) => e.ErrorMessage).filter(Boolean).join(" ");
      const message = `Mailjet tok imot kallet, men meldingen feilet ved sending til ${input.to}: ${errorTexts || "ukjent feil"}`;
      console.error("[email]", message);
      return { ok: false, message };
    }

    return { ok: true, message: "" };
  } catch (err) {
    const message = `klarte ikke sende e-post til ${input.to}: ${err instanceof Error ? err.message : String(err)}`;
    console.error("[email]", message);
    return { ok: false, message };
  }
}
