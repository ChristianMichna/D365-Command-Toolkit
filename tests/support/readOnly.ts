import type { DataverseWriter } from "../../src/core/ports";

/** For windows that only look: whatever they try to change fails. */
const refuse = () => Promise.reject(new Error("This test must not change the environment."));
export const readOnly: DataverseWriter = { execute: refuse, create: refuse };
