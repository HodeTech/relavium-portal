import { revision } from "@portal/contracts/revision";
import { mount } from "@portal/ui";
import { renderWorkspace } from "@portal/ui/private";
import { Admin } from "./staff.tsx";

if (location.origin === "https://admin.invalid" && location.pathname === "/staff")
  renderWorkspace(<Admin />);
else mount("admin", revision);
