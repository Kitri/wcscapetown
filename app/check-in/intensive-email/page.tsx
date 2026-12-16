import { redirect } from "next/navigation";
import { isCheckinAuthed } from "@/lib/server/checkinAuth";
import EmailClient from "./EmailClient";

export default async function IntensiveEmailPage() {
  if (!(await isCheckinAuthed())) redirect("/check-in"); // log in there first
  return <EmailClient />;
}
