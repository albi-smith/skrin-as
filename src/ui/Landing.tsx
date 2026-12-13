/** `useLanding` as a part of a page, for pages that only sometimes choose. */
import { useLanding } from './focusStore';

export function Landing({ at }: { at: string | null }) {
  useLanding(at);
  return null;
}
