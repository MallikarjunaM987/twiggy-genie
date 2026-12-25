import { GroupOrderPage } from "@/components/GroupOrderPage";

export default async function GroupOrderRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <GroupOrderPage groupId={id} />;
}
