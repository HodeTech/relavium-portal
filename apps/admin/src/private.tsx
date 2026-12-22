import "@portal/contracts/browser";
import { renderWorkspace } from "@portal/ui/private";
import { Admin } from "./staff.tsx";

if (location.origin === "https://admin.invalid" && location.pathname === "/staff")
  renderWorkspace(<Admin />);
