import AdminActivityView from "./AdminActivityView";

export const metadata = { title: "Administratoraktivitet – Squashbooking admin" };

export default async function AdminActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminActivityView adminId={id} />;
}
