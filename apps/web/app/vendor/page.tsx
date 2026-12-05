import { appConfig } from "../../lib/server/chain";
import { VendorApp } from "./vendor-app";

export const dynamic = "force-dynamic";

export default function VendorPage() {
  return <VendorApp config={appConfig()} />;
}
