/** New kinds of things seen in the same frame come one after the other in the next ones. Null when three.js has changed inside */
export function spreadShaders(renderer: any, options?: {ms?: number; frame?: () => number}): (() => number) | null;
