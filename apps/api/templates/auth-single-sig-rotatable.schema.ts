// The storage of auth-single-sig-rotatable.masm, by hand: a MASM package
// carries no schema (decision 3 of spec/remove-rust.md). The two slots are
// the standard Single Sig's, described as the web app's built-in describes
// them (a unit test there compares the two): its slot names must be the ones
// the template declares (`pnpm templates:check`).
import type { TemplateSchema } from "../lib/types.ts";

const schema: TemplateSchema = {
  storage: {
    slots: [
      {
        name: "miden::standards::auth::singlesig::pub_key",
        type: "value",
        valueType: "word",
      },
      {
        name: "miden::standards::auth::singlesig::scheme",
        description: "1 = ECDSA, 2 = Falcon",
        type: "value",
        valueType: "word",
        // Falcon, the word [2, 0, 0, 0].
        defaultValue:
          "0x0200000000000000000000000000000000000000000000000000000000000000",
      },
    ],
  },
};

export default schema;
