import { createAccessControl } from "better-auth/plugins/access";
import {
  adminAc,
  defaultStatements,
  memberAc,
  ownerAc,
} from "better-auth/plugins/organization/access";

const statement = {
  ...defaultStatements,
  invoice: ["review", "admin"],
} as const;

export const ac = createAccessControl(statement);

export const owner = ac.newRole({
  ...ownerAc.statements,
  invoice: ["review", "admin"],
});

export const admin = ac.newRole({
  ...adminAc.statements,
  invoice: ["review", "admin"],
});

export const reviewer = ac.newRole({
  ...memberAc.statements,
  invoice: ["review"],
});

export const member = ac.newRole({
  ...memberAc.statements,
});

export const roles = { owner, admin, reviewer, member };
