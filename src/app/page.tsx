import { redirect } from "next/navigation";

// The app's own address: its door. Signed in, /login leads on to /app.
export default function HomePage() {
  redirect("/login");
}
