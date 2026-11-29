import { readFileSync } from "node:fs";
import AjvModule from "ajv";

const Ajv = (AjvModule as any).default ?? AjvModule;
export const idl = JSON.parse(readFileSync(new URL("../../schema/juris-staking-v2.json", import.meta.url), "utf8"));
const compile = (schema: object) => {
  const validate = new Ajv({ strict: false, validateFormats: false }).compile(schema);
  return (value: unknown) => {
    if (!validate(value)) throw new Error(JSON.stringify(validate.errors));
  };
};
export const checkExecute = compile(idl.execute);
export const checkQuery = compile(idl.query);
export const checkHook = compile(idl.cw20_hook);
export const checkResponse = (name: string, answer: unknown) => compile(idl.responses[name])(answer);
