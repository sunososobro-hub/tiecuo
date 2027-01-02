import type * as Api from './mapmoor';
export type MapmoorApi = typeof Api;
export type MapmoorName = Exclude<keyof MapmoorApi, 'version' | 'build'>;
type Used<N extends MapmoorName> = Pick<MapmoorApi, N | 'version' | 'build'>;
/** One published release: the commit the CDN serves, and the build that commit must turn out to contain */
export interface ReleaseRef {
    commit: string;
    build: string;
}
/** What is needed of a Worker; one that has called receiveMapmoor() at the top of its script */
export interface WorkerLike {
    postMessage(message: unknown, transfer: Transferable[]): void;
}
export interface LoadOptions<N extends MapmoorName> {
    /** The game's line in versions.json, or 'preview' for the newest release that passed its tests */
    channel: string;
    /** Every function the game uses. A release without one of them is not used; calling one not listed is a type error */
    needs: readonly N[];
    /** Text of the bundled dist/mapmoor.js, or how to get it */
    local: string | (() => string | Promise<string>);
    /** Used when the version list cannot be read or names nothing */
    pin?: ReleaseRef;
    workers?: readonly WorkerLike[];
    /** Do not go online */
    localOnly?: boolean;
    /** Longest wait for the version list */
    versionsTimeoutMs?: number;
    /** Longest wait for everything online, workers included */
    timeoutMs?: number;
    /** Longest wait for workers to take the local copy, or for one that is added later */
    workerTimeoutMs?: number;
    /**
     * A slow worker is not a broken one: the local copy, and a worker added later, are waited for as long as it takes, and
     * `workerTimeoutMs` is not used. Only what is really wrong fails them: an error, another build, a missing function, or the
     * `error` event of a worker (its script broke), which is listened for where the worker has `addEventListener`. Default false
     */
    waitForWorkers?: boolean;
    /** When neither the online release nor the local copy worked: waits so long and goes through both again, once for each number. Default none */
    retryWaitsMs?: readonly number[];
    /**
     * For a retry: the workers that failed are stopped, and this is asked for ones to use in their place, e.g. the same restarted.
     * Without it the same ones are asked again, which cannot help one whose script broke
     */
    newWorkers?: () => readonly WorkerLike[];
    fetch?: typeof fetch;
    evaluate?: (text: string) => Promise<unknown>;
}
export interface LoadTimes {
    /** Version list and code, which overlap */
    downloadMs: number;
    evaluateMs: number;
    workersMs: number;
    totalMs: number;
}
export interface Loaded<N extends MapmoorName> {
    api: Used<N>;
    source: 'online' | 'local';
    /** null for the local copy */
    commit: string | null;
    version: string;
    build: string;
    /** Why the online release was not used */
    onlineError: string | null;
    times: LoadTimes;
    /** Gives a worker made later the same release. Rejects if it does not end up with it */
    addWorker(worker: WorkerLike): Promise<void>;
}
export interface Received<N extends MapmoorName> {
    api: Used<N>;
    source: 'online' | 'local';
    commit: string | null;
    version: string;
    build: string;
}
/** The game's own line, else "default" */
export declare function pickRelease(versions: unknown, channel: string): ReleaseRef | null;
/** Runs the code of a release in a page, a classic worker or a module worker, without leaving a global behind */
export declare function evaluateText(text: string): Promise<unknown>;
/**
 * Call before anything uses mapmoor. The release never changes afterwards.
 * Rejects only if the local copy does not work either, or a worker does not end up with the same build.
 */
export declare function loadMapmoor<N extends MapmoorName>(options: LoadOptions<N>): Promise<Loaded<N>>;
/**
 * The worker's half. Call it at the top of the worker's script, before its own message listener is added:
 * the hello from the page is taken out of the way there. Resolves once the page has settled on a release.
 */
export declare function receiveMapmoor<N extends MapmoorName>(options?: {
    /** What this worker uses itself, besides what the page asks for */
    needs?: readonly N[];
    scope?: EventTarget;
    evaluate?: (text: string) => Promise<unknown>;
}): Promise<Received<N>>;
export {};
