import type {RangeResponse, Source} from 'pmtiles';
import {whenMapmoor} from "~/lib/mapmoor";

// Pieces of our map files that were downloaded once stay in this browser (#893). The code is mapmoor's

export default class KeptSource implements Source {
	private source: Promise<Source> = null;

	public constructor(private readonly url: string) {}

	public getKey(): string {
		return this.url;
	}

	public async getBytes(offset: number, length: number, signal?: AbortSignal, etag?: string): Promise<RangeResponse> {
		this.source ??= whenMapmoor().then(mapmoor => <Source>mapmoor.createKeptSource(this.url, 'tiecuo-map'));

		return (await this.source).getBytes(offset, length, signal, etag);
	}
}
