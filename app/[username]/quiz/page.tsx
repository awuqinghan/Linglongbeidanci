import QuizClient from "./quiz-client";

export default async function Page({
  params,
}: {
  params: Promise<{ username: string }> | { username: string };
}) {
  const { username } = await params;
  return <QuizClient username={username} />;
}
