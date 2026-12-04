import type { Account } from "@/lib/types/account";
import type { State } from "@/lib/types/state";

export type AccountAction =
  | {
      type: "NEW_ACCOUNT";
      payload: { account: Account };
    }
  | {
      type: "DELETE_ACCOUNT";
      payload: { accountId: string };
    }
  | { type: "UPDATE_ACCOUNT"; payload: { account: Account } }
  | {
      type: "IMPORT_ACCOUNT";
      payload: { account: Account };
    }
  | {
      type: "OPEN_CREATE_WALLET_DIALOG";
    }
  | {
      type: "CLOSE_CREATE_WALLET_DIALOG";
    }
  | {
      type: "OPEN_CREATE_FAUCET_DIALOG";
    }
  | {
      type: "CLOSE_CREATE_FAUCET_DIALOG";
    }
  | {
      type: "OPEN_IMPORT_ACCOUNT_DIALOG";
      payload: { multisig: boolean };
    }
  | {
      type: "CLOSE_IMPORT_ACCOUNT_DIALOG";
    }
  | {
      type: "OPEN_DEPLOY_ACCOUNT_DIALOG";
    }
  | {
      type: "CLOSE_DEPLOY_ACCOUNT_DIALOG";
    }
  | {
      type: "OPEN_VERIFY_ACCOUNT_COMPONENT_DIALOG";
      payload: { accountId: string };
    }
  | {
      type: "CLOSE_VERIFY_ACCOUNT_COMPONENT_DIALOG";
    }
  | {
      type: "OPEN_UPGRADE_ACCOUNT_DIALOG";
      payload: { accountId: string };
    }
  | {
      type: "CLOSE_UPGRADE_ACCOUNT_DIALOG";
    }
  | {
      type: "OPEN_DEPLOY_MULTISIG_DIALOG";
    }
  | {
      type: "CLOSE_DEPLOY_MULTISIG_DIALOG";
    };

const reducer = (state: State, action: AccountAction): State => {
  switch (action.type) {
    case "NEW_ACCOUNT": {
      return {
        ...state,
        submittingTransaction: false,
        accounts: [...state.accounts, action.payload.account],
      };
    }
    case "DELETE_ACCOUNT": {
      const index = state.accounts.findIndex(
        ({ id }) => id === action.payload.accountId,
      );
      if (index === -1) {
        return state;
      }
      return {
        ...state,
        accounts: [
          ...state.accounts.slice(0, index),
          ...state.accounts.slice(index + 1),
        ],
      };
    }
    case "UPDATE_ACCOUNT": {
      const index = state.accounts.findIndex(
        ({ id }) => id === action.payload.account.id,
      );
      if (index === -1) {
        return state;
      }
      return {
        ...state,
        accounts: [
          ...state.accounts.slice(0, index),
          { ...action.payload.account, updatedAt: Date.now() },
          ...state.accounts.slice(index + 1),
        ],
      };
    }
    case "IMPORT_ACCOUNT": {
      const account = state.accounts.find(
        ({ id }) => id === action.payload.account.id,
      );
      if (account) {
        return state;
      }
      return {
        ...state,
        accounts: [...state.accounts, action.payload.account],
      };
    }
    case "OPEN_CREATE_WALLET_DIALOG": {
      return {
        ...state,
        createWalletDialogOpen: true,
      };
    }
    case "CLOSE_CREATE_WALLET_DIALOG": {
      return {
        ...state,
        createWalletDialogOpen: false,
      };
    }
    case "OPEN_CREATE_FAUCET_DIALOG": {
      return {
        ...state,
        createFaucetDialogOpen: true,
      };
    }
    case "CLOSE_CREATE_FAUCET_DIALOG": {
      return {
        ...state,
        createFaucetDialogOpen: false,
      };
    }
    case "OPEN_IMPORT_ACCOUNT_DIALOG": {
      return {
        ...state,
        importAccountDialogOpen: true,
        importAccountDialogMultisig: action.payload.multisig,
      };
    }
    case "CLOSE_IMPORT_ACCOUNT_DIALOG": {
      return {
        ...state,
        importAccountDialogOpen: false,
        importAccountDialogMultisig: false,
      };
    }
    case "OPEN_DEPLOY_ACCOUNT_DIALOG": {
      return {
        ...state,
        deployAccountDialogOpen: true,
      };
    }
    case "CLOSE_DEPLOY_ACCOUNT_DIALOG": {
      return {
        ...state,
        deployAccountDialogOpen: false,
      };
    }
    case "OPEN_VERIFY_ACCOUNT_COMPONENT_DIALOG": {
      return {
        ...state,
        verifyAccountComponentDialogOpen: true,
        verifyAccountComponentDialogAccountId: action.payload.accountId,
      };
    }
    case "CLOSE_VERIFY_ACCOUNT_COMPONENT_DIALOG": {
      return {
        ...state,
        verifyAccountComponentDialogOpen: false,
        verifyAccountComponentDialogAccountId: "",
      };
    }
    case "OPEN_UPGRADE_ACCOUNT_DIALOG": {
      return {
        ...state,
        upgradeAccountDialogOpen: true,
        upgradeAccountDialogAccountId: action.payload.accountId,
      };
    }
    case "CLOSE_UPGRADE_ACCOUNT_DIALOG": {
      return {
        ...state,
        upgradeAccountDialogOpen: false,
        upgradeAccountDialogAccountId: "",
      };
    }
    case "OPEN_DEPLOY_MULTISIG_DIALOG": {
      return {
        ...state,
        deployMultisigDialogOpen: true,
      };
    }
    case "CLOSE_DEPLOY_MULTISIG_DIALOG": {
      return {
        ...state,
        deployMultisigDialogOpen: false,
      };
    }
  }
};

export default reducer;
