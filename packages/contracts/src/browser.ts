import { z } from "zod";

// Load before constructing any browser schemas. The default feature probe tries dynamic code.
z.config({ jitless: true });
