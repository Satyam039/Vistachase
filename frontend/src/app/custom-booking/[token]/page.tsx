import { CustomBookingView } from "@/components/booking/CustomBookingView";

// The page a customer opens from a custom booking link (Admin → Custom booking links).
export default async function CustomBookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <CustomBookingView token={token} />;
}
