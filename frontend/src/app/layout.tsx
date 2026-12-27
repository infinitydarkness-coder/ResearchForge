import "@fontsource-variable/geist/index.css";
import "./globals.css";
import Studio from "@/components/studio";
import Account from "@/components/account";
export const dynamic = "force-dynamic";

export const metadata = {
  title: "ResearchForge",
  description: "Search deeper. Verify evidence. Discover research gaps.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {(process.env.RESEARCHFORGE_AUTH_MODE ?? "local") === "local" ? (
          <Studio />
        ) : (
          <Account google={process.env.RF_GOOGLE === "true"}>
            <Studio />
          </Account>
        )}
        {children}
      </body>
    </html>
  );
}
