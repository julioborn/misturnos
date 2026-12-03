import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Antes "Salir" era un <form action={signOut}>. En la app nativa (Capacitor
// WebView) ese POST de server action no disparaba nada — los Link normales
// sí andaban. Por eso esto es una navegación común, igual que "Admin"/"Panel".
export default async function LogoutPage() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
