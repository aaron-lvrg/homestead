import { ACCOUNT_TYPES } from "../../../shared/accounts.js";

export const typeLabel = (id) => ACCOUNT_TYPES.find((t) => t.id === id)?.label ?? id;
export const isThing = (type) => type === "property" || type === "vehicle"; // worth something, but not money in an account
