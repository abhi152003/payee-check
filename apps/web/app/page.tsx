import { appConfig } from "../lib/server/chain";
import { PayApp } from "./pay-app";

export const dynamic = "force-dynamic";

export default function Home() {
  return <PayApp config={appConfig()} />;
}
