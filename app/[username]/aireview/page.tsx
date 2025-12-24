import AireviewClient from "./aireview-client";

export default async function Page({
  params,
}: {
  params: Promise<{ username: string }> | { username: string };
}) {
  const { username } = await params;
  return <AireviewClient username={username} />;
}
