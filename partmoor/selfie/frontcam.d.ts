export type CameraTrouble = 'denied' | 'none' | 'busy' | 'framed' | 'inside' | 'insecure' | 'missing' | 'failed' | 'closed';
export type CameraOff = 'closed' | 'hidden' | 'left' | 'ended';
export interface FrontCam {
	readonly live: boolean;
	readonly opening: boolean;
	readonly video: HTMLVideoElement | null;
	open(options?: {width?: number; height?: number; facing?: string}): Promise<{ok: boolean; why?: CameraTrouble}>;
	close(): void;
	destroy(): void;
}
export function createFrontCam(options?: {onClose?: (why: CameraOff) => void; video?: HTMLVideoElement}): FrontCam;
