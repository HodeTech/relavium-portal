import { revision } from "@portal/contracts/revision";
import { mount } from "@portal/ui";
import { renderWorkspace } from "@portal/ui/private";
import { Portal } from "./portal.tsx";

if (
  location.origin === "https://portal.invalid" &&
  ["/account", "/device"].includes(location.pathname)
)
  renderWorkspace(<Portal />, "customer");
else mount("portal", revision);
