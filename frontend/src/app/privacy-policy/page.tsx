// Privacy policy: the wording of the live vistachase.com privacy page.

import type { Metadata } from "next";
import { LegalDocument, type LegalSection } from "@/components/legal/LegalDocument";
import { withSeo } from "@/lib/seo/server";
import { PageSeoExtras } from "@/components/seo/PageSeoExtras";

const baseMetadata: Metadata = {
  title: "Privacy Policy | Vista Chase",
  description: "How Vista Chase collects, uses and protects your personal information.",
  alternates: { canonical: "/privacy-policy" },
};

const SECTIONS: LegalSection[] = [
  {
    title: "Information we may collect",
    blocks: [
      "We collect information directly from you and through your use of our website. This helps us process bookings, personalize your experience, and improve our services.",
      { sub: "Personal information" },
      "Personal information identifies you as an individual. This may include:",
      {
        list: [
          "Contact Details: Name, email address, phone number, and mailing address.",
          "Booking Information: Travel preferences, itinerary details, accommodation preferences, and other trip-related inputs.",
          "Payment Information: Billing details required for reservations. We do not store full credit card numbers; all payments are processed through secure, PCI-compliant systems.",
          "Communication Records: Messages sent through our website, email, WhatsApp, or customer service channels.",
        ],
      },
      { sub: "Non-personal information" },
      "We also collect information that does not directly identify you:",
      {
        list: [
          "Device Information: IP address, browser type, device model, and operating system.",
          "Usage Data: Pages visited, links clicked, time spent on the site, and general browsing behavior.",
          "Cookies: Small data files that help us analyze website performance and improve your experience. (See the Cookies Policy section below.)",
        ],
      },
    ],
  },
  {
    title: "Legal basis for using your information",
    blocks: [
      "We process personal information based on:",
      {
        list: [
          "Your consent (e.g., newsletter signup or inquiry form)",
          "Contract fulfilment (e.g., processing bookings and sending itineraries)",
          "Legitimate business interests (e.g., analytics, service improvement)",
          "Legal obligations (e.g., tax, compliance, and reporting requirements)",
        ],
      },
    ],
  },
  {
    title: "How we use your information",
    blocks: [
      "We use your information to deliver quality experiences and enhance your interactions with Vista Chase. We use data to:",
      {
        list: [
          "Process Bookings: Confirm reservations, customize itineraries, and provide relevant travel details.",
          "Improve Services: Analyze feedback, enhance our offerings, and develop new travel experiences.",
          "Communicate with You: Send confirmations, updates, and customer support responses.",
          "Provide Marketing Updates: Share relevant promotions or Vista Chase announcements. You may opt out of promotional emails at any time.",
        ],
      },
      "We do not sell or disclose your personal information to external companies for their own marketing purposes.",
    ],
  },
  {
    // 2026-12-09: added for the live "where is my van" link and the in-vehicle
    // cameras (Mornby operations app). Owner to confirm the wording.
    title: "On your tour: vehicle location and in-vehicle cameras",
    blocks: [
      { sub: "Vehicle location" },
      "While a tour is running, our vehicles share their live GPS location with our operations team so we can plan pickups, keep tours on time, and respond quickly if something goes wrong. We may send you a private link that shows where your vehicle is, from about an hour before your pickup until you are picked up. The link shows the vehicle's location only, not anyone's personal details, and it stops working shortly after your tour. We record the vehicle's location, not yours.",
      { sub: "In-vehicle cameras" },
      "For the safety of guests, guides and other road users, our vehicles may record video from a forward-facing road camera and an interior camera. Interior video is recorded without sound. Recordings are used to investigate accidents, incidents, complaints and safety concerns, and for driver safety review. They are not used for marketing.",
      {
        list: [
          "Access: only authorized Vista Chase staff can view recordings.",
          "Storage: recordings are stored securely with our cloud storage provider and on our own secured storage.",
          "Retention: recordings are deleted from cloud storage after 14 days and kept on our own storage only as long as needed for the purposes above, unless a recording is needed for an insurance claim, a legal matter, or by law.",
          "Sharing: we share a recording only with insurers, legal advisers or authorities when an incident requires it or the law requires it.",
        ],
      },
      "A notice in each vehicle tells you when cameras are in use. You may ask to see a recording of yourself, or ask questions about it, at support@vistachase.com.",
    ],
  },
  {
    title: "Sharing of information",
    blocks: [
      "Your information is shared only when necessary to provide services or comply with the law. We may share your information with:",
      {
        list: [
          "Trusted Service Providers: Third-party partners assisting with payment processing, booking systems, website hosting, or operational support. They must protect your data and use it only for the services they provide to us.",
          "Legal or Regulatory Authorities: If required by law, court order, or lawful government request.",
        ],
      },
      { sub: "International transfers" },
      "Some trusted third-party service providers may store or process data on servers located outside Canada. These providers follow strict security and confidentiality obligations.",
    ],
  },
  {
    title: "Data security and retention",
    blocks: [
      "We use industry-standard safeguards to protect your information from unauthorized access, alteration, or misuse. Security practices include: Encryption, Secure servers, Access restrictions and Regular system updates.",
      "We keep your information only as long as necessary to: Provide your booked services, Meet legal or accounting requirements, Resolve disputes or protect our rights.",
    ],
  },
  {
    title: "Customer rights",
    blocks: [
      "Under Alberta privacy laws and best international practices, you have the right to:",
      {
        list: [
          "Access your personal information",
          "Correct or update inaccurate information",
          "Request deletion of certain data (subject to legal limits)",
          "Withdraw consent for marketing or data processing",
          "Request a copy of your stored information",
        ],
      },
      "To exercise any of these rights, contact: support@vistachase.com",
      "If you have concerns about how your information is handled, you may also contact the Office of the Information and Privacy Commissioner of Alberta.",
    ],
  },
  {
    title: "Children's privacy",
    blocks: [
      "We do not knowingly collect personal information from children under 16 years old. If you believe a child has provided information without parental consent, please contact us so we can delete it.",
    ],
  },
  {
    title: "Use of AI technology",
    blocks: [
      "We may use AI-assisted tools to enhance customer experience—for example, analyzing feedback or improving response quality.",
      "We do not use AI for automated decision-making related to pricing, eligibility, or customer rights.",
      "All AI usage complies with data protection regulations and ethical standards.",
    ],
  },
  {
    title: "Cookies policy",
    blocks: [
      "Our website may use cookies to provide a smoother browsing experience and understand how visitors use our site. We use:",
      {
        list: [
          "Essential Cookies: Required for the website to function.",
          "Analytics Cookies: Help us understand website performance and visitor behavior.",
          "Preference Cookies: Remember your language, region, or settings.",
        ],
      },
      "You can manage cookie preferences through your browser settings. Disabling cookies may affect website performance.",
    ],
  },
  {
    title: "External links",
    blocks: [
      "Our website may contain links to third-party sites (such as tourism boards or travel platforms). Vista Chase is not responsible for the privacy practices or content of these websites. We recommend reviewing their policies before sharing information.",
    ],
  },
  {
    title: "Privacy policy updates",
    blocks: [
      "We may update this policy occasionally to reflect new practices or legal requirements. Any updates will be posted on this page, and we encourage you to review the policy periodically.",
    ],
  },
  {
    title: "Contact us",
    blocks: ["For questions about this Privacy Policy, data practices, or to exercise your privacy rights, please contact us at:", { list: ["Vista Chase Support Email: support@vistachase.com"] }],
  },
];

export default function PrivacyPolicyPage() {
  return (
    <>
      <PageSeoExtras path="/privacy-policy" />
    <LegalDocument
      title="Privacy policy"
      intro="At Vista Chase, your privacy matters. We are committed to protecting any personal information you share with us and using it only to deliver safe, reliable, and personalized travel experiences. We never sell your information, and we strive to keep our practices transparent, secure, and easy to understand."
      sections={SECTIONS}
      current="/privacy-policy"
    />
    </>
  );
}

export function generateMetadata(): Promise<Metadata> {
  return withSeo("/privacy-policy", baseMetadata);
}
