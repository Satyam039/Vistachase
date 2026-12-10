import { staffInbox } from "@/lib/email/staff-inbox";
import prisma from "@/lib/db/prisma";
import { getEmailProvider } from "@/lib/email/email.provider";
import { dateOnly } from "@/lib/utils/time";
import { type CustomItinerary, customItineraryLines } from "@/modules/enquiries/custom-itinerary";

export interface EnquiryInput {
  name: string;
  email: string;
  phone?: string;
  tourSlug?: string;
  guests?: number;
  date?: string;
  /** The trip's last day (From/To dates); kept in the email and message, the record stores `date`. */
  toDate?: string;
  /** Contact form "We Are Staying In" (modules/enquiries/staying-in.ts). */
  stayingIn?: string;
  message: string;
  /** "Customize your itinerary" picks; written above the message for staff. */
  customItinerary?: CustomItinerary;
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Saves an enquiry and emails the team (reply-to the guest). The record is kept even if email fails. */
export async function createEnquiry({ toDate, customItinerary, ...input }: EnquiryInput) {
  const custom = customItinerary ? customItineraryLines(customItinerary) : [];
  const header = [...custom, ...(input.date && toDate ? [`Trip dates: from ${input.date} to ${toDate}`] : [])];
  const tour = input.tourSlug ? await prisma.tour.findUnique({ where: { slug: input.tourSlug }, select: { title: true } }) : null;
  const enquiry = await prisma.enquiry.create({
    data: {
      ...input,
      // Staff see the To date in Admin → Enquiries too: the record has one date column (the From date).
      message: header.length ? `${header.join("\n")}\n\n${input.message}` : input.message,
      tourSlug: tour ? input.tourSlug : undefined,
      date: input.date ? dateOnly(input.date) : undefined,
    },
  });

  const lines = [
    `Name: ${input.name}`,
    `Email: ${input.email}`,
    input.phone ? `Phone: ${input.phone}` : null,
    tour ? `Tour: ${tour.title}` : null,
    input.date && toDate ? `Trip dates: from ${input.date} to ${toDate}` : input.date ? `Preferred date: ${input.date}` : null,
    input.guests ? `Guests: ${input.guests}` : null,
    input.stayingIn ? `Staying in: ${input.stayingIn}` : null,
    ...custom,
    "",
    input.message,
  ].filter((l): l is string => l !== null);

  const emailResult = await getEmailProvider()
    .sendEmail({
      to: staffInbox(process.env.ENQUIRIES_TO),
      subject: `${customItinerary ? "Custom itinerary request" : tour ? `Tour request: ${tour.title}` : "Website enquiry"} from ${input.name}`,
      text: lines.join("\n"),
      html: `<p>${lines.map(escape).join("<br>")}</p>`,
    })
    .catch((err) => ({ success: false, messageId: undefined as string | undefined, error: (err as Error).message }));

  if (!emailResult.success) {
    console.error(`[Enquiries] Failed to send enquiry email for enquiry #${enquiry.id}:`, emailResult.error);
  } else {
    console.log(`[Enquiries] Enquiry email sent successfully for enquiry #${enquiry.id} (id: ${emailResult.messageId ?? "ok"})`);
  }

  return { id: enquiry.id };
}
