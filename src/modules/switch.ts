import { notFound } from "next/navigation";
import { env } from "@/lib/env";

/** False while DISABLED_MODULES names the module (PRD MOD6). */
export const moduleEnabled = (id: string) => !env().disabledModules.includes(id);

const gated = new WeakMap<object, string>();

/**
 * The off switch of one page module. Its layout calls `check` and each of its route
 * handlers is wrapped in `route`, so its pages and API answer 404 while it is switched off.
 */
export function moduleGate(id: string) {
  const check = () => {
    if (!moduleEnabled(id)) notFound();
  };
  return {
    id,
    check,
    route<A extends unknown[], R>(handler: (...args: A) => R): (...args: A) => R {
      const guarded = (...args: A) => {
        check();
        return handler(...args);
      };
      gated.set(guarded, id);
      return guarded;
    },
  };
}

/** The module whose gate wraps this route handler, if any. A unit test uses it to prove no handler was left open. */
export const gateOf = (handler: unknown) => (typeof handler === "function" ? gated.get(handler) : undefined);
