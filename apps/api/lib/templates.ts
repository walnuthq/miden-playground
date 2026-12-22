// Bundled as strings by the Text rule in wrangler.config.ts. The hand-written
// schemas of the templates that have one are next to them
// (templates/*.schema.ts, lib/template-schemas.ts).

import accountComponent from "@/templates/account-component.masm";
import authNoAuth from "@/templates/auth-no-auth.masm";
import authSingleSigRotatable from "@/templates/auth-single-sig-rotatable.masm";
import authenticationComponent from "@/templates/authentication-component.masm";
import basicWallet from "@/templates/basic-wallet.masm";
import countReader from "@/templates/count-reader.masm";
import counterAccount from "@/templates/counter-account.masm";
import counterNote from "@/templates/counter-note.masm";
import counterScript from "@/templates/counter-script.masm";
import note from "@/templates/note.masm";
import p2idNote from "@/templates/p2id-note.masm";
import transactionScript from "@/templates/transaction-script.masm";

export const templates = {
  library: "",
  "authentication-component": authenticationComponent,
  "account-component": accountComponent,
  note,
  "transaction-script": transactionScript,
  "basic-wallet": basicWallet,
  "p2id-note": p2idNote,
  "auth-no-auth": authNoAuth,
  "auth-single-sig-rotatable": authSingleSigRotatable,
  "counter-account": counterAccount,
  "counter-note": counterNote,
  "counter-script": counterScript,
  "count-reader": countReader,
} as const;

export { templateMetadata } from "./template-schemas.ts";
