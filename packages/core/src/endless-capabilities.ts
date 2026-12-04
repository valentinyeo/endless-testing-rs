import { implement } from "@endless-testing/capability/implement";
import { Effect } from "effect";

import {
  diagnoseSnippetContract,
  getWeeklyReceiptContract,
  listSitesContract,
  listTestsContract,
  previewUrlAuditContract,
  promoteWinnerContract,
  registerSiteContract,
  toggleKillSwitchContract,
  updateBrandBriefContract,
} from "./endless-contracts.js";
import { EndlessWorkspace } from "./endless-workspace.js";
import type { EndlessWorkspaceService } from "./endless-workspace.js";

const withWorkspace = <Output, Failure>(
  run: (workspace: EndlessWorkspaceService) => Effect.Effect<Output, Failure>
): Effect.Effect<Output, Failure, EndlessWorkspace> =>
  Effect.flatMap(EndlessWorkspace, run);

export const diagnoseSnippet = implement(diagnoseSnippetContract, (input) =>
  withWorkspace((workspace) => workspace.diagnoseSnippet(input))
);

export const getWeeklyReceipt = implement(getWeeklyReceiptContract, (input) =>
  withWorkspace((workspace) => workspace.getWeeklyReceipt(input))
);

export const listSites = implement(listSitesContract, (input) =>
  withWorkspace((workspace) => workspace.listSites(input))
);

export const listTests = implement(listTestsContract, (input) =>
  withWorkspace((workspace) => workspace.listTests(input))
);

export const previewUrlAudit = implement(previewUrlAuditContract, (input) =>
  withWorkspace((workspace) => workspace.previewUrlAudit(input))
);

export const promoteWinner = implement(promoteWinnerContract, (input) =>
  withWorkspace((workspace) => workspace.promoteWinner(input))
);

export const registerSite = implement(registerSiteContract, (input) =>
  withWorkspace((workspace) => workspace.registerSite(input))
);

export const toggleKillSwitch = implement(toggleKillSwitchContract, (input) =>
  withWorkspace((workspace) => workspace.toggleKillSwitch(input))
);

export const updateBrandBrief = implement(updateBrandBriefContract, (input) =>
  withWorkspace((workspace) => workspace.updateBrandBrief(input))
);

export const endlessContracts = [
  registerSiteContract,
  listSitesContract,
  diagnoseSnippetContract,
  toggleKillSwitchContract,
  listTestsContract,
  promoteWinnerContract,
  updateBrandBriefContract,
  previewUrlAuditContract,
  getWeeklyReceiptContract,
] as const;

export const endlessCapabilities = [
  registerSite,
  listSites,
  diagnoseSnippet,
  toggleKillSwitch,
  listTests,
  promoteWinner,
  updateBrandBrief,
  previewUrlAudit,
  getWeeklyReceipt,
] as const;
