import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/settings/mailjet/test
 *
 * Rent diagnoseverktøy, samme idé som "2. Test tilkoblingen" for Vipps over
 * (se app/admin/settings/VippsSettingsForm.tsx) - sender en ekte testepost
 * via Mailjet til en valgfri mottaker, og rapporterer NØYAKTIG hva Mailjet
 * svarte (i stedet for at lib/email/mailjet.ts sin sendEmail() bare logger
 * stille til konsollen ved feil, som den bevisst gjør for alle ordentlige
 * e-poster - se kommentaren der, det skal aldri hindre et kjøp/en booking
 * fra å fullføres). Mailjet kan svare 200 OK på selve HTTP-kallet, men
 * likevel feile PER MELDING (f.eks. avvist avsenderadresse, ugyldig
 * mottaker) - det sjekkes derfor eksplisitt under, ikke bare res.ok.
 *
 * Brukt til å feilsøke "kunden fikk ingen e-post"-saker uten å måtte grave i
 * Netlify-logger.
 */
export async function POST(request: NextRequest) {
  let body: { to?: string };
  try {
    body = (await request.json()) as { to?: string };
  } catch {
    return NextResponse.json({ ok: false, message: "Ugyldig forespørsel." }, { status: 400 });
  }

  const to = body.to?.trim();
  if (!to || !to.includes("@")) {
    return NextResponse.json({ ok: false, message: "Ugyldig e-postadresse." }, { status: 400 });
  }

  const apiKey = process.env.MAILJET_API_KEY;
  const secretKey = process.env.MAILJET_SECRET_KEY;
  const senderEmail = process.env.MAILJET_SENDER_EMAIL;
  const senderName = process.env.MAILJET_SENDER_NAME ?? "Bookbanen";

  if (!apiKey || !secretKey || !senderEmail) {
    return NextResponse.json({
      ok: false,
      message:
        "Mailjet er ikke konfigurert (MAILJET_API_KEY/MAILJET_SECRET_KEY/MAILJET_SENDER_EMAIL mangler i miljøvariablene på serveren).",
    });
  }

  const auth = Buffer.from(`${apiKey}:${secretKey}`).toString("base64");
  const sentAt = new Date().toISOString();

  try {
    const res = await fetch("https://api.mailjet.com/v3.1/send", {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        Messages: [
          {
            From: { Email: senderEmail, Name: senderName },
            To: [{ Email: to, Name: to }],
            Subject: "Testepost fra bookbanen.no",
            TextPart: `Dette er en testepost sendt ${sentAt} fra adminpanelet, for å sjekke at Mailjet-oppsettet fungerer.`,
            HTMLPart: `<p>Dette er en testepost sendt ${sentAt} fra adminpanelet, for å sjekke at Mailjet-oppsettet fungerer.</p>`,
          },
        ],
      }),
    });

    const text = await res.text().catch(() => "");
    let data: {
      Messages?: Array<{
        Status?: string;
        Errors?: Array<{ ErrorMessage?: string }>;
        To?: Array<{ MessageID?: string }>;
      }>;
      ErrorMessage?: string;
    } = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      // Ikke JSON - behandles som rå feiltekst under.
    }

    if (!res.ok) {
      return NextResponse.json({
        ok: false,
        message: `Mailjet avviste kallet (HTTP ${res.status}): ${(data.ErrorMessage ?? text.slice(0, 500)) || "ukjent feil"}`,
      });
    }

    const message = data.Messages?.[0];
    if (message?.Status !== "success") {
      const errorTexts = message?.Errors?.map((e) => e.ErrorMessage).filter(Boolean).join(" ") || text.slice(0, 500);
      return NextResponse.json({
        ok: false,
        message: `Mailjet tok imot kallet, men meldingen feilet: ${errorTexts || "ukjent feil"}`,
      });
    }

    return NextResponse.json({
      ok: true,
      message: `Sendt til ${to} (Mailjet message-ID: ${message.To?.[0]?.MessageID ?? "ukjent"}).`,
    });
  } catch (err) {
    return NextResponse.json({
      ok: false,
      message: `Nettverksfeil ved kall til Mailjet: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}
