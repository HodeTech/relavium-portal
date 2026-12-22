import "@portal/contracts/browser";
import { renderWorkspace } from "@portal/ui/private";
import { Portal } from "./portal.tsx";

if (
  location.origin === "https://portal.invalid" &&
  ["/account", "/device"].includes(location.pathname)
)
  renderWorkspace(<Portal />, "customer");
