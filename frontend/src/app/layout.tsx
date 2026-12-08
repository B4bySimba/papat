// import "@/styles/globals.css";
import ClientAppLayout from "@/components/clientAppLayout";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Toaster } from "@/components/ui/sonner";
import { GlobalUnitEditSheet } from "@/components/GlobalUnitSheetEditor";
import { AccessProvider } from "@/components/AccessProvider";
import { fetchMe, toLogin } from "@/lib/backend";
import { headers } from "next/headers";

export const metadata: Metadata = {
  title: "Papat Properties",
  description: "Manage properties, tenants, and payments with ease.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const me = await fetchMe();
  // A page behind login (the proxy marks those) whose session the backend no longer accepts.
  if (!me && (await headers()).get("x-url")) await toLogin();

  return (
    <html lang="en" className="overflow-x-hidden h-full">
      <body className="h-full w-full overflow-hidden bg-gray-50 text-gray-900">
        <AccessProvider me={me}>
          <ClientAppLayout>{children}</ClientAppLayout>
          <Toaster richColors mobileOffset={{ bottom: 88 }} />
          <GlobalUnitEditSheet />
        </AccessProvider>
      </body>
    </html>
  );
}
